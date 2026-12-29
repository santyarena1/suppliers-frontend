import { learnedIibb } from "../../pricing/learned-iibb";
import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { resolveCatalogDisplay, type CatalogEnrichmentContext } from "../../catalog/catalog-enrichment";
import { CatalogEnrichmentService } from "../../catalog/catalog-enrichment.service";
import { NO_RULES, fichaRaw, listDiscountPercent, type OfferRules } from "../../providers/catalog-view";
import { galleryFromRaw } from "./gallery";
import { displayedStock } from "../../providers/catalog-stock";
import { ProvidersService } from "../../providers/providers.service";
import { pricesAreStale } from "../../providers/sync-backoff";
import { PrismaService } from "../../prisma/prisma.service";
import { TenantVisibilityService } from "../../tenants/tenant-visibility.service";
import type { CatalogRow, CatalogSnapshot, ProviderInfo } from "./catalog-row";
import { foldLabel, groupKeyFor, offerIdFor, productIdFor, providerAliasId } from "./ids";
import { costTaxLines, NO_PERCEPTIONS, type PerceptionPolicy } from "./pricing";
import { resolveSaleMargin } from "@nodo/shared";
import { SaleMarginRulesService, baseFor, conditionKey, type TenantSaleRules } from "../../pricing/sale-margin-rules.service";

/** La foto se reusa este tiempo: alcanza para paginar sin rearmar en cada página. */
const SNAPSHOT_TTL_MS = 60_000;
/**
 * Armar la foto tarda (10-30 s con ~11.000 ofertas). Buscar no la espera: hasta
 * esta edad se contesta con la anterior y la nueva se arma por atrás. El carrito
 * y el feed de cambios siguen pidiendo la foto al día.
 */
const SNAPSHOT_STALE_MAX_MS = 15 * 60_000;
/** Un comercio que usó la API en este lapso tiene la foto armada de antemano… */
const WARM_WINDOW_MS = 3 * 60 * 60_000;
/** …y se rearma cada tanto, no en cada pasada del cron (cada armado pesa en la base). */
const WARM_EVERY_MS = 5 * 60_000;
const MAX_SNAPSHOTS = 30;
const BATCH = 5_000;

const OFFER_SELECT = {
  id: true,
  provider: true,
  externalId: true,
  price: true,
  finalPrice: true,
  currency: true,
  ivaPercent: true,
  stock: true,
  stockStatus: true,
  source: true,
  syncedAt: true,
  updatedAt: true,
  product: {
    select: {
      provider: true,
      externalId: true,
      sku: true,
      partNumber: true,
      ean: true,
      name: true,
      brand: true,
      category: true,
      subcategory: true,
      description: true,
      longDescription: true,
      imageUrl: true,
      productUrl: true,
      warranty: true,
      weight: true,
      weightUnit: true,
      height: true,
      width: true,
      length: true,
      dimensionsUnit: true,
      volume: true,
      tags: true,
      raw: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.TenantProductOfferSelect;

type OfferWithProduct = Prisma.TenantProductOfferGetPayload<{ select: typeof OFFER_SELECT }>;

interface CachedSnapshot {
  at: number;
  snapshot: CatalogSnapshot;
  /** Hubo cambios después de armarla: sirve para buscar, no para cotizar. */
  stale: boolean;
}

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * El catálogo del comercio tal como lo puede exponer la API: solo distribuidores
 * vinculados y visibles (nunca uno oculto por la plataforma), solo ofertas activas
 * con precio, y con las mismas reglas que la búsqueda de NODO (umbral de stock,
 * «ocultar sin precio», descuento de lista base). Se arma una vez por minuto por
 * comercio y se reusa entre keys y páginas.
 */
@Injectable()
export class CatalogSnapshotService {
  private readonly logger = new Logger(CatalogSnapshotService.name);
  private readonly cache = new Map<string, CachedSnapshot>();
  private readonly building = new Map<string, Promise<CatalogSnapshot>>();
  private readonly lastUsed = new Map<string, number>();
  private readonly invalidatedAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: ProvidersService,
    private readonly visibility: TenantVisibilityService,
    private readonly enrichment: CatalogEnrichmentService,
    private readonly saleRules: SaleMarginRulesService
  ) {}

  /**
   * La foto del comercio. Con `allowStale` (búsquedas y fichas) una foto vencida
   * o invalidada de menos de 15 min se devuelve enseguida y se rearma por atrás;
   * sin eso (carrito, cambios, webhooks) se espera la foto al día.
   */
  async get(tenantId: string, opts: { allowStale?: boolean } = {}): Promise<CatalogSnapshot> {
    const now = Date.now();
    this.lastUsed.set(tenantId, now);
    const hit = this.cache.get(tenantId);
    const age = hit ? now - hit.at : Infinity;
    if (hit && !hit.stale && age < SNAPSHOT_TTL_MS) return hit.snapshot;
    if (hit && opts.allowStale && age < SNAPSHOT_STALE_MAX_MS) {
      this.refreshInBackground(tenantId);
      return hit.snapshot;
    }
    return this.refresh(tenantId);
  }

  /** Hubo cambios: la foto queda marcada para rearmar, pero sirve de respaldo para buscar. */
  invalidate(tenantId: string) {
    this.invalidatedAt.set(tenantId, Date.now());
    const hit = this.cache.get(tenantId);
    if (hit) this.cache.set(tenantId, { ...hit, stale: true });
  }

  /**
   * Para el cron: arma la foto por atrás si el comercio usó la API hace poco y la
   * que hay tiene más de 5 min (o no hay). Así la primera búsqueda del rato no
   * paga el armado. Devuelve si arrancó un armado.
   */
  warm(tenantId: string, now = Date.now()): boolean {
    const used = this.lastUsed.get(tenantId);
    if (used == null || now - used > WARM_WINDOW_MS) return false;
    if (this.building.has(tenantId)) return false;
    const hit = this.cache.get(tenantId);
    if (hit && now - hit.at < WARM_EVERY_MS) return false;
    this.refreshInBackground(tenantId);
    return true;
  }

  private refresh(tenantId: string): Promise<CatalogSnapshot> {
    let pending = this.building.get(tenantId);
    if (!pending) {
      pending = this.build(tenantId).finally(() => this.building.delete(tenantId));
      this.building.set(tenantId, pending);
    }
    return pending;
  }

  private refreshInBackground(tenantId: string) {
    // Si falla se sigue usando la foto anterior; el próximo pedido lo vuelve a intentar.
    this.refresh(tenantId).catch((err: unknown) =>
      this.logger.warn(`Catálogo ${tenantId}: no se pudo rearmar por atrás: ${err instanceof Error ? err.message : String(err)}`)
    );
  }

  /** Distribuidores que la API puede exponer para este comercio, con su estado. */
  async providerInfo(tenantId: string): Promise<Map<string, ProviderInfo>> {
    return (await this.get(tenantId)).providers;
  }

  private async build(tenantId: string): Promise<CatalogSnapshot> {
    const started = Date.now();
    // Las tiendas de otros comercios (Vender en NODO) no se reexportan: no son catálogo propio.
    const visibles = (await this.visibility.listFor(tenantId)).filter((v) => v.linked && !v.platformHidden && !v.storefront);
    const keys = visibles.map((v) => v.provider as string);
    const [rules, strict, configs, enrichment, aiImages, saleRules] = await Promise.all([
      this.providers.rulesByProvider(tenantId),
      this.providers.providersHidingUnsynced(tenantId, keys),
      this.prisma.providerSyncConfig.findMany({
        where: { tenantId, provider: { in: keys } },
        select: {
          provider: true,
          enabled: true,
          syncIntervalMinutes: true,
          lastSyncedAt: true,
          lastSyncError: true,
          consecutiveFailures: true,
          pausedAt: true,
          pauseReason: true,
          manualIibbPercent: true,
          manualPerceptionsPercent: true,
          learnedIibbPercent: true,
          createdAt: true,
        },
      }),
      this.enrichment.getContext(),
      this.aiImageKeys(keys),
      this.saleRules.get(tenantId),
    ]);
    const configBy = new Map(configs.map((c) => [c.provider, c]));
    const providers = this.providerInfos(tenantId, visibles, configBy);

    const rows: CatalogRow[] = [];
    let cursor: string | undefined;
    for (;;) {
      const batch: OfferWithProduct[] = await this.prisma.tenantProductOffer.findMany({
        where: {
          tenantId,
          provider: { in: keys },
          active: true,
          // Un precio 0 es "sin precio": no se puede comprar ni publicar.
          OR: [{ price: { gt: 0 } }, { finalPrice: { gt: 0 } }],
        },
        select: OFFER_SELECT,
        orderBy: { id: "asc" },
        take: BATCH,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      for (const offer of batch) {
        const config = configBy.get(offer.provider);
        const policy: PerceptionPolicy = config
          ? {
              manualIibbPercent: num(config.manualIibbPercent),
              manualPerceptionsPercent: num(config.manualPerceptionsPercent),
              learnedIibbPercent: learnedIibb(config.learnedIibbPercent),
            }
          : NO_PERCEPTIONS;
        const row = toRow(offer, rules.get(offer.provider) ?? NO_RULES, strict.has(offer.provider), policy, enrichment, aiImages, saleRules);
        if (row) rows.push(row);
      }
      if (batch.length < BATCH) break;
      cursor = batch[batch.length - 1].id;
    }

    const snapshot: CatalogSnapshot = { tenantId, builtAt: new Date(), rows, providers };
    if (!this.cache.has(tenantId) && this.cache.size >= MAX_SNAPSHOTS) {
      const oldest = [...this.cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (oldest) this.cache.delete(oldest[0]);
    }
    // Un cambio que llegó mientras se armaba puede no estar en esta foto: queda para rearmar.
    const stale = (this.invalidatedAt.get(tenantId) ?? 0) >= started;
    this.cache.set(tenantId, { at: Date.now(), snapshot, stale });
    this.logger.debug(`Catálogo ${tenantId}: ${rows.length} ofertas en ${Date.now() - started} ms`);
    return snapshot;
  }

  private providerInfos(
    tenantId: string,
    visibles: { provider: string; name: string }[],
    configBy: Map<string, { createdAt: Date; enabled: boolean; syncIntervalMinutes: number; lastSyncedAt: Date | null; lastSyncError: string | null; consecutiveFailures: number; pausedAt: Date | null; pauseReason: string | null }>
  ): Map<string, ProviderInfo> {
    // "Proveedor N" sigue el orden de alta: no cambia aunque se sume otro distribuidor.
    const ordered = [...visibles].sort((a, b) => {
      const ca = configBy.get(a.provider)?.createdAt.getTime() ?? Number.MAX_SAFE_INTEGER;
      const cb = configBy.get(b.provider)?.createdAt.getTime() ?? Number.MAX_SAFE_INTEGER;
      return ca - cb || a.provider.localeCompare(b.provider);
    });
    const out = new Map<string, ProviderInfo>();
    ordered.forEach((v, i) => {
      const c = configBy.get(v.provider);
      out.set(v.provider, {
        key: v.provider,
        name: v.name,
        aliasId: providerAliasId(tenantId, v.provider),
        aliasName: `Proveedor ${i + 1}`,
        lastSyncedAt: c?.lastSyncedAt ?? null,
        stale: c ? pricesAreStale({ ...c, provider: v.provider }) : false,
        status: c?.pausedAt ? "paused" : c && c.consecutiveFailures > 0 && c.lastSyncError ? "error" : "ok",
        pauseReason: c?.pauseReason ?? null,
      });
    });
    return out;
  }

  /** Productos cuya foto eligió la búsqueda de imágenes (no la mandó el distribuidor). */
  private async aiImageKeys(providers: string[]): Promise<Set<string>> {
    if (providers.length === 0) return new Set();
    const rows = await this.prisma.imageSyncFill.findMany({
      where: { provider: { in: providers }, status: "filled", source: { in: ["serper", "serper_pick"] } },
      select: { provider: true, externalId: true },
    });
    return new Set(rows.map((r) => `${r.provider}:${r.externalId}`));
  }
}

/** De la fila de la base a la oferta resuelta. `null` si no tiene un costo publicable. */
export function toRow(
  offer: OfferWithProduct,
  rules: OfferRules,
  strictStock: boolean,
  policy: PerceptionPolicy,
  enrichment: CatalogEnrichmentContext | undefined,
  aiImages: Set<string>,
  saleRules?: TenantSaleRules
): CatalogRow | null {
  const p = offer.product;
  const shown = resolveCatalogDisplay(p, enrichment);
  const discount = offer.source === "BASE_LIST"
    ? listDiscountPercent(rules, shown.displayBrand ?? p.brand, shown.displayCategory ?? p.category)
    : 0;
  const applyDiscount = (v: unknown) => {
    const n = num(v);
    return n == null ? null : discount ? n * (1 - discount / 100) : n;
  };
  const costNet = applyDiscount(offer.price);
  if (costNet == null || !(costNet > 0)) return null;
  const costListed = applyDiscount(offer.finalPrice);
  const ivaPercent = num(offer.ivaPercent);
  const display = resolveCatalogDisplay(p, enrichment);
  const brand = display.displayBrand ?? p.brand;
  const groupKey = groupKeyFor({ provider: offer.provider, externalId: offer.externalId, ean: p.ean, partNumber: p.partNumber, brand });
  const tags = (p.tags ?? "")
    .split(/[,;|]/)
    .map((t) => t.trim())
    .filter(Boolean);
  return {
    offerId: offerIdFor(offer.provider, offer.externalId),
    provider: offer.provider,
    externalId: offer.externalId,
    groupKey,
    productId: productIdFor(groupKey),
    sku: p.sku,
    partNumber: p.partNumber,
    ean: p.ean,
    name: p.name,
    brand,
    category: display.displayCategory ?? p.category,
    subcategory: display.displaySubcategory ?? p.subcategory,
    description: p.description,
    longDescription: p.longDescription,
    imageUrl: p.imageUrl?.trim() || null,
    gallery: galleryFromRaw(p.raw),
    imageAiSelected: aiImages.has(`${offer.provider}:${offer.externalId}`),
    productUrl: p.productUrl,
    warranty: p.warranty,
    weight: num(p.weight),
    weightUnit: p.weightUnit,
    height: num(p.height),
    width: num(p.width),
    length: num(p.length),
    dimensionsUnit: p.dimensionsUnit,
    volume: num(p.volume),
    tags,
    currency: (offer.currency || "USD").toUpperCase(),
    costNet,
    // La ficha es universal: los importes de la cuenta que la sincronizó no cuentan (igual que en la web).
    costTaxes: costTaxLines({ price: costNet, finalPrice: costListed, ivaPercent, raw: fichaRaw(offer.provider, p.raw) }, policy),
    ivaPercent,
    // Margen de venta con la categoría cruda del distribuidor (como la nombra él).
    saleMarginPercent: saleRules
      ? resolveSaleMargin(saleRules.rules, {
          provider: offer.provider,
          externalId: offer.externalId,
          category: p.category,
          subcategory: p.subcategory,
          condition: saleRules.conditions?.get(conditionKey(offer.provider, offer.externalId)) ?? null,
        }).percent
      : 0,
    saleMarginBase: saleRules ? baseFor(saleRules, offer.provider) : "FINAL",
    stock: displayedStock(offer.stock, rules.minStockThreshold),
    stockStatus: offer.stockStatus,
    minStockThreshold: rules.minStockThreshold,
    strictStock,
    source: offer.source,
    syncedAt: offer.syncedAt,
    updatedAt: offer.updatedAt > p.updatedAt ? offer.updatedAt : p.updatedAt,
    searchText: foldLabel([p.name, brand, p.sku, p.partNumber, p.ean, offer.externalId].filter(Boolean).join(" ")),
  };
}
