import type { NormalizedProduct } from "../providers/types";

/** IVA que se suma al precio publicado (Deertech publica sin IVA y no informa la alícuota). */
export const DEERTECH_IVA = 21;

interface DeertechProduct {
  marca?: unknown;
  cat?: unknown;
  sub?: unknown;
  sku?: unknown;
  nombre?: unknown;
  ean?: unknown;
  attr?: unknown;
  feats?: unknown;
  foto?: unknown;
  precio?: unknown;
  stockDep?: unknown;
  stockOfi?: unknown;
  stockZF?: unknown;
  stock?: unknown;
  uxb?: unknown;
  lista?: unknown;
  oferta?: unknown;
  ofertaHasta?: unknown;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const count = (v: unknown) => Math.max(0, Math.floor(num(v) ?? 0));
const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Pasa el catálogo de Deertech al formato de NODO.
 *
 * - El precio es en pesos, sin IVA, de contado (ya con la oferta si hay una).
 * - El stock que cuenta es el de depósito + oficina. Lo que está en tránsito
 *   (zona franca) no se puede entregar ya: queda aparte en `raw` y en el estado.
 * - Sin precio publicado («Consultar») no entra: no hay con qué armar el pedido.
 */
export function mapDeertechCatalog(payload: unknown, assetBase: string): NormalizedProduct[] {
  const productos = (payload as { productos?: unknown })?.productos;
  if (!Array.isArray(productos)) return [];
  const seen = new Set<string>();
  const out: NormalizedProduct[] = [];
  for (const row of productos as DeertechProduct[]) {
    const sku = str(row?.sku);
    const name = str(row?.nombre);
    const price = num(row?.precio);
    if (!sku || !name || !(price && price > 0) || seen.has(sku)) continue;
    seen.add(sku);
    const deposito = count(row.stockDep);
    const oficina = count(row.stockOfi);
    const transito = count(row.stockZF);
    const stock = deposito + oficina;
    const foto = str(row.foto);
    const feats = Array.isArray(row.feats) ? row.feats.filter((f): f is string => typeof f === "string") : [];
    const lista = num(row.lista);
    const enOferta = num(row.oferta) != null && lista != null && lista > price;
    out.push({
      externalId: sku,
      sku,
      ean: str(row.ean),
      name,
      brand: str(row.marca),
      category: str(row.cat),
      subcategory: str(row.sub),
      price: round4(price),
      finalPrice: round4(price * (1 + DEERTECH_IVA / 100)),
      currency: "ARS",
      ivaPercent: DEERTECH_IVA,
      stock,
      stockStatus: stock > 0 ? "En stock" : transito > 0 ? `En tránsito (${transito} u.)` : "Sin stock",
      imageUrl: foto ? new URL(foto, assetBase).toString() : undefined,
      tags: feats.length ? feats.join(", ") : undefined,
      raw: {
        fuente: "deertech",
        stockDeposito: deposito,
        stockOficina: oficina,
        stockTransito: transito,
        unidadesPorCaja: num(row.uxb) ?? null,
        precioLista: enOferta ? lista : null,
        ofertaHasta: enOferta ? str(row.ofertaHasta) ?? null : null,
        atributos: row.attr && typeof row.attr === "object" ? row.attr : null,
      },
    });
  }
  return out;
}
