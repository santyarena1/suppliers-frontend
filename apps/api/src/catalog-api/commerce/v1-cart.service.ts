import { Injectable } from "@nestjs/common";
import { Prisma, type ApiCartRef } from "@prisma/client";
import { isProviderKey, providerLabel, type Provider } from "@nodo/shared";
import { CartService } from "../../cart/cart.service";
import { PrismaService } from "../../prisma/prisma.service";
import type { ApiPrincipal } from "../auth/api-principal";
import { ApiError, Errors } from "../core/api-error";
import type { CatalogRow } from "../core/catalog-row";
import { CatalogSnapshotService } from "../core/catalog-snapshot.service";
import { FxService } from "../core/fx.service";
import { ActingContextService } from "./acting-context.service";
import {
  addUnits,
  allocateRefs,
  findMainLine,
  lineIdOf,
  lineQty,
  mainLines,
  setUnits,
  type CartJson,
  type NewCartLine,
} from "./cart-lines";
import { WriteLimits } from "./write-limits";

export interface AddItemInput {
  oferta?: string;
  distribuidor?: string;
  codigo?: string;
  cantidad: number;
  referencia?: string;
  solicitado_por?: string;
  precio_visto?: number;
}

/** Una referencia sin su línea en el carrito se borra recién pasado este tiempo. */
const STALE_REF_MS = 10 * 60_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10_000) / 10_000;
const dec = (v: Prisma.Decimal | null) => (v == null ? null : Number(v));

/**
 * `GET/POST/PATCH/DELETE /v1/carrito`: el carrito compartido del local, el mismo
 * que se ve en NODO. Las líneas viven en OrgCart (CartService); lo que agrega
 * la API lleva además sus referencias (ApiCartRef) para que viajen al pedido.
 */
@Injectable()
export class V1CartService {
  readonly limits = new WriteLimits();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly acting: ActingContextService,
    private readonly snapshots: CatalogSnapshotService,
    private readonly fx: FxService
  ) {}

  // ---------- Lectura ----------

  async get(principal: ApiPrincipal) {
    await this.acting.forPrincipal(principal, "cart:write");
    return this.view(principal);
  }

  private async view(principal: ApiPrincipal) {
    const { items, updatedAt } = await this.cart.orgCartItems(principal.tenantId);
    const lines = mainLines(items);
    const refs = await this.refsFor(principal.tenantId, lines);
    const rows = await this.rowsByKey(principal);
    const usd = await this.usdRate();

    const byProvider = new Map<string, ReturnType<V1CartService["lineView"]>[]>();
    for (const item of lines) {
      const provider = String(item.provider ?? "");
      const view = this.lineView(item, refs.get(`${provider}:${String(item.externalId ?? "")}`) ?? [], rows, usd);
      byProvider.set(provider, [...(byProvider.get(provider) ?? []), view]);
    }
    const distribuidores = [...byProvider.entries()].map(([provider, lineas]) => ({
      distribuidor: { clave: provider, nombre: isProviderKey(provider) ? providerLabel(provider as Provider) ?? provider : provider },
      lineas,
      unidades: lineas.reduce((s, l) => s + l.cantidad, 0),
      subtotal_al_agregar: r2(lineas.reduce((s, l) => s + (l.costo_al_agregar ?? 0) * l.cantidad, 0)),
      subtotal_hoy: lineas.every((l) => l.costo_hoy != null) ? r2(lineas.reduce((s, l) => s + (l.costo_hoy ?? 0) * l.cantidad, 0)) : null,
      moneda: "USD" as const,
    }));
    return { data: { distribuidores, actualizado: updatedAt?.toISOString() ?? null } };
  }

  private lineView(item: CartJson, refs: ApiCartRef[], rows: Map<string, CatalogRow>, usd: number | null) {
    const provider = String(item.provider ?? "");
    const code = String(item.externalId ?? "");
    const qty = lineQty(item);
    const row = rows.get(`${provider}:${code}`) ?? null;
    const today = row ? this.costUsd(row, usd) : null;
    const added = Number(item.price);
    const { refs: allocated, sinReferencia } = allocateRefs(qty, refs);
    return {
      id: lineIdOf(item),
      oferta: lineIdOf(item),
      distribuidor: provider,
      codigo: code,
      nombre: String(item.name ?? ""),
      marca: typeof item.brand === "string" ? item.brand : row?.brand ?? null,
      sku: row?.sku ?? (typeof item.sku === "string" ? item.sku : null),
      part_number: row?.partNumber ?? null,
      ean: row?.ean ?? null,
      cantidad: qty,
      moneda: "USD" as const,
      /** Costo neto unitario guardado en el carrito (sin IVA). */
      costo_al_agregar: Number.isFinite(added) && added > 0 ? r4(added) : null,
      /** Costo neto unitario de hoy en el catálogo de NODO. `null` si el distribuidor ya no lo publica. */
      costo_hoy: today == null ? null : r4(today),
      iva_porcentaje: row?.ivaPercent ?? (item.ivaPercent != null ? Number(item.ivaPercent) : null),
      stock_hoy: row?.stock ?? null,
      disponible: row != null,
      referencias: allocated.map((ref) => ({
        id: ref.id,
        referencia: ref.referencia,
        solicitado_por: ref.solicitadoPor,
        cantidad: ref.effective,
        cantidad_pedida: ref.qty,
        precio_visto: dec(ref.precioVisto),
        costo_al_agregar: dec(ref.costAtAdd),
        agregado: ref.createdAt.toISOString(),
      })),
      sin_referencia: sinReferencia,
    };
  }

  // ---------- Escritura ----------

  async add(principal: ApiPrincipal, input: AddItemInput, idempotencyKey: string | null) {
    const ctx = await this.acting.forPrincipal(principal, "cart:write");
    if (idempotencyKey) {
      const prev = await this.prisma.apiCartRef.findUnique({
        where: { tenantId_idempotencyKey: { tenantId: principal.tenantId, idempotencyKey } },
      });
      if (prev) return { ...(await this.view(principal)), meta: { repetido: true, referencia_id: prev.id, linea: offerIdOf(prev) } };
    }
    this.limits.cartWrite(principal.clientId);

    const row = await this.resolveOffer(principal, input);
    const usd = await this.usdRate();
    const line = this.newLine(row, usd);
    const already = findMainLine((await this.cart.orgCartItems(principal.tenantId)).items, row.provider, row.externalId);

    let refId: string;
    try {
      // La referencia se guarda antes de sumar al carrito: si el carrito falla, se borra.
      const ref = await this.prisma.apiCartRef.create({
        data: {
          tenantId: principal.tenantId,
          apiClientId: principal.clientId,
          provider: row.provider,
          externalId: row.externalId,
          qty: input.cantidad,
          referencia: input.referencia?.trim() || null,
          solicitadoPor: input.solicitado_por?.trim() || null,
          precioVisto: input.precio_visto ?? null,
          costAtAdd: line.price ? Number(line.price) : null,
          idempotencyKey,
        },
      });
      refId = ref.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return { ...(await this.view(principal)), meta: { repetido: true } };
      }
      throw err;
    }
    try {
      await this.cart.mutateOrgCart(principal.tenantId, ctx.userId, (items) => ({ items: addUnits(items, line, input.cantidad), result: null }));
    } catch (err) {
      await this.prisma.apiCartRef.delete({ where: { id: refId } }).catch(() => undefined);
      throw err;
    }
    return {
      ...(await this.view(principal)),
      meta: { repetido: false, referencia_id: refId, linea: lineIdOf(row), ya_estaba_en_carrito: already != null },
    };
  }

  /** `id` = línea (`off_…`: cantidad total) o referencia (uuid: solo sus unidades). */
  async update(principal: ApiPrincipal, id: string, cantidad: number) {
    const ctx = await this.acting.forPrincipal(principal, "cart:write");
    this.limits.cartWrite(principal.clientId);
    const ref = await this.ownRef(principal, id);
    if (ref) return this.changeRef(principal, ctx.userId, ref, cantidad);
    const line = await this.lineById(principal, id);
    if (cantidad < 1) throw Errors.invalidParameter("`cantidad` tiene que ser 1 o más. Para sacar la línea usá DELETE.");
    await this.setLineUnits(principal, ctx.userId, line, cantidad);
    return this.view(principal);
  }

  async remove(principal: ApiPrincipal, id: string) {
    const ctx = await this.acting.forPrincipal(principal, "cart:write");
    this.limits.cartWrite(principal.clientId);
    const ref = await this.ownRef(principal, id);
    if (ref) return this.changeRef(principal, ctx.userId, ref, 0);
    const line = await this.lineById(principal, id);
    await this.setLineUnits(principal, ctx.userId, line, 0);
    await this.prisma.apiCartRef.deleteMany({ where: { tenantId: principal.tenantId, provider: line.provider, externalId: line.externalId } });
    return this.view(principal);
  }

  /** Cambia las unidades de una referencia y, en la misma medida, las de su línea. */
  private async changeRef(principal: ApiPrincipal, userId: string, ref: ApiCartRef, cantidad: number) {
    if (cantidad < 0) throw Errors.invalidParameter("`cantidad` no puede ser negativa.");
    const delta = cantidad - ref.qty;
    if (delta !== 0) {
      await this.cart.mutateOrgCart(principal.tenantId, userId, (items) => {
        const current = findMainLine(items, ref.provider, ref.externalId);
        if (!current) return null;
        const next = setUnits(items, ref.provider, ref.externalId, Math.max(0, lineQty(current) + delta));
        return next ? { items: next, result: null } : null;
      });
    }
    if (cantidad === 0) await this.prisma.apiCartRef.delete({ where: { id: ref.id } });
    else await this.prisma.apiCartRef.update({ where: { id: ref.id }, data: { qty: cantidad } });
    return this.view(principal);
  }

  private async setLineUnits(principal: ApiPrincipal, userId: string, line: { provider: string; externalId: string }, qty: number) {
    const { result } = await this.cart.mutateOrgCart(principal.tenantId, userId, (items) => {
      const next = setUnits(items, line.provider, line.externalId, qty);
      return next ? { items: next, result: true } : null;
    });
    if (!result) throw Errors.notFound("La línea del carrito");
  }

  // ---------- Para cotizar y confirmar ----------

  /** Referencias de las líneas de un distribuidor con las unidades que entran al pedido. */
  async refsForOrder(tenantId: string, provider: string, lines: { code: string; qty: number }[]) {
    const refs = await this.prisma.apiCartRef.findMany({ where: { tenantId, provider, externalId: { in: lines.map((l) => l.code) } } });
    const out: { id: string; codigo: string; cantidad: number; referencia: string | null; solicitado_por: string | null; consumida: number }[] = [];
    for (const line of lines) {
      const { refs: allocated } = allocateRefs(line.qty, refs.filter((r) => r.externalId === line.code));
      for (const ref of allocated) {
        if (ref.effective <= 0) continue;
        out.push({ id: ref.id, codigo: line.code, cantidad: ref.effective, referencia: ref.referencia, solicitado_por: ref.solicitadoPor, consumida: ref.effective });
      }
    }
    return out;
  }

  /** Al salir el pedido, las referencias que viajaron dejan de estar en el carrito. */
  async consumeRefs(consumed: { id: string; consumida: number }[]) {
    for (const c of consumed) {
      const ref = await this.prisma.apiCartRef.findUnique({ where: { id: c.id } });
      if (!ref) continue;
      if (ref.qty <= c.consumida) await this.prisma.apiCartRef.delete({ where: { id: ref.id } });
      else await this.prisma.apiCartRef.update({ where: { id: ref.id }, data: { qty: ref.qty - c.consumida } });
    }
  }

  // ---------- internos ----------

  private async ownRef(principal: ApiPrincipal, id: string): Promise<ApiCartRef | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const ref = await this.prisma.apiCartRef.findUnique({ where: { id } });
    if (!ref || ref.tenantId !== principal.tenantId) throw Errors.notFound("La referencia del carrito");
    return ref;
  }

  private async lineById(principal: ApiPrincipal, id: string) {
    if (!/^off_[0-9A-Za-z]{10,40}$/.test(id)) throw Errors.notFound("La línea del carrito");
    const { items } = await this.cart.orgCartItems(principal.tenantId);
    const line = mainLines(items).find((item) => lineIdOf(item) === id);
    if (!line) throw Errors.notFound("La línea del carrito");
    return { provider: String(line.provider), externalId: String(line.externalId) };
  }

  /** Referencias de las líneas que siguen en el carrito; las de productos que ya no están se borran. */
  private async refsFor(tenantId: string, lines: CartJson[]) {
    const all = await this.prisma.apiCartRef.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } });
    const present = new Set(lines.map((l) => `${String(l.provider)}:${String(l.externalId)}`));
    // Solo las de hace rato: una recién creada puede estar esperando que su línea entre al carrito (add).
    const oldEnough = Date.now() - STALE_REF_MS;
    const stale = all
      .filter((r) => !present.has(`${r.provider}:${r.externalId}`) && r.updatedAt.getTime() < oldEnough)
      .map((r) => r.id);
    if (stale.length) await this.prisma.apiCartRef.deleteMany({ where: { id: { in: stale } } });
    const out = new Map<string, ApiCartRef[]>();
    for (const r of all) {
      const key = `${r.provider}:${r.externalId}`;
      if (!present.has(key)) continue;
      out.set(key, [...(out.get(key) ?? []), r]);
    }
    return out;
  }

  private async rowsByKey(principal: ApiPrincipal): Promise<Map<string, CatalogRow>> {
    const snapshot = await this.snapshots.get(principal.catalogTenantId);
    return new Map(snapshot.rows.map((row) => [`${row.provider}:${row.externalId}`, row]));
  }

  private async resolveOffer(principal: ApiPrincipal, input: AddItemInput): Promise<CatalogRow> {
    const snapshot = await this.snapshots.get(principal.catalogTenantId);
    let row: CatalogRow | undefined;
    if (input.oferta) row = snapshot.rows.find((r) => r.offerId === input.oferta);
    else if (input.distribuidor && input.codigo) {
      row = snapshot.rows.find((r) => r.provider === input.distribuidor && r.externalId === input.codigo);
    } else {
      throw Errors.invalidParameter("Mandá `oferta` (off_…) o `distribuidor` + `codigo`.");
    }
    if (!row) throw Errors.notFound("La oferta");
    if (row.costNet == null || !(row.costNet > 0)) {
      throw new ApiError(422, "provider_not_orderable", "Ese producto no tiene precio en NODO hoy: no se puede agregar al carrito.");
    }
    return row;
  }

  /** Pesos por dólar (oficial) para pasar a USD lo que el distribuidor cotiza en pesos, como hace la web. */
  private async usdRate(): Promise<number | null> {
    return (await this.fx.forKey("oficial")).rate;
  }

  private costUsd(row: CatalogRow, usd: number | null): number | null {
    if (row.costNet == null) return null;
    if (row.currency === "USD") return row.costNet;
    return usd ? row.costNet / usd : null;
  }

  /** Línea con los datos que la web guarda de un producto (lib/cart.tsx, ProductDTO). */
  private newLine(row: CatalogRow, usd: number | null): NewCartLine {
    const ars = row.currency !== "USD";
    if (ars && !usd) throw Errors.fxUnavailable();
    const rate = ars ? (usd as number) : 1;
    const cost = (row.costNet as number) / rate;
    const taxes = row.costTaxes.map((t) => ({ kind: t.kind, label: t.label, percent: t.percent, unitAmount: r4(t.unitAmount / rate) }));
    const finalPrice = cost + taxes.reduce((s, t) => s + t.unitAmount, 0);
    return {
      provider: row.provider,
      externalId: row.externalId,
      name: row.name,
      price: String(r4(cost)),
      finalPrice: String(r4(finalPrice)),
      currency: "USD",
      ...(ars ? { sourceCurrency: "ARS", fxRate: rate } : {}),
      ivaPercent: row.ivaPercent,
      taxes,
      imageUrl: row.imageUrl,
      sku: row.sku,
      partNumber: row.partNumber,
      ean: row.ean,
      brand: row.brand,
      category: row.category,
      stock: row.stock,
      stockStatus: row.stockStatus,
    };
  }
}

function offerIdOf(ref: Pick<ApiCartRef, "provider" | "externalId">) {
  return lineIdOf(ref);
}
