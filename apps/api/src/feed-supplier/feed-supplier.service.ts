import { Injectable, Logger, NotFoundException, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Prisma } from "@prisma/client";
import type { Provider } from "@nodo/shared";
import { CatalogEnrichmentService } from "../catalog/catalog-enrichment.service";
import { PrismaService } from "../prisma/prisma.service";
import { ProvidersService } from "../providers/providers.service";
import type { NormalizedProduct } from "../providers/types";
import { commercialId, type TenantContext } from "../tenants/tenant-context.service";
import { TenantVisibilityService } from "../tenants/tenant-visibility.service";
import { mapDeertechCatalog } from "./deertech.mapper";
import { FEED_SUPPLIERS, feedSupplierFor, type FeedSupplierConfig } from "./feed-suppliers";

const CHUNK = 200;
const FETCH_TIMEOUT_MS = 30_000;
const MAX_BYTES = 10 * 1024 * 1024;
/** Si el catálogo viene con menos de esto, se asume una falla de ellos y no se da de baja nada. */
const MIN_PRODUCTS = 20;

/** Distribuidores con catálogo JSON abierto (ver `feed-suppliers.ts`). */
@Injectable()
export class FeedSupplierService implements OnApplicationBootstrap {
  private readonly logger = new Logger(FeedSupplierService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: ProvidersService,
    private readonly enrichment: CatalogEnrichmentService,
    private readonly visibility: TenantVisibilityService
  ) {}

  onApplicationBootstrap() {
    // Al arrancar: alta del proveedor (oculto) y primera copia, sin frenar el arranque.
    if (process.env.NODE_ENV === "test") return;
    void this.refreshAll();
  }

  @Cron("*/30 * * * *")
  async refreshAll() {
    if (this.running) return;
    this.running = true;
    try {
      for (const feed of FEED_SUPPLIERS) {
        try {
          const tenantId = await this.ensureSupplier(feed);
          await this.sync(feed, tenantId);
        } catch (err) {
          this.logger.warn(`${feed.name}: no se pudo actualizar el catálogo: ${msg(err)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** Vendedores a los que el comercio le manda el pedido por WhatsApp. */
  async sellers(tenant: TenantContext, provider: string) {
    const feed = feedSupplierFor(provider);
    if (!feed) return { sellers: [] };
    const hidden = await this.visibility.platformHiddenFor(commercialId(tenant), tenant.userId);
    if (hidden.has(provider)) throw new NotFoundException("Proveedor no encontrado");
    return { sellers: feed.sellers, siteUrl: feed.siteUrl };
  }

  /**
   * Organización del distribuidor, sin dueño. Se crea oculta para todos: la ven las
   * organizaciones que se habiliten en Administración o que canjeen un código.
   */
  private async ensureSupplier(feed: FeedSupplierConfig): Promise<string> {
    // Primero la visibilidad: el catálogo nunca existe sin estar oculto.
    await this.prisma.providerDisplayConfig.upsert({
      where: { provider: feed.providerKey },
      create: { provider: feed.providerKey, visible: false },
      update: {},
    });
    let tenant = await this.prisma.tenant.findUnique({ where: { providerKey: feed.providerKey }, select: { id: true } });
    if (!tenant) {
      try {
        tenant = await this.prisma.tenant.create({
          data: {
            name: feed.name,
            type: "DISTRIBUTOR",
            providerKey: feed.providerKey,
            managedByPlatform: true,
            notes: `Catálogo leído de ${feed.siteUrl}; pedidos por WhatsApp a sus vendedores`,
          },
          select: { id: true },
        });
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
        tenant = await this.prisma.tenant.findUnique({ where: { providerKey: feed.providerKey }, select: { id: true } });
        if (!tenant) throw new Error(`Ya hay otra organización llamada ${feed.name}`);
      }
    }
    await this.ensureInitialCode(feed, tenant.id);
    return tenant.id;
  }

  /** El primer código se carga por variable de entorno; los siguientes, desde Administración. */
  private async ensureInitialCode(feed: FeedSupplierConfig, tenantId: string) {
    const raw = process.env[feed.initialCodeEnv]?.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!raw || raw.length !== 12) return;
    const code = [raw.slice(0, 4), raw.slice(4, 8), raw.slice(8, 12)].join("-");
    const existing = await this.prisma.tenantAccessCode.findUnique({ where: { code }, select: { id: true } });
    if (existing) return;
    await this.prisma.tenantAccessCode
      .create({ data: { tenantId, code, label: "Código inicial", maxUses: 1 } })
      .catch((err) => this.logger.warn(`${feed.name}: código inicial: ${msg(err)}`));
  }

  private async sync(feed: FeedSupplierConfig, supplierTenantId: string) {
    const provider = feed.providerKey as Provider;
    const startedAt = new Date();
    const items = mapDeertechCatalog(await fetchCatalog(feed.catalogUrl), feed.assetBase);
    if (items.length < MIN_PRODUCTS) {
      throw new Error(`el catálogo vino con ${items.length} productos; no se toca la lista`);
    }

    await this.providers.applyListOffers({ tenantId: supplierTenantId, provider, items, source: "BASE_LIST" });
    for (let i = 0; i < items.length; i += CHUNK) {
      await this.prisma.$transaction(
        items.slice(i, i + CHUNK).map((item: NormalizedProduct) => {
          const offer = {
            price: item.price,
            finalPrice: item.finalPrice,
            currency: item.currency,
            ivaPercent: item.ivaPercent ?? null,
            stock: item.stock ?? null,
            stockStatus: item.stockStatus,
          };
          return this.prisma.supplierBaseOffer.upsert({
            where: { provider_externalId: { provider, externalId: item.externalId } },
            create: { provider, externalId: item.externalId, ...offer },
            update: { ...offer, syncedAt: new Date() },
          });
        })
      );
    }
    // Lo que dejaron de publicar (o quedó sin precio) sale de la lista y de los comercios.
    const gone = await this.prisma.supplierBaseOffer.findMany({
      where: { provider, syncedAt: { lt: startedAt } },
      select: { externalId: true },
    });
    if (gone.length) {
      const ids = gone.map((g) => g.externalId);
      await this.prisma.supplierBaseOffer.deleteMany({ where: { provider, externalId: { in: ids } } });
      await this.prisma.tenantProductOffer.updateMany({
        where: { provider, source: "BASE_LIST", externalId: { in: ids }, active: true },
        data: { active: false },
      });
    }
    await this.enrichment
      .autoAssignKnownBrands(provider)
      .catch((err) => this.logger.warn(`Marcas de ${provider}: ${msg(err)}`));

    const links = await this.prisma.tenantLink.findMany({
      where: { supplierTenantId, status: { in: ["ACTIVE", "LIST_CONNECTED"] }, clientTenant: { active: true } },
      select: { clientTenantId: true },
    });
    for (const l of links) {
      await this.providers
        .materializeBaseOffers(l.clientTenantId, provider)
        .catch((err) => this.logger.warn(`Materializar ${provider} en ${l.clientTenantId}: ${msg(err)}`));
    }
    this.logger.log(`${feed.name}: ${items.length} productos copiados, ${gone.length} dados de baja`);
  }
}

/**
 * Deertech arma el catálogo en Cloudflare y desde Railway (EE. UU.) suele contestar
 * 502. Si falla directo, se pide por /api/feed-fetch del front, que corre en San Pablo.
 */
async function fetchCatalog(url: string): Promise<unknown> {
  try {
    return await fetchJson(url);
  } catch (direct) {
    const via = feedFetchVia();
    const token = (process.env.FEED_FETCH_TOKEN || process.env.RETAIL_HG_FETCH_TOKEN || process.env.RETAIL_FETCH_TOKEN || "").trim();
    if (!via || !token) throw direct;
    try {
      return await fetchJson(`${via}?url=${encodeURIComponent(url)}`, { "x-nodo-fetch-token": token });
    } catch (viaErr) {
      throw new Error(`directo: ${msg(direct)}; por San Pablo: ${msg(viaErr)}`);
    }
  }
}

function feedFetchVia(): string {
  const explicit = (process.env.FEED_FETCH_VIA_URL || "").trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const hg = (process.env.RETAIL_HG_FETCH_VIA_URL || "").trim();
  if (hg) return hg.replace(/\/api\/retail-fetch\/?$/i, "/api/feed-fetch").replace(/\/$/, "");
  return process.env.RAILWAY_ENVIRONMENT ? "https://nodohub.app/api/feed-fetch" : "";
}

async function fetchJson(url: string, extra: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Accept: "application/json", ...extra } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("respuesta demasiado grande");
  return JSON.parse(text);
}

function msg(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}
