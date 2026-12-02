import { forgetSession } from "../auth/jwt.strategy";
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from "@nestjs/common";
import * as argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { Prisma, UserRole } from "@prisma/client";
import {
  TENANT_ROLES_BY_TYPE,
  isKnownProvider,
  makeListProviderKey,
  type TenantRole,
  type TenantType,
} from "@nodo/shared";
import { domainEvents } from "../common/events/domain-events";
import { generatePassword } from "../common/generate-password";
import { PrismaService } from "../prisma/prisma.service";
import { assertPermission, hasPermission } from "./tenant-roles";
import {
  CreateAccessCodeDto,
  CreateMembershipDto,
  CreateOwnMemberDto,
  CreateTenantDto,
  SetProductManagerScopeDto,
  UpdateMembershipDto,
  UpdateOwnOrgDto,
  UpdateTenantDto,
  UpsertLinkDto,
} from "./dto/tenant.dto";
import { isDemoDistributorKey } from "../onboarding/onboarding-demo";
import { commercialId, type TenantContext } from "./tenant-context.service";
import { tenantLinkAllowed, tenantLinkRejection } from "./link-sides";
import { TenantVisibilityService } from "./tenant-visibility.service";

const MEMBERSHIP_INCLUDE = {
  user: {
    select: { id: true, username: true, email: true, role: true, active: true, endDate: true, mustSetupAccount: true },
  },
} satisfies Prisma.TenantMembershipInclude;

const TENANT_INCLUDE = {
  brand: { select: { id: true, name: true } },
  memberships: { include: MEMBERSHIP_INCLUDE, orderBy: { createdAt: "asc" } },
  accessCodes: { orderBy: { createdAt: "desc" } },
  pmScopes: true,
} satisfies Prisma.TenantInclude;

/** Alfabeto sin caracteres ambiguos: el código se dicta o se tipea a mano. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Roles que solo el dueño puede dar, cambiar, quitar o resetear (un ADMIN no toma la cuenta de otro). */
const PRIVILEGED_ROLES: ReadonlySet<string> = new Set(["OWNER", "ADMIN"]);

function generateAccessCode(): string {
  const bytes = randomBytes(12);
  const chars = Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

/** El código se dicta por teléfono o se copia de un papel: llega como llega. */
function normalizeAccessCode(raw: string): string {
  const limpio = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return [limpio.slice(0, 4), limpio.slice(4, 8), limpio.slice(8, 12)].filter(Boolean).join("-");
}

@Injectable()
export class TenantsService {
  private readonly visibility: TenantVisibilityService;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() visibility?: TenantVisibilityService
  ) {
    this.visibility = visibility ?? new TenantVisibilityService(prisma);
  }

  // ---------- Organizaciones ----------

  /**
   * Árbol completo para el panel de superadmin: cada organización con sus
   * usuarios y sus vínculos hacia y desde otras organizaciones, más los
   * usuarios que todavía no pertenecen a ninguna organización.
   */
  async tree() {
    const [tenants, links, unassigned] = await Promise.all([
      this.prisma.tenant.findMany({ include: TENANT_INCLUDE, orderBy: [{ type: "asc" }, { name: "asc" }] }),
      this.prisma.tenantLink.findMany({
        include: {
          clientTenant: { select: { id: true, name: true, type: true } },
          supplierTenant: { select: { id: true, name: true, type: true } },
          accountManager: { select: { id: true, username: true, email: true } },
        },
      }),
      this.prisma.user.findMany({
        where: { memberships: { none: {} } },
        select: { id: true, username: true, email: true, role: true, active: true, endDate: true, mustSetupAccount: true },
        orderBy: { username: "asc" },
      }),
    ]);

    // Demo Norte/Sur son sandbox del onboarding: no van al directorio.
    const demoIds = new Set(
      tenants.filter((tenant) => isDemoDistributorKey(tenant.providerKey)).map((tenant) => tenant.id),
    );
    const realTenants = tenants.filter((tenant) => !demoIds.has(tenant.id));
    const realLinks = links.filter(
      (link) => !demoIds.has(link.clientTenantId) && !demoIds.has(link.supplierTenantId),
    );

    const nodes = realTenants.map((tenant) => ({
      id: tenant.id,
      name: tenant.name,
      type: tenant.type,
      providerKey: tenant.providerKey,
      brand: tenant.brand,
      contactEmail: tenant.contactEmail,
      contactPhone: tenant.contactPhone,
      notes: tenant.notes,
      advertisingEnabled: tenant.advertisingEnabled,
      mirrorsCommercialFromId: tenant.mirrorsCommercialFromId,
      active: tenant.active,
      createdAt: tenant.createdAt,
      members: tenant.memberships.map((membership) => ({
        ...this.serializeMember(membership),
        // Marcas que este usuario controla si es Product Manager.
        managedBrands: tenant.pmScopes
          .filter((scope) => scope.userId === membership.userId)
          .map((scope) => scope.brandName),
      })),
      accessCodes: tenant.accessCodes.map((code) => ({
        id: code.id,
        code: code.code,
        label: code.label,
        maxUses: code.maxUses,
        usedCount: code.usedCount,
        expiresAt: code.expiresAt,
        revoked: code.revoked,
        createdAt: code.createdAt,
      })),
      suppliers: realLinks
        .filter((link) => link.clientTenantId === tenant.id)
        .map((link) => this.serializeLink(link, "supplier")),
      clients: realLinks
        .filter((link) => link.supplierTenantId === tenant.id)
        .map((link) => this.serializeLink(link, "client")),
    }));

    return { tenants: nodes, unassignedUsers: unassigned };
  }

  /** Relaciones directas e indirectas de un usuario, para la vista de detalle. */
  async userRelations(userId: string) {
    const memberships = await this.prisma.tenantMembership.findMany({
      where: { userId },
      include: {
        tenant: {
          include: {
            memberships: { include: MEMBERSHIP_INCLUDE },
            supplierLinks: {
              include: {
                supplierTenant: { select: { id: true, name: true, type: true, providerKey: true } },
                accountManager: { select: { id: true, username: true, email: true } },
              },
            },
            clientLinks: {
              include: {
                clientTenant: { select: { id: true, name: true, type: true, providerKey: true } },
                accountManager: { select: { id: true, username: true, email: true } },
              },
            },
          },
        },
      },
    });

    const managedAccounts = await this.prisma.tenantLink.findMany({
      where: { accountManagerId: userId },
      include: {
        clientTenant: { select: { id: true, name: true, type: true, providerKey: true } },
        supplierTenant: { select: { id: true, name: true, type: true, providerKey: true } },
        accountManager: { select: { id: true, username: true, email: true } },
      },
    });

    return {
      organizations: memberships
        .filter((membership) => !isDemoDistributorKey(membership.tenant.providerKey))
        .map((membership) => ({
        membershipId: membership.id,
        role: membership.role,
        title: membership.title,
        active: membership.active,
        tenant: {
          id: membership.tenant.id,
          name: membership.tenant.name,
          type: membership.tenant.type,
        },
        // Compañeros dentro de la misma organización (relación directa).
        colleagues: membership.tenant.memberships
          .filter((other) => other.userId !== userId)
          .map((other) => this.serializeMember(other)),
        // Organizaciones alcanzables desde la suya (relación indirecta).
        suppliers: membership.tenant.supplierLinks
          .filter((link) => !isDemoDistributorKey(link.supplierTenant.providerKey))
          .map((link) => this.serializeLink(link, "supplier")),
        clients: membership.tenant.clientLinks
          .filter((link) => !isDemoDistributorKey(link.clientTenant.providerKey))
          .map((link) => this.serializeLink(link, "client")),
      })),
      // Cuentas donde este usuario es el vendedor asignado (relación directa).
      assignedAccounts: managedAccounts
        .filter(
          (link) =>
            !isDemoDistributorKey(link.clientTenant.providerKey) &&
            !isDemoDistributorKey(link.supplierTenant.providerKey),
        )
        .map((link) => ({
        linkId: link.id,
        status: link.status,
        discountPercent: link.discountPercent,
        client: link.clientTenant,
        supplier: link.supplierTenant,
      })),
    };
  }

  async createTenant(dto: CreateTenantDto) {
    await this.assertTenantNameFree(dto.name);
    if (dto.providerKey) await this.assertProviderKeyFree(dto.providerKey);
    if (dto.brandId) await this.assertBrandFree(dto.brandId);
    this.assertProviderKeyMatchesType(dto.type, dto.providerKey);
    this.assertBrandMatchesType(dto.type, dto.brandId);

    return this.prisma.tenant.create({
      data: {
        name: dto.name.trim(),
        type: dto.type,
        providerKey: dto.providerKey ?? null,
        brandId: dto.brandId ?? null,
        contactEmail: dto.contactEmail ?? null,
        contactPhone: dto.contactPhone ?? null,
        notes: dto.notes ?? null,
        advertisingEnabled: dto.advertisingEnabled ?? false,
        listUpdateDays: dto.listUpdateDays ?? null,
      },
      include: TENANT_INCLUDE,
    });
  }

  // ---------- Proveedores por lista ----------

  /**
   * Crea un distribuidor o marca que no tiene integración: su catálogo va a entrar
   * por planillas. La clave de proveedor se genera a partir del nombre y no cambia
   * más, porque es lo que referencian fichas, ofertas e historial.
   */
  async createListProvider(params: {
    name: string;
    type: Extract<TenantType, "DISTRIBUTOR" | "BRAND">;
    listUpdateDays?: number | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    notes?: string | null;
    /** Lo creó un comercio, no el proveedor ni el superadmin: queda gestionado por la plataforma. */
    managedByPlatform: boolean;
  }) {
    const name = params.name.trim();
    await this.assertTenantNameFree(name);
    const providerKey = await this.freeListProviderKey(name);
    return this.prisma.tenant.create({
      data: {
        name,
        type: params.type,
        providerKey,
        listUpdateDays: params.listUpdateDays ?? null,
        contactEmail: params.contactEmail ?? null,
        contactPhone: params.contactPhone ?? null,
        notes: params.notes ?? null,
        managedByPlatform: params.managedByPlatform,
      },
      include: TENANT_INCLUDE,
    });
  }

  /**
   * Un distribuidor o marca que ya existe como organización (por ejemplo, entró
   * con código) y todavía no tiene catálogo: le asigna una clave de proveedor por
   * lista para que pueda subir planillas.
   */
  async enableOwnListProvider(tenantId: string, listUpdateDays?: number | null) {
    const tenant = await this.assertTenantExists(tenantId);
    if (tenant.type === "RETAILER") {
      throw new BadRequestException("Un comercio no publica catálogo: creá el proveedor desde Proveedores");
    }
    if (tenant.providerKey) {
      if (listUpdateDays !== undefined) {
        return this.prisma.tenant.update({ where: { id: tenantId }, data: { listUpdateDays }, include: TENANT_INCLUDE });
      }
      return this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: TENANT_INCLUDE });
    }
    const providerKey = await this.freeListProviderKey(tenant.name);
    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: { providerKey, listUpdateDays: listUpdateDays ?? null },
      include: TENANT_INCLUDE,
    });
  }

  /**
   * Directorio de distribuidores y marcas para que un comercio se conecte por
   * lista sin crear duplicados: busca por nombre y dice si ya está vinculado y si
   * tiene integración por API.
   */
  async searchSuppliers(tenant: TenantContext, q: string | undefined, type?: "DISTRIBUTOR" | "BRAND") {
    if (tenant.tenantType !== "RETAILER") {
      throw new ForbiddenException("Solo un comercio busca proveedores para conectarse");
    }
    const query = (q ?? "").trim();
    const rows = await this.prisma.tenant.findMany({
      where: {
        active: true,
        type: type ? type : { in: ["DISTRIBUTOR", "BRAND"] },
        // Las tiendas de comercios (Vender en NODO) no son proveedores para conectarse.
        storefrontOf: { is: null },
        // Los locales scrapeados se suman desde «Sumar un local».
        retailSupplierOf: { is: null },
        ...(query ? { name: { contains: query, mode: "insensitive" } } : {}),
      },
      select: { id: true, name: true, type: true, providerKey: true, managedByPlatform: true },
      orderBy: { name: "asc" },
      take: 60,
    });
    // Oculto por la plataforma (Administración → Visibilidad): no aparece para conectarse.
    const hidden = await this.visibility.platformHiddenFor(commercialId(tenant), tenant.userId);
    const shown = rows.filter((r) => !r.providerKey || !hidden.has(r.providerKey)).slice(0, 30);
    const links = await this.prisma.tenantLink.findMany({
      where: { clientTenantId: commercialId(tenant), supplierTenantId: { in: shown.map((r) => r.id) } },
      select: { supplierTenantId: true, status: true },
    });
    const linkByTenant = new Map(links.map((l) => [l.supplierTenantId, l.status]));
    return shown.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      providerKey: r.providerKey,
      hasApi: Boolean(r.providerKey && isKnownProvider(r.providerKey)),
      managedByPlatform: r.managedByPlatform,
      linkStatus: linkByTenant.get(r.id) ?? null,
    }));
  }

  /**
   * El comercio se conecta solo con un proveedor existente para cargarle su propia
   * lista. No pide permiso: usa sus propios datos. Queda "conectado por lista",
   * sin vendedor ni chat hasta que el proveedor lo reconozca. Si ya había vínculo
   * activo, solo cambia el canal de precios a LIST.
   */
  async connectByList(tenant: TenantContext, supplierTenantId: string) {
    if (tenant.tenantType !== "RETAILER") {
      throw new ForbiddenException("Solo un comercio se conecta por lista");
    }
    assertPermission(tenant, "providers.manage");
    const clientTenantId = commercialId(tenant);
    const supplier = await this.assertTenantExists(supplierTenantId);
    // Por id llega cualquier organización: solo distribuidores activos, nunca la tienda privada de un local.
    const target = await this.prisma.tenant.findUnique({
      where: { id: supplier.id },
      select: { active: true, type: true, storefrontOf: { select: { id: true } } },
    });
    if (!target || !target.active || target.type !== "DISTRIBUTOR" || target.storefrontOf) {
      throw new NotFoundException("Proveedor no encontrado");
    }
    if (supplier.id === clientTenantId) throw new BadRequestException("Una organización no puede vincularse consigo misma");
    const linkError = tenantLinkRejection(tenant.tenantType, supplier.type);
    if (linkError) throw new BadRequestException(linkError);
    if (supplier.providerKey && (await this.visibility.platformHiddenFor(clientTenantId, tenant.userId)).has(supplier.providerKey)) {
      throw new NotFoundException("Proveedor no encontrado");
    }

    let providerKey = supplier.providerKey;
    if (!providerKey) {
      providerKey = await this.freeListProviderKey(supplier.name);
      await this.prisma.tenant.update({ where: { id: supplier.id }, data: { providerKey } });
    }

    const existing = await this.prisma.tenantLink.findUnique({
      where: { clientTenantId_supplierTenantId: { clientTenantId, supplierTenantId: supplier.id } },
    });
    const link = existing
      ? existing.status === "ACTIVE" || existing.status === "SUSPENDED"
        ? existing
        : await this.prisma.tenantLink.update({ where: { id: existing.id }, data: { status: "LIST_CONNECTED" } })
      : await this.prisma.tenantLink.create({
          data: { clientTenantId, supplierTenantId: supplier.id, status: "LIST_CONNECTED" },
        });

    await this.prisma.providerSyncConfig.upsert({
      where: { tenantId_provider: { tenantId: clientTenantId, provider: providerKey } },
      create: { tenantId: clientTenantId, provider: providerKey, priceChannel: "LIST", enabled: false },
      update: { priceChannel: "LIST" },
    });
    domainEvents.emit("tenant.linked", { clientTenantId, supplierTenantId: supplier.id, provider: providerKey });
    return { linkId: link.id, status: link.status, provider: providerKey, tenantName: supplier.name, tenantType: supplier.type };
  }

  /**
   * Conectarse por lista desde el directorio ("Cargar mi lista"), por la clave del
   * proveedor. Las tiendas de comercios no: esas se aceptan aparte.
   */
  async connectByListKey(tenant: TenantContext, providerKey: string) {
    const supplier = await this.prisma.tenant.findUnique({
      where: { providerKey },
      select: { id: true, type: true, active: true, storefrontOf: { select: { id: true } } },
    });
    if (!supplier || !supplier.active || supplier.type !== "DISTRIBUTOR" || supplier.storefrontOf) {
      throw new NotFoundException("Proveedor no encontrado");
    }
    return this.connectByList(tenant, supplier.id);
  }

  /** Clave `LIST_<SLUG>` libre: si el slug ya está tomado, agrega un sufijo numérico. */
  private async freeListProviderKey(name: string): Promise<string> {
    const base = makeListProviderKey(name);
    if (!base) throw new BadRequestException("El nombre no sirve para generar una clave de proveedor");
    const taken = await this.prisma.tenant.findMany({
      where: { providerKey: { startsWith: base } },
      select: { providerKey: true },
    });
    const used = new Set(taken.map((t) => t.providerKey));
    if (!used.has(base)) return base;
    for (let n = 2; n < 1000; n++) {
      const candidate = `${base}_${n}`;
      if (!used.has(candidate)) return candidate;
    }
    throw new ConflictException("No se pudo generar una clave de proveedor libre");
  }

  async updateTenant(tenantId: string, dto: UpdateTenantDto) {
    const tenant = await this.assertTenantExists(tenantId);
    if (dto.name && dto.name.trim() !== tenant.name) await this.assertTenantNameFree(dto.name, tenantId);
    if (dto.providerKey) {
      await this.assertProviderKeyFree(dto.providerKey, tenantId);
      this.assertProviderKeyMatchesType(tenant.type, dto.providerKey);
    }
    if (dto.brandId) {
      await this.assertBrandFree(dto.brandId, tenantId);
      this.assertBrandMatchesType(tenant.type, dto.brandId);
    }

    if (dto.mirrorsCommercialFromId === tenantId) {
      throw new BadRequestException("Una organización no puede espejar su propio catálogo");
    }
    if (dto.mirrorsCommercialFromId) await this.assertTenantExists(dto.mirrorsCommercialFromId);

    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
        ...(dto.providerKey === undefined ? {} : { providerKey: dto.providerKey }),
        ...(dto.brandId === undefined ? {} : { brandId: dto.brandId }),
        ...(dto.contactEmail === undefined ? {} : { contactEmail: dto.contactEmail }),
        ...(dto.contactPhone === undefined ? {} : { contactPhone: dto.contactPhone }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        ...(dto.advertisingEnabled === undefined ? {} : { advertisingEnabled: dto.advertisingEnabled }),
        ...(dto.active === undefined ? {} : { active: dto.active }),
        ...(dto.mirrorsCommercialFromId === undefined ? {} : { mirrorsCommercialFromId: dto.mirrorsCommercialFromId }),
        ...(dto.listUpdateDays === undefined ? {} : { listUpdateDays: dto.listUpdateDays }),
      },
      include: TENANT_INCLUDE,
    });
  }

  async deleteTenant(tenantId: string) {
    await this.assertTenantExists(tenantId);
    const members = await this.prisma.tenantMembership.count({ where: { tenantId } });
    if (members > 0) {
      throw new BadRequestException("Quitá primero los usuarios de la organización");
    }
    await this.prisma.tenant.delete({ where: { id: tenantId } });
    return { id: tenantId };
  }

  // ---------- Membresías ----------

  async addMember(tenantId: string, dto: CreateMembershipDto) {
    const tenant = await this.assertTenantExists(tenantId);
    this.assertRoleAllowed(tenant.type, dto.role);

    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException("Usuario no encontrado");

    const existing = await this.prisma.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId, userId: dto.userId } },
    });
    if (existing) throw new ConflictException("El usuario ya pertenece a esta organización");

    return this.prisma.tenantMembership.create({
      data: { tenantId, userId: dto.userId, role: dto.role, title: dto.title ?? null },
      include: MEMBERSHIP_INCLUDE,
    });
  }

  /** Crea el usuario y su membresía en una sola operación. */
  async createMemberUser(
    tenantId: string,
    dto: { username: string; email: string; password: string; role: TenantRole; title?: string }
  ) {
    const tenant = await this.assertTenantExists(tenantId);
    this.assertRoleAllowed(tenant.type, dto.role);

    const email = dto.email.trim().toLowerCase();
    const clash = await this.prisma.user.findFirst({
      where: { OR: [{ username: dto.username }, { email: { equals: email, mode: "insensitive" } }] },
    });
    if (clash) {
      throw new ConflictException(
        clash.username === dto.username ? "El nombre de usuario ya está en uso" : "El email ya está registrado"
      );
    }

    const passwordHash = await argon2.hash(dto.password);
    // El rol de plataforma se deriva del tipo de organización: las marcas
    // acceden al módulo de Marcas, el resto entra como usuario común.
    const platformRole = tenant.type === "BRAND" ? UserRole.ROLE_BRAND : UserRole.ROLE_USER;

    const membership = await this.prisma.tenantMembership.create({
      data: {
        tenant: { connect: { id: tenantId } },
        role: dto.role,
        title: dto.title ?? null,
        user: {
          create: {
            username: dto.username,
            email,
            passwordHash,
            role: platformRole,
            emailVerifiedAt: new Date(),
            brandId: tenant.type === "BRAND" ? tenant.brandId : null,
          },
        },
      },
      include: MEMBERSHIP_INCLUDE,
    });
    return membership;
  }

  async updateMember(membershipId: string, dto: UpdateMembershipDto) {
    const membership = await this.prisma.tenantMembership.findUnique({
      where: { id: membershipId },
      include: { tenant: true },
    });
    if (!membership) throw new NotFoundException("Membresía no encontrada");
    if (dto.role) this.assertRoleAllowed(membership.tenant.type, dto.role);
    if (dto.role && dto.role !== "OWNER" && membership.role === "OWNER") {
      await this.assertNotLastOwner(membership.tenantId, membershipId);
    }
    if (dto.active === false && membership.role === "OWNER") {
      await this.assertNotLastOwner(membership.tenantId, membershipId);
    }

    return this.prisma.tenantMembership.update({
      where: { id: membershipId },
      data: {
        ...(dto.role === undefined ? {} : { role: dto.role }),
        ...(dto.title === undefined ? {} : { title: dto.title }),
        ...(dto.active === undefined ? {} : { active: dto.active }),
      },
      include: MEMBERSHIP_INCLUDE,
    });
  }

  async removeMember(membershipId: string) {
    const membership = await this.prisma.tenantMembership.findUnique({ where: { id: membershipId } });
    if (!membership) throw new NotFoundException("Membresía no encontrada");
    if (membership.role === "OWNER") await this.assertNotLastOwner(membership.tenantId, membershipId);

    await this.prisma.$transaction([
      this.prisma.productManagerScope.deleteMany({
        where: { tenantId: membership.tenantId, userId: membership.userId },
      }),
      this.prisma.tenantLink.updateMany({
        where: { supplierTenantId: membership.tenantId, accountManagerId: membership.userId },
        data: { accountManagerId: null },
      }),
      this.prisma.tenantMembership.delete({ where: { id: membershipId } }),
    ]);
    return { id: membershipId };
  }

  // ---------- Vínculos entre organizaciones ----------

  async upsertLink(dto: UpsertLinkDto) {
    const [client, supplier] = await Promise.all([
      this.assertTenantExists(dto.clientTenantId),
      this.assertTenantExists(dto.supplierTenantId),
    ]);
    if (client.id === supplier.id) throw new BadRequestException("Una organización no puede vincularse consigo misma");
    const linkError = tenantLinkRejection(client.type, supplier.type);
    if (linkError) throw new BadRequestException(linkError);
    if (dto.accountManagerId) {
      const isMember = await this.prisma.tenantMembership.findUnique({
        where: { tenantId_userId: { tenantId: supplier.id, userId: dto.accountManagerId } },
      });
      if (!isMember) throw new BadRequestException("El vendedor asignado no pertenece a esa organización");
    }

    const data = {
      accountManagerId: dto.accountManagerId ?? null,
      status: dto.status ?? "ACTIVE",
      discountPercent: dto.discountPercent ?? null,
      notes: dto.notes ?? null,
    };

    const link = await this.prisma.tenantLink.upsert({
      where: {
        clientTenantId_supplierTenantId: {
          clientTenantId: dto.clientTenantId,
          supplierTenantId: dto.supplierTenantId,
        },
      },
      create: { clientTenantId: dto.clientTenantId, supplierTenantId: dto.supplierTenantId, ...data },
      update: data,
      include: {
        clientTenant: { select: { id: true, name: true, type: true } },
        supplierTenant: { select: { id: true, name: true, type: true } },
        accountManager: { select: { id: true, username: true, email: true } },
      },
    });
    if (link.status === "ACTIVE") {
      domainEvents.emit("tenant.linked", {
        clientTenantId: link.clientTenantId,
        supplierTenantId: link.supplierTenantId,
        provider: supplier.providerKey,
      });
    }
    return link;
  }

  async deleteLink(linkId: string) {
    const link = await this.prisma.tenantLink.findUnique({ where: { id: linkId } });
    if (!link) throw new NotFoundException("Vínculo no encontrado");
    await this.prisma.tenantLink.delete({ where: { id: linkId } });
    return { id: linkId };
  }

  // ---------- Códigos de vinculación ----------

  async createAccessCode(tenantId: string, dto: CreateAccessCodeDto) {
    const tenant = await this.assertTenantExists(tenantId);
    if (tenant.type === "RETAILER") {
      throw new BadRequestException("Solo los distribuidores y las marcas generan códigos de vinculación");
    }
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    return this.prisma.tenantAccessCode.create({
      data: {
        tenantId,
        code: generateAccessCode(),
        label: dto.label ?? null,
        maxUses: dto.maxUses ?? 1,
        expiresAt,
      },
    });
  }

  async revokeAccessCode(codeId: string) {
    const code = await this.prisma.tenantAccessCode.findUnique({ where: { id: codeId } });
    if (!code) throw new NotFoundException("Código no encontrado");
    return this.prisma.tenantAccessCode.update({ where: { id: codeId }, data: { revoked: true } });
  }

  /**
   * Canjea un código y deja vinculado al comercio con quien lo emitió.
   *
   * Es la única puerta de entrada a un proveedor que el comercio no conocía. Por eso
   * el código no dice nada hasta que se canjea: todos los rechazos responden lo mismo,
   * así nadie puede probar códigos al voleo para averiguar qué organizaciones existen.
   * Recién cuando el canje sale bien se revela el nombre.
   */
  async redeemAccessCode(client: TenantContext, userId: string, rawCode: string) {
    const invalido = new BadRequestException("El código no es válido o ya se usó");
    const code = await this.prisma.tenantAccessCode.findUnique({
      where: { code: normalizeAccessCode(rawCode) },
      include: { tenant: true },
    });

    if (!code) throw invalido;
    if (code.revoked) throw invalido;
    if (code.expiresAt && code.expiresAt.getTime() < Date.now()) throw invalido;
    if (code.usedCount >= code.maxUses) throw invalido;
    if (!code.tenant.active) throw invalido;
    if (code.tenantId === client.tenantId) throw invalido;
    if (client.tenantType !== "RETAILER" && client.tenantType !== "DISTRIBUTOR") throw invalido;
    if (!tenantLinkAllowed(client.tenantType, code.tenant.type as TenantType)) throw invalido;

    // El cupo se descuenta primero y con condición: dos canjes simultáneos del
    // último uso no pueden pasar los dos (el UPDATE re-evalúa el WHERE con la fila bloqueada).
    const link = await this.prisma.$transaction(async (tx) => {
      const taken = await tx.tenantAccessCode.updateMany({
        where: { id: code.id, revoked: false, usedCount: { lt: code.maxUses } },
        data: { usedCount: { increment: 1 } },
      });
      if (taken.count === 0) throw invalido;
      // Un proveedor por lista que maneja NODO (sin vendedor en la plataforma) queda
      // "conectado por lista": el comercio ve la lista base con sus descuentos.
      const providerKey = code.tenant.providerKey;
      const platformList = code.tenant.managedByPlatform && !!providerKey && providerKey.startsWith("LIST_");
      let upserted = await tx.tenantLink.upsert({
        where: {
          clientTenantId_supplierTenantId: {
            clientTenantId: client.tenantId,
            supplierTenantId: code.tenantId,
          },
        },
        create: {
          clientTenantId: client.tenantId,
          supplierTenantId: code.tenantId,
          status: platformList ? "LIST_CONNECTED" : "ACTIVE",
        },
        update: platformList ? {} : { status: "ACTIVE" },
      });
      if (platformList && upserted.status !== "ACTIVE" && upserted.status !== "LIST_CONNECTED") {
        upserted = await tx.tenantLink.update({ where: { id: upserted.id }, data: { status: "LIST_CONNECTED" } });
      }
      if (platformList && providerKey) {
        await tx.providerSyncConfig.upsert({
          where: { tenantId_provider: { tenantId: client.tenantId, provider: providerKey } },
          create: { tenantId: client.tenantId, provider: providerKey, priceChannel: "LIST", enabled: false },
          update: { priceChannel: "LIST" },
        });
      }
      // El código también destraba un proveedor oculto: desde ahora esta organización lo ve.
      if (providerKey) {
        const display = await tx.providerDisplayConfig.findUnique({ where: { provider: providerKey } });
        if (display && !display.visible) {
          const allowed = new Set(display.allowedTenantIds);
          allowed.add(client.tenantId);
          allowed.add(commercialId(client));
          await tx.providerDisplayConfig.update({ where: { provider: providerKey }, data: { allowedTenantIds: [...allowed] } });
        }
      }
      await tx.tenantAccessCodeRedemption.create({
        data: {
          accessCodeId: code.id,
          redeemedByUserId: userId,
          redeemedByTenantId: client.tenantId,
        },
      });
      return upserted;
    });

    domainEvents.emit("tenant.linked", {
      clientTenantId: client.tenantId,
      supplierTenantId: code.tenantId,
      provider: code.tenant.providerKey,
    });

    return {
      linkId: link.id,
      tenantName: code.tenant.name,
      tenantType: code.tenant.type,
      provider: code.tenant.providerKey,
    };
  }

  // ---------- Lo que la organización hace sobre sí misma ----------

  async getOwnOrg(tenant: TenantContext) {
    const row = await this.assertTenantExists(tenant.tenantId);
    const canManageTeam = hasPermission(tenant, "team.manage");
    const canManagePortfolio = hasPermission(tenant, "portfolio.manage");
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone,
      advertisingEnabled: row.advertisingEnabled,
      providerKey: row.providerKey,
      plan: row.plan,
      demoSeededAt: row.demoSeededAt,
      tenantRole: tenant.tenantRole,
      canManageTeam,
      canManagePortfolio,
      /** Permisos efectivos de la sesión (rol + excepciones). */
      permissions: tenant.permissions,
    };
  }

  async updateOwnOrg(tenant: TenantContext, dto: UpdateOwnOrgDto) {
    assertPermission(tenant, "team.manage");
    const row = await this.prisma.tenant.update({
      where: { id: tenant.tenantId },
      data: {
        ...(dto.contactEmail === undefined ? {} : { contactEmail: dto.contactEmail }),
        ...(dto.contactPhone === undefined ? {} : { contactPhone: dto.contactPhone }),
      },
    });
    return this.getOwnOrg({ ...tenant, tenantName: row.name });
  }

  async listOwnTeam(tenant: TenantContext) {
    const members = await this.prisma.tenantMembership.findMany({
      where: { tenantId: tenant.tenantId },
      include: MEMBERSHIP_INCLUDE,
      orderBy: { createdAt: "asc" },
    });
    const scopes = await this.prisma.productManagerScope.findMany({
      where: { tenantId: tenant.tenantId },
    });
    return {
      canManage: hasPermission(tenant, "team.manage"),
      members: members.map((membership) => ({
        ...this.serializeMember(membership),
        managedBrands: scopes.filter((scope) => scope.userId === membership.userId).map((scope) => scope.brandName),
      })),
    };
  }

  async createOwnMember(tenant: TenantContext, dto: CreateOwnMemberDto) {
    this.assertCanManageTeam(tenant);
    this.assertRoleAllowed(tenant.tenantType, dto.role);
    if (tenant.tenantRole !== "OWNER" && PRIVILEGED_ROLES.has(dto.role)) {
      throw new ForbiddenException("Solo el dueño puede sumar a alguien como dueño o administrador");
    }
    const generated = dto.password ? null : generatePassword();
    const membership = await this.createMemberUser(tenant.tenantId, {
      username: dto.username,
      email: dto.email,
      password: dto.password ?? generated!,
      role: dto.role,
      title: dto.title,
    });
    return {
      ...this.serializeMember(membership),
      managedBrands: [] as string[],
      ...(generated ? { generatedPassword: generated } : {}),
    };
  }

  async updateOwnMember(tenant: TenantContext, membershipId: string, dto: UpdateMembershipDto) {
    this.assertCanManageTeam(tenant);
    const membership = await this.assertMembershipInTenant(membershipId, tenant.tenantId);
    if (tenant.tenantRole !== "OWNER" && (PRIVILEGED_ROLES.has(membership.role) || (dto.role != null && PRIVILEGED_ROLES.has(dto.role)))) {
      throw new ForbiddenException("Solo el dueño puede cambiar a un dueño o administrador, o dar esos roles");
    }
    const updated = await this.updateMember(membershipId, dto);
    return this.serializeMember(updated);
  }

  async removeOwnMember(tenant: TenantContext, membershipId: string) {
    this.assertCanManageTeam(tenant);
    const membership = await this.assertMembershipInTenant(membershipId, tenant.tenantId);
    if (tenant.tenantRole !== "OWNER" && PRIVILEGED_ROLES.has(membership.role)) {
      throw new ForbiddenException("Solo el dueño puede quitar a un dueño o administrador");
    }
    if (membership.userId === tenant.userId) {
      throw new BadRequestException("No podés quitarte a vos mismo");
    }
    return this.removeMember(membershipId);
  }

  async resetOwnMemberPassword(tenant: TenantContext, membershipId: string, requireSetup = true) {
    this.assertCanManageTeam(tenant);
    const membership = await this.assertMembershipInTenant(membershipId, tenant.tenantId);
    if (tenant.tenantRole !== "OWNER" && PRIVILEGED_ROLES.has(membership.role)) {
      throw new ForbiddenException("Solo el dueño puede resetear la clave de un dueño o administrador");
    }
    // La cuenta es de la persona, no del comercio: si es administrador de NODO o
    // también está en otro comercio, la clave no se toca desde acá (que use «Olvidé mi contraseña»).
    const target = await this.prisma.user.findUnique({ where: { id: membership.userId }, select: { role: true } });
    const elsewhere = await this.prisma.tenantMembership.count({
      where: { userId: membership.userId, active: true, tenantId: { not: tenant.tenantId } },
    });
    if (target?.role === "ROLE_ADMIN" || elsewhere > 0) {
      throw new ForbiddenException("Esta persona también usa NODO en otro lado: que recupere su clave con «Olvidé mi contraseña».");
    }
    const password = generatePassword();
    await this.prisma.user.update({
      where: { id: membership.userId },
      // Contraseña nueva: se cierran las sesiones abiertas y se levanta el bloqueo. Es
      // temporal: al entrar tiene que confirmar su mail y elegir otra o conectar Google.
      data: {
        passwordHash: await argon2.hash(password),
        sessionVersion: { increment: 1 },
        failedLoginCount: 0,
        loginLockedUntil: null,
        mustSetupAccount: requireSetup,
      },
    });
    forgetSession(membership.userId);
    return { membershipId, generatedPassword: password, mustSetupAccount: requireSetup };
  }

  async setOwnProductManagerScope(tenant: TenantContext, membershipId: string, dto: SetProductManagerScopeDto) {
    this.assertCanManageTeam(tenant);
    await this.assertMembershipInTenant(membershipId, tenant.tenantId);
    return this.setProductManagerScope(membershipId, dto);
  }

  async listOwnAccessCodes(tenant: TenantContext) {
    this.assertCanIssueCodes(tenant, { mutate: false });
    const codes = await this.prisma.tenantAccessCode.findMany({
      where: { tenantId: tenant.tenantId },
      orderBy: { createdAt: "desc" },
    });
    return {
      canManage: hasPermission(tenant, "codes.manage"),
      codes,
    };
  }

  async createOwnAccessCode(tenant: TenantContext, dto: CreateAccessCodeDto) {
    this.assertCanIssueCodes(tenant, { mutate: true });
    return this.createAccessCode(tenant.tenantId, dto);
  }

  async revokeOwnAccessCode(tenant: TenantContext, codeId: string) {
    this.assertCanIssueCodes(tenant, { mutate: true });
    const code = await this.prisma.tenantAccessCode.findUnique({ where: { id: codeId } });
    if (!code || code.tenantId !== tenant.tenantId) {
      throw new NotFoundException("Código no encontrado");
    }
    return this.revokeAccessCode(codeId);
  }

  private assertCanIssueCodes(tenant: TenantContext, _opts: { mutate: boolean }) {
    if (tenant.tenantType === "RETAILER") {
      throw new ForbiddenException("Los códigos de vinculación son del distribuidor o la marca");
    }
    assertPermission(tenant, "codes.manage");
  }

  private assertCanManageTeam(tenant: TenantContext) {
    assertPermission(tenant, "team.manage");
  }

  private async assertMembershipInTenant(membershipId: string, tenantId: string) {
    const membership = await this.prisma.tenantMembership.findUnique({ where: { id: membershipId } });
    if (!membership || membership.tenantId !== tenantId) {
      throw new NotFoundException("Membresía no encontrada");
    }
    return membership;
  }

  // ---------- Alcance del Product Manager ----------

  async setProductManagerScope(membershipId: string, dto: SetProductManagerScopeDto) {
    const membership = await this.prisma.tenantMembership.findUnique({
      where: { id: membershipId },
      include: { tenant: true },
    });
    if (!membership) throw new NotFoundException("Membresía no encontrada");
    if (membership.role !== "PRODUCT_MANAGER") {
      throw new BadRequestException("Solo un Product Manager tiene marcas asignadas");
    }

    const brandNames = Array.from(new Set(dto.brandNames.map((name) => name.trim()).filter(Boolean)));
    await this.prisma.$transaction([
      this.prisma.productManagerScope.deleteMany({
        where: { tenantId: membership.tenantId, userId: membership.userId },
      }),
      this.prisma.productManagerScope.createMany({
        data: brandNames.map((brandName) => ({
          tenantId: membership.tenantId,
          userId: membership.userId,
          brandName,
        })),
      }),
    ]);
    return { membershipId, brandNames };
  }

  // ---------- Helpers ----------

  /**
   * `tenantRole` es el alcance funcional dentro de la organización y
   * `platformRole` el nivel de acceso a Nodo: son cosas distintas y la interfaz
   * las muestra por separado.
   */
  private serializeMember(membership: {
    id: string;
    role: string;
    title: string | null;
    active: boolean;
    user: { id: string; username: string; email: string; role: string; active: boolean; endDate: Date | null; mustSetupAccount?: boolean };
  }) {
    return {
      membershipId: membership.id,
      tenantRole: membership.role,
      title: membership.title,
      membershipActive: membership.active,
      userId: membership.user.id,
      username: membership.user.username,
      email: membership.user.email,
      platformRole: membership.user.role,
      active: membership.user.active,
      endDate: membership.user.endDate,
      mustSetupAccount: Boolean(membership.user.mustSetupAccount),
    };
  }

  private serializeLink(
    link: {
      id: string;
      status: string;
      discountPercent: Prisma.Decimal | null;
      notes: string | null;
      clientTenant?: { id: string; name: string; type: string };
      supplierTenant?: { id: string; name: string; type: string };
      accountManager: { id: string; username: string; email: string } | null;
    },
    side: "supplier" | "client"
  ) {
    return {
      linkId: link.id,
      status: link.status,
      discountPercent: link.discountPercent,
      notes: link.notes,
      accountManager: link.accountManager,
      tenant: side === "supplier" ? link.supplierTenant : link.clientTenant,
    };
  }

  private async assertTenantExists(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException("Organización no encontrada");
    return tenant;
  }

  private async assertTenantNameFree(name: string, exceptId?: string) {
    const clash = await this.prisma.tenant.findFirst({
      where: { name: name.trim(), ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
    if (clash) throw new ConflictException("Ya existe una organización con ese nombre");
  }

  private async assertProviderKeyFree(providerKey: string, exceptId?: string) {
    const clash = await this.prisma.tenant.findFirst({
      where: { providerKey, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
    if (clash) throw new ConflictException(`El proveedor ya está asignado a ${clash.name}`);
  }

  private async assertBrandFree(brandId: string, exceptId?: string) {
    const brand = await this.prisma.brandAccount.findUnique({ where: { id: brandId } });
    if (!brand) throw new NotFoundException("Marca no encontrada");
    const clash = await this.prisma.tenant.findFirst({
      where: { brandId, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
    if (clash) throw new ConflictException(`La marca ya está asignada a ${clash.name}`);
  }

  private assertProviderKeyMatchesType(type: TenantType, providerKey?: string | null) {
    if (providerKey && type === "RETAILER") {
      throw new BadRequestException("Un comercio no puede tener un proveedor del catálogo asignado");
    }
  }

  private assertBrandMatchesType(type: TenantType, brandId?: string | null) {
    if (brandId && type !== "BRAND") {
      throw new BadRequestException("Solo una organización de tipo marca puede tener una marca asignada");
    }
  }

  private assertRoleAllowed(type: TenantType, role: TenantRole) {
    if (!TENANT_ROLES_BY_TYPE[type].includes(role)) {
      throw new BadRequestException("Ese rol no aplica al tipo de organización");
    }
  }

  private async assertNotLastOwner(tenantId: string, exceptMembershipId: string) {
    const others = await this.prisma.tenantMembership.count({
      where: { tenantId, role: "OWNER", active: true, id: { not: exceptMembershipId } },
    });
    if (others === 0) {
      throw new BadRequestException("La organización tiene que conservar al menos un dueño activo");
    }
  }
}
