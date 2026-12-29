import { learnedIibb } from "../pricing/learned-iibb";
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import {
  getPlanCapabilities,
  isListProviderKey,
  isTenantPlan,
  mergeLearnedPaymentOptions,
  providerHasCatalogAdapter,
  parsePaymentOptions,
  providerHasIvaRate,
  type IvaAdjustment,
  type PaymentOption,
  type Provider,
  selectSearchProviders,
} from "@nodo/shared";
import { domainEvents } from "../common/events/domain-events";
import { isDemoDistributorKey, viewerSeesDemoCatalog } from "../onboarding/onboarding-demo";
import { CURATED_LIST_PROVIDERS } from "../list-import/known-formats";
import { PrismaService } from "../prisma/prisma.service";
import { snapshotJson } from "../providers/json-value";
import { storefrontHiddenReason, storefrontPublicName, type StorefrontStatusValue } from "../storefront/storefront-rules";

export type PurchasePolicyView = {
  /** API o LIST: con LIST los precios salen de una planilla y el carrito solo arma un mensaje. */
  priceChannel: "API" | "LIST";
  manualIibbPercent: number | null;
  manualPerceptionsPercent: number | null;
  /** Última percepción (%) cotizada por el portal, recordada entre consultas. */
  learnedIibbPercent: number | null;
  learnedIibbAt: string | null;
  /** Formas de pago con su descuento o recargo. Solo informativas. */
  paymentOptions: PaymentOption[];
  acceptsOffline: boolean;
  acceptsScheme: boolean;
  offlineIvaAdjustment: IvaAdjustment | null;
  schemeIvaAdjustment: IvaAdjustment | null;
  schemeDiscountPercent: number | null;
};

/** Un proveedor tal como lo ve un comercio, y por qué lo ve. */
export interface VisibleProvider {
  provider: Provider;
  name: string;
  /** `true` cuando hay vínculo: se le puede cargar la cuenta y traer catálogo. */
  linked: boolean;
  /** `true` cuando aparece solo porque el distribuidor pagó publicidad. */
  advertised: boolean;
  /** `true` cuando el comercio se conectó solo cargando su lista: sin vendedor ni chat hasta que el proveedor lo reconozca. */
  selfConnected: boolean;
  accountManager: { name: string; email: string } | null;
  discountPercent: number | null;
  /** Vínculo comercial, para abrir el chat. Ausente si solo hay publicidad. */
  linkId: string | null;
  /** Cómo este comercio compra offline / en esquema a este distribuidor. */
  purchase: PurchasePolicyView;
  /**
   * El administrador lo ocultó en toda la plataforma: el vínculo sigue, pero su
   * catálogo no aparece en el buscador ni en ninguna vista. Nunca aplica a lo que
   * excepciones: oculto es para todos, salvo las organizaciones habilitadas (ver `hiddenForViewer`).
   */
  platformHidden: boolean;
  /**
   * Participa del buscador. El plan Base busca en hasta 5 a la vez: el resto sigue
   * conectado (credenciales, lista, vínculo intactos) pero fuera de la búsqueda.
   * Ver docs/PLAN_SUSCRIPCIONES.md.
   */
  inSearch: boolean;
  /**
   * Auto-sync pausado por fallos seguidos: su catálogo (con precios viejos) sale del
   * buscador y no ocupa lugar del plan hasta que el comercio lo reactive.
   */
  syncPaused: boolean;
  /** Lo que eligió el comercio: `null` = nunca tocó el interruptor. */
  includeInSearch: boolean | null;
  /**
   * Tiene precios del comercio: cuenta sincronizada, lista aplicada o lista del
   * distribuidor vinculado. Sin esto no entra al buscador ni ocupa lugar del plan.
   */
  configured: boolean;
  /**
   * Es la tienda de otro comercio (Vender en NODO, docs/PLAN_VENDER_EN_NODO.md):
   * se compra a confirmar por la tienda, no ocupa lugar del plan y no aparece en
   * Proveedores. `name` es el nombre del comercio.
   */
  storefront: boolean;
  /** Tienda de otro comercio: cómo contactarla (lo cargó el dueño para quien le compra). */
  storefrontContact?: { phone: string | null; note: string | null } | null;
}

/** Cuántos proveedores buscan a la vez y cuántos permite el plan. */
export interface SearchUsage {
  connectedProviders: number;
  activeSearchProviders: number;
  maxSearchProviders: number | null;
}

/**
 * Qué proveedores existen para una organización.
 *
 * El descubrimiento en NODO es cerrado: un comercio conoce los distribuidores con los
 * que tiene vínculo y nada más. Un proveedor no vinculado no aparece ni siquiera como
 * existente — no es que esté deshabilitado, es que para ese comercio no existe. Las
 * únicas dos formas de que aparezca alguien nuevo son que el distribuidor pague
 * publicidad o que le pase un código de acceso por fuera de la plataforma.
 */
@Injectable()
export class TenantVisibilityService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Guarda la percepción que el portal del proveedor le cotizó al comercio.
   *
   * El carrito es el único lugar donde el sistema pregunta por percepciones, y
   * solo pregunta por los proveedores que tienen items adentro. Si eso viviera
   * únicamente en el navegador, bastaba pasar unos días sin armar un carrito de
   * ese proveedor —o entrar desde otra máquina— para que la percepción
   * desapareciera de la búsqueda. Se recuerda acá y se pisa cuando el portal
   * cotiza distinto.
   */
  async recordObservedIibb(tenantId: string, provider: string, percent: number): Promise<PurchasePolicyView> {
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      throw new BadRequestException("Porcentaje de percepción fuera de rango");
    }
    // Un % que no es redondo está mal calculado: se conserva el que había.
    const learnedIibbPercent = learnedIibb(percent);
    if (learnedIibbPercent == null) {
      const current = await this.prisma.providerSyncConfig.findUnique({
        where: { tenantId_provider: { tenantId, provider } },
      });
      return purchaseFromConfig(provider, current ?? undefined);
    }
    const config = await this.prisma.providerSyncConfig.upsert({
      where: { tenantId_provider: { tenantId, provider } },
      create: { tenantId, provider, learnedIibbPercent, learnedIibbAt: new Date() },
      update: { learnedIibbPercent, learnedIibbAt: new Date() },
    });
    return purchaseFromConfig(provider, config);
  }

  /** Formas de pago que informó el portal al cotizar. No pisa lo cargado a mano. */
  async recordObservedPaymentOptions(
    tenantId: string,
    provider: string,
    options: unknown
  ): Promise<PurchasePolicyView> {
    const learned = parsePaymentOptions(options).map((o) => ({
      ...o,
      source: "cart" as const,
      at: new Date().toISOString(),
    }));
    const current = await this.prisma.providerSyncConfig.findUnique({
      where: { tenantId_provider: { tenantId, provider } },
      select: { paymentOptions: true },
    });
    const merged = mergeLearnedPaymentOptions(parsePaymentOptions(current?.paymentOptions), learned);
    const config = await this.prisma.providerSyncConfig.upsert({
      where: { tenantId_provider: { tenantId, provider } },
      create: { tenantId, provider, paymentOptions: snapshotJson(merged) },
      update: { paymentOptions: snapshotJson(merged) },
    });
    return purchaseFromConfig(provider, config);
  }

  async listFor(tenantId: string, viewerUserId?: string): Promise<VisibleProvider[]> {
    const propio = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, name: true, type: true, providerKey: true, plan: true },
    });
    if (!propio) return [];
    const hidden = await this.platformHiddenProviders();

    // Un distribuidor no le compra a nadie: lo único que ve es su propio catálogo.
    if (propio.type !== "RETAILER") {
      if (!propio.providerKey) return [];
      const ownConfig = await this.prisma.providerSyncConfig.findUnique({
        where: { tenantId_provider: { tenantId, provider: propio.providerKey } },
      });
      return [
        {
          provider: propio.providerKey as Provider,
          name: propio.name,
          linked: true,
          advertised: false,
          selfConnected: false,
          accountManager: null,
          discountPercent: null,
          linkId: null,
          purchase: purchaseFromConfig(propio.providerKey, ownConfig),
          // El distribuidor siempre ve su propio catálogo.
          platformHidden: false,
          inSearch: true,
          // El distribuidor ve su propio catálogo aunque la sync esté pausada.
          syncPaused: false,
          includeInSearch: null,
          configured: true,
          storefront: false,
        },
      ];
    }

    const includeDemo = viewerUserId ? await this.viewerSeesDemo(viewerUserId) : await this.tenantInTour(tenantId);
    const now = new Date();
    const [links, publicitados, configs] = await Promise.all([
      this.prisma.tenantLink.findMany({
        where: {
          clientTenantId: tenantId,
          status: { in: ["ACTIVE", "LIST_CONNECTED"] },
          supplierTenant: { active: true, providerKey: { not: null } },
        },
        include: {
          supplierTenant: { select: { name: true, providerKey: true } },
          accountManager: { select: { username: true, email: true } },
        },
      }),
      this.prisma.adCampaign.findMany({
        where: {
          status: "ACTIVE",
          startsAt: { lte: now },
          OR: [{ endsAt: null }, { endsAt: { gte: now } }],
          slot: { key: "discovery", enabled: true },
          tenant: {
            type: "DISTRIBUTOR",
            active: true,
            advertisingEnabled: true,
            providerKey: { not: null },
          },
        },
        select: { tenant: { select: { id: true, name: true, providerKey: true } } },
      }),
      this.prisma.providerSyncConfig.findMany({
        where: { tenantId },
        select: {
          provider: true,
          priceChannel: true,
          manualIibbPercent: true,
          manualPerceptionsPercent: true,
          learnedIibbPercent: true,
          learnedIibbAt: true,
          paymentOptions: true,
          acceptsOffline: true,
          acceptsScheme: true,
          offlineIvaAdjustment: true,
          schemeIvaAdjustment: true,
          schemeDiscountPercent: true,
          includeInSearch: true,
          includeInSearchAt: true,
          pausedAt: true,
        },
      }),
    ]);
    const configByProvider = new Map(configs.map((c) => [c.provider, c]));
    const syncPaused = (provider: string) => Boolean(configByProvider.get(provider)?.pausedAt);

    const visibles = new Map<string, Omit<VisibleProvider, "platformHidden" | "inSearch" | "syncPaused" | "includeInSearch" | "configured" | "storefront">>();

    for (const link of links) {
      const key = link.supplierTenant.providerKey as Provider;
      if (isDemoDistributorKey(key) && !includeDemo) continue;
      const selfConnected = link.status === "LIST_CONNECTED";
      visibles.set(key, {
        provider: key,
        name: link.supplierTenant.name,
        linked: true,
        advertised: false,
        selfConnected,
        accountManager:
          link.accountManager && !selfConnected
            ? { name: link.accountManager.username, email: link.accountManager.email }
            : null,
        // Sin vendedor no hay con quién chatear: el vínculo existe pero no se ofrece.
        linkId: selfConnected ? null : link.id,
        discountPercent: link.discountPercent == null ? null : Number(link.discountPercent),
        purchase: purchaseFromConfig(key, configByProvider.get(key)),
      });
    }

    // La publicidad paga solo agrega presencia: deja que el comercio sepa que el
    // distribuidor existe y pueda conectarse, no le abre el catálogo de nadie.
    for (const row of publicitados) {
      const anunciante = row.tenant;
      const key = anunciante.providerKey as Provider;
      if (isDemoDistributorKey(key) && !includeDemo) continue;
      if (visibles.has(key) || anunciante.id === tenantId) continue;
      visibles.set(key, {
        provider: key,
        name: anunciante.name,
        linked: false,
        advertised: true,
        selfConnected: false,
        accountManager: null,
        discountPercent: null,
        linkId: null,
        purchase: purchaseFromConfig(key, null),
      });
    }

    // Directorio abierto: todo comercio ve los distribuidores de NODO con integración
    // real y los de los que alguien ya obtuvo el catálogo (subiendo una lista), y
    // se conecta con su cuenta o con su propia lista; ve sus precios, no los de otro.
    // Los códigos de acceso siguen funcionando igual; con PROVIDER_DIRECTORY_OPEN=false
    // se vuelve a que solo aparezca lo vinculado por código o publicidad.
    if (providerDirectoryOpen()) {
      const directorio = await this.prisma.tenant.findMany({
        // Las tiendas de comercios no van al directorio: se ven solo si el comercio las acepta.
        // Los locales scrapeados tampoco: se eligen desde «Locales como proveedor».
        where: { type: "DISTRIBUTOR", active: true, providerKey: { not: null }, storefrontOf: { is: null }, retailSupplierOf: { is: null } },
        select: { id: true, name: true, providerKey: true },
      });
      const withCatalog = await this.providersWithCatalog(
        directorio.map((d) => d.providerKey as string).filter((k) => !visibles.has(k))
      );
      for (const d of directorio) {
        const key = d.providerKey as Provider;
        if (isDemoDistributorKey(key)) continue;
        if (visibles.has(key) || d.id === tenantId) continue;
        // Con integración real alcanza: el primer comercio que cargue su cuenta trae el catálogo.
        // Igual con los de lista que dio de alta la plataforma (Aula): el primero que la sube trae el catálogo.
        if (!withCatalog.has(key) && !providerHasCatalogAdapter(key) && !CURATED_LIST_PROVIDERS.has(key)) continue;
        visibles.set(key, {
          provider: key,
          name: d.name,
          linked: false,
          advertised: false,
          selfConnected: false,
          accountManager: null,
          discountPercent: null,
          linkId: null,
          purchase: purchaseFromConfig(key, configByProvider.get(key)),
        });
      }
    }

    // El administrador de la plataforma ve todo: cada distribuidor activo con clave
    // de proveedor aparece vinculado, sin código de acceso ni vendedor asignado.
    const platformAdminOrg = await this.isPlatformAdminOrg(tenantId, viewerUserId);
    if (platformAdminOrg) {
      const distribuidores = await this.prisma.tenant.findMany({
        // Los locales scrapeados no: los ve solo si los eligió como proveedor.
        where: { type: "DISTRIBUTOR", active: true, providerKey: { not: null }, retailSupplierOf: { is: null } },
        select: { id: true, name: true, providerKey: true },
      });
      for (const d of distribuidores) {
        const key = d.providerKey as Provider;
        if (isDemoDistributorKey(key) && !includeDemo) continue;
        const current = visibles.get(key);
        if (current?.linked || d.id === tenantId) continue;
        visibles.set(key, {
          provider: key,
          name: d.name,
          linked: true,
          advertised: false,
          selfConnected: false,
          accountManager: null,
          discountPercent: null,
          linkId: null,
          purchase: purchaseFromConfig(key, configByProvider.get(key)),
        });
      }
    }

    // Vender en NODO: la tienda de otro comercio se ve con su nombre público y solo
    // mientras está abierta (y con el stock al día si el dueño eligió ocultarla al
    // vencer). La propia no se ve.
    const storefronts = await this.storefrontsByKey();
    for (const [key, sf] of storefronts) {
      if (!visibles.has(key)) continue;
      // Una tienda solo se ve con su vínculo (la aceptó). Sin él, no existe para este comercio.
      if (!visibles.get(key)!.linked) {
        visibles.delete(key);
        continue;
      }
      if (sf.retailerTenantId === tenantId || storefrontHiddenReason(sf, now) !== null) {
        visibles.delete(key);
        continue;
      }
      visibles.set(key, { ...visibles.get(key)!, name: sf.name, linked: true, selfConnected: true, linkId: null, accountManager: null, advertised: false });
    }

    // Administración ve todo lo vinculado como configurado: opera sin cuenta propia.
    const priced = platformAdminOrg ? null : await this.providersWithPrices(tenantId, [...visibles.keys()]);
    const rows = [...visibles.values()]
      .map((v) => ({
        ...v,
        platformHidden: hiddenForViewer(hidden, v.provider, tenantId),
        configured: priced === null || priced.has(v.provider),
        storefront: storefronts.has(v.provider),
        storefrontContact: storefronts.has(v.provider)
          ? { phone: storefronts.get(v.provider)!.contactPhone, note: storefronts.get(v.provider)!.contactNote }
          : null,
      }))
      // Oculto por la plataforma = para un comercio no existe: ni búsqueda, ni
      // Proveedores, ni avisos. Solo Administración lo sigue viendo para gestionarlo.
      .filter((v) => platformAdminOrg || !v.platformHidden)
      .sort((a, b) => a.name.localeCompare(b.name, "es"));

    // Administración opera sin tope; el resto, según el plan de la organización.
    const max = platformAdminOrg ? null : maxSearchProvidersFor(propio.plan);
    const inSearch = selectSearchProviders(
      rows
        // Un proveedor sin configurar no busca ni le quita el lugar a uno configurado.
        // Los demos del recorrido guiado tampoco: buscan aparte, sin ocupar lugar del plan.
        // Con el sync pausado por error tampoco: sus precios quedaron viejos y fallan al comprar.
        .filter((v) => v.linked && !v.platformHidden && v.configured && !syncPaused(v.provider) && !isDemoDistributorKey(v.provider) && !v.storefront)
        .map((v) => ({
          provider: v.provider,
          name: v.name,
          includeInSearch: configByProvider.get(v.provider)?.includeInSearch ?? null,
          chosenAt: configByProvider.get(v.provider)?.includeInSearchAt ?? null,
        })),
      max
    );
    for (const v of rows) {
      if (syncPaused(v.provider)) continue;
      const choice = configByProvider.get(v.provider)?.includeInSearch ?? null;
      if (isDemoDistributorKey(v.provider) && v.linked && !v.platformHidden && choice !== false) inSearch.add(v.provider);
      // Las tiendas de otros comercios buscan aparte, sin ocupar lugar del plan.
      if (v.storefront && v.linked && !v.platformHidden && v.configured && choice !== false) inSearch.add(v.provider);
    }
    return rows.map((v) => ({
      ...v,
      inSearch: inSearch.has(v.provider),
      syncPaused: syncPaused(v.provider),
      includeInSearch: configByProvider.get(v.provider)?.includeInSearch ?? null,
    }));
  }

  /** Tiendas de comercios (Vender en NODO) por clave de proveedor. Son pocas: se leen todas. */
  private async storefrontsByKey() {
    const rows = await this.prisma.storefront.findMany({
      select: {
        status: true,
        stockConfirmedAt: true,
        stockValidDays: true,
        staleAction: true,
        displayName: true,
        retailerTenantId: true,
        contactPhone: true,
        contactNote: true,
        retailerTenant: { select: { name: true, active: true } },
        supplierTenant: { select: { providerKey: true } },
      },
    });
    const map = new Map<
      string,
      {
        status: StorefrontStatusValue;
        stockConfirmedAt: Date | null;
        stockValidDays: number;
        staleAction: string;
        retailerTenantId: string;
        name: string;
        ownerActive: boolean;
        contactPhone: string | null;
        contactNote: string | null;
      }
    >();
    for (const r of rows) {
      if (!r.supplierTenant.providerKey) continue;
      map.set(r.supplierTenant.providerKey, {
        status: r.status,
        stockConfirmedAt: r.stockConfirmedAt,
        stockValidDays: r.stockValidDays,
        staleAction: r.staleAction,
        retailerTenantId: r.retailerTenantId,
        name: storefrontPublicName(r, r.retailerTenant.name),
        ownerActive: r.retailerTenant.active,
        contactPhone: r.contactPhone,
        contactNote: r.contactNote,
      });
    }
    return map;
  }

  /** Conectados y activos en búsqueda, para el contador del panel y `/my/subscription`. */
  async searchUsage(tenantId: string, viewerUserId?: string): Promise<SearchUsage> {
    const [visibles, tenant, platformAdminOrg] = await Promise.all([
      this.listFor(tenantId, viewerUserId),
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: true, type: true } }),
      this.isPlatformAdminOrg(tenantId, viewerUserId),
    ]);
    const linked = visibles.filter((v) => v.linked && v.configured && !isDemoDistributorKey(v.provider) && !v.storefront);
    return {
      connectedProviders: linked.length,
      activeSearchProviders: linked.filter((v) => v.inSearch).length,
      maxSearchProviders:
        platformAdminOrg || tenant?.type !== "RETAILER" ? null : maxSearchProvidersFor(tenant?.plan ?? "PRO"),
    };
  }

  /**
   * Prende o apaga un proveedor en el buscador. Nunca toca credenciales, lista ni
   * vínculo. Prender uno de más con el plan Base responde 409 `PLAN_SEARCH_LIMIT`.
   */
  async setIncludeInSearch(
    tenantId: string,
    provider: Provider,
    enabled: boolean,
    opts: { viewerUserId?: string; onLimit: (max: number, active: number) => Error }
  ): Promise<SearchUsage & { provider: Provider; inSearch: boolean }> {
    const visible = await this.assertLinked(tenantId, provider, opts.viewerUserId);
    if (enabled && !visible.inSearch) {
      const usage = await this.searchUsage(tenantId, opts.viewerUserId);
      if (usage.maxSearchProviders != null && usage.activeSearchProviders >= usage.maxSearchProviders) {
        throw opts.onLimit(usage.maxSearchProviders, usage.activeSearchProviders);
      }
    }
    await this.prisma.providerSyncConfig.upsert({
      where: { tenantId_provider: { tenantId, provider } },
      create: { tenantId, provider, includeInSearch: enabled, includeInSearchAt: new Date() },
      update: { includeInSearch: enabled, includeInSearchAt: new Date() },
    });
    const usage = await this.searchUsage(tenantId, opts.viewerUserId);
    const after = (await this.listFor(tenantId, opts.viewerUserId)).find((v) => v.provider === provider);
    return { ...usage, provider, inSearch: Boolean(after?.inSearch) };
  }

  /**
   * El comercio corta con un proveedor: borra su cuenta, deja de mostrar sus
   * precios y revoca el vínculo. No borra historial (pedidos, cargas de lista).
   * Volver a conectarse (código, lista o cuenta) lo reactiva desde cero.
   */
  async disconnect(tenantId: string, provider: Provider, viewerUserId?: string) {
    if (isDemoDistributorKey(provider)) throw new BadRequestException("Los distribuidores de ejemplo se van solos al terminar el recorrido");
    const visible = (await this.listFor(tenantId, viewerUserId)).find((v) => v.provider === provider);
    if (!visible?.linked) throw new NotFoundException("Proveedor no encontrado");
    const supplier = await this.prisma.tenant.findUnique({ where: { providerKey: provider }, select: { id: true } });
    if (!supplier) throw new NotFoundException("Proveedor no encontrado");
    await this.prisma.$transaction([
      this.prisma.credential.deleteMany({ where: { tenantId, providerName: provider } }),
      this.prisma.tenantProductOffer.updateMany({ where: { tenantId, provider, active: true }, data: { active: false } }),
      this.prisma.providerSyncConfig.updateMany({
        where: { tenantId, provider },
        data: { enabled: false, includeInSearch: null, includeInSearchAt: null },
      }),
      this.prisma.tenantLink.updateMany({
        where: { clientTenantId: tenantId, supplierTenantId: supplier.id },
        data: { status: "REVOKED" },
      }),
      // Si es la tienda de un local, queda como que eligió no verla (no se le vuelve a ofrecer).
      this.prisma.storefrontAudience.updateMany({
        where: { buyerTenantId: tenantId, storefront: { supplierTenantId: supplier.id }, status: { in: ["PENDING", "ACCEPTED"] } },
        data: { status: "DECLINED", decidedAt: new Date() },
      }),
    ]);
    return { provider, disconnected: true };
  }

  /**
   * Proveedores de los que alguien ya obtuvo el catálogo (hay fichas). Una
   * consulta por clave con el índice (provider, name): no recorre la tabla.
   */
  private async providersWithCatalog(providers: string[]): Promise<Set<string>> {
    if (providers.length === 0) return new Set();
    const rows = await this.prisma.$queryRaw<{ provider: string }[]>`
      SELECT k AS provider FROM unnest(${providers}::text[]) AS k
      WHERE EXISTS (SELECT 1 FROM "ProviderSyncCache" c WHERE c."provider" = k)`;
    return new Set(rows.map((r) => r.provider));
  }

  /** Proveedores con al menos una oferta activa con precio de este comercio. */
  private async providersWithPrices(tenantId: string, providers: string[]): Promise<Set<string>> {
    if (providers.length === 0) return new Set();
    const rows = await this.prisma.tenantProductOffer.groupBy({
      by: ["provider"],
      where: {
        tenantId,
        active: true,
        provider: { in: providers },
        OR: [{ price: { gt: 0 } }, { finalPrice: { gt: 0 } }],
      },
      _count: { _all: true },
    });
    return new Set(rows.map((r) => r.provider));
  }

  /** Ocultos por la plataforma → organizaciones que igual los ven. */
  private async platformHiddenProviders(): Promise<HiddenProviders> {
    const rows = await this.prisma.providerDisplayConfig.findMany({
      where: { visible: false },
      select: { provider: true, allowedTenantIds: true },
    });
    // Los distribuidores de prueba del recorrido no se ocultan nunca: ya solo los ve
    // quien está en el recorrido, y ocultos dejaban a cada comercio nuevo con la
    // búsqueda vacía y el paso del carrito trabado.
    return new Map(
      rows.filter((r) => !isDemoDistributorKey(r.provider)).map((r) => [r.provider, new Set(r.allowedTenantIds)])
    );
  }

  /**
   * Vista de Administración: ve todo, oculto incluido, y sin tope del plan.
   *
   * Con quien mira, es solo el administrador de plataforma. Administración espeja a
   * Comercio de Pruebas (lo mira con su id): antes bastaba eso para que toda la gente
   * real de Comercio de Pruebas viera lo oculto. Sin quien mira (snapshots, conteos),
   * solo cuenta un administrador que sea miembro de esta misma organización.
   */
  private async isPlatformAdminOrg(tenantId: string, viewerUserId?: string): Promise<boolean> {
    if (viewerUserId) {
      const viewer = await this.prisma.user.findUnique({ where: { id: viewerUserId }, select: { role: true } });
      return viewer?.role === "ROLE_ADMIN";
    }
    const admin = await this.prisma.tenantMembership.findFirst({
      where: { active: true, tenantId, user: { role: "ROLE_ADMIN" } },
      select: { id: true },
    });
    return admin != null;
  }

  /**
   * Proveedores que la plataforma le oculta a esta organización (Administración →
   * Visibilidad): para ella no existen. Para lo que no pasa por `listFor`: noticias,
   * publicidad, chat, directorio, mapa de marcas, tiendas, "mismo producto en…".
   */
  async platformHiddenFor(tenantId: string, viewerUserId?: string): Promise<Set<string>> {
    const [hidden, admin] = await Promise.all([
      this.platformHiddenProviders(),
      this.isPlatformAdminOrg(tenantId, viewerUserId),
    ]);
    if (admin) return new Set();
    return new Set([...hidden.keys()].filter((provider) => hiddenForViewer(hidden, provider, tenantId)));
  }

  /**
   * Llamadas que no dicen quién mira (estado, listas, configuración de un
   * proveedor): los demos se ven mientras alguien del comercio está en el recorrido.
   */
  private async tenantInTour(tenantId: string): Promise<boolean> {
    const members = await this.prisma.tenantMembership.findMany({
      where: { tenantId, active: true, user: { active: true } },
      select: {
        user: {
          select: { role: true, onboardingCompletedAt: true, onboardingReplay: true, onboardingPreviewRestoreTenantId: true },
        },
      },
    });
    return members.some((m) => viewerSeesDemoCatalog(m.user));
  }

  private async viewerSeesDemo(userId?: string): Promise<boolean> {
    if (!userId) return false;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        onboardingCompletedAt: true,
        onboardingReplay: true,
        onboardingPreviewRestoreTenantId: true,
      },
    });
    return Boolean(user && viewerSeesDemoCatalog(user));
  }

  /** Claves de los proveedores cuyo catálogo puede leer esta organización. */
  async linkedProviderKeys(tenantId: string, viewerUserId?: string): Promise<string[]> {
    const visibles = await this.listFor(tenantId, viewerUserId);
    return visibles.filter((v) => v.linked).map((v) => v.provider);
  }

  /** Vinculados y no ocultos por la plataforma: de estos se puede leer catálogo. */
  async readableCatalogKeys(tenantId: string, viewerUserId?: string): Promise<string[]> {
    const visibles = await this.listFor(tenantId, viewerUserId);
    return visibles.filter((v) => v.linked && !v.platformHidden).map((v) => v.provider);
  }

  /** Los que participan del buscador y del catálogo agregado (respeta el tope del plan). */
  async searchableCatalogKeys(tenantId: string, viewerUserId?: string): Promise<string[]> {
    const visibles = await this.listFor(tenantId, viewerUserId);
    return visibles.filter((v) => v.inSearch).map((v) => v.provider);
  }

  async canSearch(tenantId: string, provider: Provider, viewerUserId?: string): Promise<boolean> {
    const visible = (await this.listFor(tenantId, viewerUserId)).find((v) => v.provider === provider);
    return Boolean(visible?.inSearch);
  }

  async canReadCatalog(tenantId: string, provider: Provider, viewerUserId?: string): Promise<boolean> {
    const visible = (await this.listFor(tenantId, viewerUserId)).find((v) => v.provider === provider);
    return Boolean(visible?.linked && !visible.platformHidden);
  }

  async isLinked(tenantId: string, provider: Provider, viewerUserId?: string): Promise<boolean> {
    const visible = (await this.listFor(tenantId, viewerUserId)).find((v) => v.provider === provider);
    return Boolean(visible?.linked);
  }

  /**
   * Corta si la organización no tiene por qué saber que ese proveedor existe.
   *
   * Responde 404 y no 403 a propósito: un "no tenés permiso" ya confirmaría que el
   * proveedor existe, que es justamente lo que no se puede filtrar.
   */
  async assertVisible(tenantId: string, provider: Provider, viewerUserId?: string): Promise<VisibleProvider> {
    const visible = (await this.listFor(tenantId, viewerUserId)).find((v) => v.provider === provider);
    if (!visible) throw new NotFoundException("Proveedor no encontrado");
    return visible;
  }

  /** Igual, pero además exige vínculo: ver que existe no alcanza para operar. */
  /**
   * Para hacer un pedido: vínculo, y que la plataforma no lo tenga pausado. Un
   * carrito armado antes de que se ocultara no puede terminar en un pedido.
   */
  async assertOrderable(tenantId: string, provider: Provider, viewerUserId?: string): Promise<VisibleProvider> {
    const visible = await this.assertLinked(tenantId, provider, viewerUserId);
    if (visible.platformHidden) {
      throw new ForbiddenException(`${visible.name} está pausado en NODO por ahora: no se pueden hacer pedidos.`);
    }
    return visible;
  }

  async assertLinked(tenantId: string, provider: Provider, viewerUserId?: string): Promise<VisibleProvider> {
    const visible = await this.assertVisible(tenantId, provider, viewerUserId);
    if (!visible.linked) {
      throw new ForbiddenException(
        `Todavía no estás vinculado con ${visible.name}. Pedile un código de acceso para conectarte.`
      );
    }
    return visible;
  }

  /**
   * Deja vinculado al comercio con un proveedor que ya podía ver.
   *
   * Es lo que pasa cuando alguien carga la cuenta de un distribuidor que descubrió por
   * publicidad: tener cuenta con ellos *es* el vínculo, no hace falta pedir un código
   * para algo que el distribuidor ya eligió mostrar.
   */
  async ensureLinked(tenantId: string, provider: Provider): Promise<VisibleProvider> {
    const visible = await this.assertVisible(tenantId, provider);
    if (visible.linked) return visible;

    const supplier = await this.prisma.tenant.findUnique({
      where: { providerKey: provider },
      select: { id: true },
    });
    if (!supplier) throw new NotFoundException("Proveedor no encontrado");

    // Una suspensión la decide el distribuidor: cargar la cuenta no la levanta.
    const current = await this.prisma.tenantLink.findUnique({
      where: { clientTenantId_supplierTenantId: { clientTenantId: tenantId, supplierTenantId: supplier.id } },
      select: { status: true },
    });
    if (current?.status === "SUSPENDED") {
      throw new ForbiddenException("Este distribuidor suspendió tu cuenta en NODO. Consultalo con tu vendedor.");
    }

    await this.prisma.tenantLink.upsert({
      where: {
        clientTenantId_supplierTenantId: { clientTenantId: tenantId, supplierTenantId: supplier.id },
      },
      create: { clientTenantId: tenantId, supplierTenantId: supplier.id, status: "ACTIVE" },
      update: { status: "ACTIVE" },
    });
    domainEvents.emit("tenant.linked", { clientTenantId: tenantId, supplierTenantId: supplier.id, provider });
    return { ...visible, linked: true, advertised: false };
  }
}

/** Todos los comercios ven el directorio de distribuidores integrados (por defecto, sí). */
export function providerDirectoryOpen(): boolean {
  return process.env.PROVIDER_DIRECTORY_OPEN !== "false";
}

function maxSearchProvidersFor(plan: string | null | undefined): number | null {
  return getPlanCapabilities(isTenantPlan(plan) ? plan : "PRO").maxSearchProviders;
}

const EMPTY_PURCHASE: PurchasePolicyView = {
  priceChannel: "API",
  manualIibbPercent: null,
  manualPerceptionsPercent: null,
  learnedIibbPercent: null,
  learnedIibbAt: null,
  paymentOptions: [],
  acceptsOffline: false,
  acceptsScheme: false,
  offlineIvaAdjustment: null,
  schemeIvaAdjustment: null,
  schemeDiscountPercent: null,
};

function asAdj(value: unknown): IvaAdjustment | null {
  return value === "REMOVE" || value === "HALF" || value === "FLAT_10_5" ? value : null;
}

function purchaseFromConfig(
  provider: string,
  config: {
    priceChannel?: string | null;
    manualIibbPercent?: unknown;
    manualPerceptionsPercent?: unknown;
    learnedIibbPercent?: unknown;
    learnedIibbAt?: Date | string | null;
    paymentOptions?: unknown;
    acceptsOffline: boolean;
    acceptsScheme: boolean;
    offlineIvaAdjustment?: string | null;
    schemeIvaAdjustment?: string | null;
    ivaAdjustment?: string | null;
    schemeDiscountPercent: unknown;
  } | null | undefined
): PurchasePolicyView {
  const priceChannel: "API" | "LIST" =
    config?.priceChannel === "LIST" ||
    isListProviderKey(provider) ||
    // Sin integración (Ashir, GC, HDC) no hay portal al que mandarle el pedido:
    // siempre por lista, aunque una config vieja haya quedado en API.
    !providerHasCatalogAdapter(provider)
      ? "LIST"
      : "API";
  const manual = {
    priceChannel,
    manualIibbPercent: config?.manualIibbPercent == null ? null : Number(config.manualIibbPercent),
    manualPerceptionsPercent: config?.manualPerceptionsPercent == null ? null : Number(config.manualPerceptionsPercent),
    learnedIibbPercent: learnedIibb(config?.learnedIibbPercent),
    learnedIibbAt: config?.learnedIibbAt ? new Date(config.learnedIibbAt).toISOString() : null,
    paymentOptions: parsePaymentOptions(config?.paymentOptions),
  };
  if (!config || !providerHasIvaRate(provider, priceChannel)) return { ...EMPTY_PURCHASE, ...manual };
  const legacy = asAdj(config.ivaAdjustment);
  return {
    ...manual,
    acceptsOffline: config.acceptsOffline,
    acceptsScheme: config.acceptsScheme,
    offlineIvaAdjustment: asAdj(config.offlineIvaAdjustment) ?? legacy,
    schemeIvaAdjustment: asAdj(config.schemeIvaAdjustment) ?? legacy,
    schemeDiscountPercent:
      config.schemeDiscountPercent == null ? null : Number(config.schemeDiscountPercent),
  };
}

/**
 * El interruptor global de visibilidad sirve para apagar integraciones de la
 * plataforma. Un proveedor por lista (`LIST_*`) o uno que el comercio conectó
 * cargando su propio Excel existen porque ese comercio los trajo: ocultarlos
 * desde el admin le borraba del buscador su propia lista sin decirle nada.
 */
/** Proveedor oculto → organizaciones habilitadas a verlo igual. */
export type HiddenProviders = Map<string, Set<string>>;

/**
 * Oculto por la plataforma es oculto para todos los comercios (también los por
 * lista o con lista propia), salvo las organizaciones habilitadas.
 */
export function hiddenForViewer(hidden: HiddenProviders, provider: string, tenantId: string): boolean {
  const allowed = hidden.get(provider);
  if (!allowed) return false;
  return !allowed.has(tenantId);
}
