import { createHash } from "crypto";
import { base62, offerIdFor } from "../core/ids";

/**
 * El carrito del local (OrgCart.items) visto desde la API v1. Funciones puras:
 * reciben las líneas tal como las guarda la web y devuelven las nuevas.
 *
 * La API solo toca la parte principal del carrito de cada distribuidor: canal
 * online y sin esquema (los "esquemas" son sub-carritos que se arman en la web).
 * Una línea es un producto (distribuidor + código); su id público es el de la
 * oferta (`off_…`), igual que en `GET /v1/offers`.
 */
export type CartJson = Record<string, unknown>;

/** Lo que va al pedido: mismo formato que mandan las pantallas de checkout (`items`). */
export interface DraftLine {
  code: string;
  qty: number;
  name: string;
}

/** Una línea nueva armada desde el catálogo (campos que la web espera de un ProductDTO). */
export type NewCartLine = CartJson & { provider: string; externalId: string; name: string };

function asObject(entry: unknown): CartJson | null {
  return entry && typeof entry === "object" && !Array.isArray(entry) ? (entry as CartJson) : null;
}

export function lineQty(item: CartJson): number {
  const n = Math.floor(Number(item.qty));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Parte principal (online, sin esquema). Las demás líneas no se tocan desde la API. */
export function isMainLine(item: CartJson, provider?: string): boolean {
  if (item.channel === "offline") return false;
  if (item.schemeId != null && item.schemeId !== "") return false;
  return provider === undefined || item.provider === provider;
}

function sameProduct(item: CartJson, provider: string, externalId: string): boolean {
  return item.provider === provider && String(item.externalId ?? "") === externalId;
}

export function findMainLine(items: readonly unknown[], provider: string, externalId: string): CartJson | null {
  for (const entry of items) {
    const item = asObject(entry);
    if (item && isMainLine(item) && sameProduct(item, provider, externalId)) return item;
  }
  return null;
}

/** Líneas principales del carrito, opcionalmente de un distribuidor. */
export function mainLines(items: readonly unknown[], provider?: string): CartJson[] {
  return items.map(asObject).filter((item): item is CartJson => item !== null && isMainLine(item, provider));
}

/** Id público de una línea: el de su oferta. */
export function lineIdOf(item: { provider?: unknown; externalId?: unknown }): string {
  return offerIdFor(String(item.provider ?? ""), String(item.externalId ?? ""));
}

/**
 * Suma unidades de un producto. Si ya está, se suman a esa línea y se refrescan
 * los datos del producto (precio de ahora), como hace la web al volver a agregar.
 */
export function addUnits(items: readonly unknown[], line: NewCartLine, qty: number, now = Date.now()): unknown[] {
  let found = false;
  const next = items.map((entry) => {
    const item = asObject(entry);
    if (!item || found || !isMainLine(item) || !sameProduct(item, line.provider, line.externalId)) return entry;
    found = true;
    const taxes = Array.isArray(line.taxes) && line.taxes.length ? line.taxes : item.taxes;
    return { ...item, ...line, taxes, qty: lineQty(item) + qty, channel: "online", schemeId: null };
  });
  if (found) return next;
  return [...next, { ...line, qty, addedAt: now, channel: "online", schemeId: null }];
}

/** Deja una línea principal en `qty` unidades (0 la saca). `null` si no estaba. */
export function setUnits(items: readonly unknown[], provider: string, externalId: string, qty: number): unknown[] | null {
  let found = false;
  const next: unknown[] = [];
  for (const entry of items) {
    const item = asObject(entry);
    if (!found && item && isMainLine(item) && sameProduct(item, provider, externalId)) {
      found = true;
      if (qty > 0) next.push({ ...item, qty });
      continue;
    }
    next.push(entry);
  }
  return found ? next : null;
}

/** Lo que entra al pedido de un distribuidor: sus líneas principales. */
export function draftLines(items: readonly unknown[], provider: string): DraftLine[] {
  return mainLines(items, provider).map((item) => ({
    code: String(item.externalId ?? ""),
    qty: lineQty(item),
    name: String(item.name ?? ""),
  }));
}

/**
 * Firma de lo que se cotizó: distribuidor, productos y cantidades. Confirmar con
 * una firma que no coincide es confirmar algo distinto de lo que se vio.
 */
export function cartSignature(provider: string, lines: readonly Pick<DraftLine, "code" | "qty">[]): string {
  const body = [...lines]
    .map((l) => `${l.code}\u0000${l.qty}`)
    .sort()
    .join("\u0001");
  return `cot_${base62(createHash("sha256").update(`${provider}\u0002${body}`).digest()).slice(0, 24)}`;
}

/** Una referencia del integrador (ApiCartRef) con las unidades que le tocan. */
export interface RefLike {
  id: string;
  qty: number;
  createdAt: Date;
}

/**
 * Reparte las unidades de la línea entre sus referencias, de la más vieja a la
 * más nueva. Si alguien bajó la cantidad en la web, las últimas quedan con menos
 * (o en 0). `sinReferencia` = unidades que no vinieron con referencia (la web).
 */
export function allocateRefs<R extends RefLike>(qty: number, refs: readonly R[]): { refs: (R & { effective: number })[]; sinReferencia: number } {
  let left = Math.max(0, qty);
  const ordered = [...refs].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const out = ordered.map((ref) => {
    const effective = Math.min(Math.max(0, ref.qty), left);
    left -= effective;
    return { ...ref, effective };
  });
  return { refs: out, sinReferencia: left };
}
