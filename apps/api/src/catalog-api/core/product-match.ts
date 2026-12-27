import { normalizeBrandKey, normalizeEan } from "../../catalog/catalog-enrichment";
import { searchTokens } from "../../providers/catalog-search";
import { nameConflict } from "../../platform-content/name-conflict";
import type { ProductGroup } from "./projection";

/**
 * `GET /v1/products/match`: los productos de NODO (`prd_…`) más parecidos a un
 * producto de otro sistema (AcuStock). Función pura sobre los grupos que ve la
 * key. Cada señal da un puntaje y un motivo; un producto se queda con la mejor
 * y suma un poco por cada señal más que coincida.
 */
export interface MatchInput {
  nombre?: string;
  marca?: string;
  ean?: string;
  partNumber?: string;
  /** `[provider, código]`: códigos del producto en cada distribuidor (ej. ELIT 12345). */
  codigos: [string, string][];
  /** Fichas del distribuidor que NODO ya vinculó a ese producto de AcuStock (`provider:externalId`). */
  vinculadas: Set<string>;
  /** Nombre del producto en AcuStock (para desconfiar de un vínculo que une productos distintos). */
  nombreAcuStock?: string;
}

export type MatchReason =
  | "ficha_acustock"
  | "codigo_distribuidor"
  | "ean"
  | "part_number_marca"
  | "part_number"
  | "nombre";

export interface MatchHit {
  group: ProductGroup;
  puntaje: number;
  motivos: { motivo: MatchReason; detalle: string; puntaje: number }[];
  /** Lo que se descartó y conviene revisar (ej. un vínculo de NODO con nombre que no coincide). */
  avisos: string[];
}

export const MATCH_SCORES: Record<Exclude<MatchReason, "nombre">, number> = {
  ficha_acustock: 98,
  codigo_distribuidor: 95,
  ean: 92,
  part_number_marca: 85,
  part_number: 60,
};
/** Tope del puntaje por nombre: solo con el nombre nunca llega a lo que da un código. */
const NAME_MAX = 55;
/** Por debajo de esto el nombre no cuenta (dos palabras sueltas en común no son el mismo producto). */
const NAME_MIN = 25;
const EXTRA_SIGNAL = 2;

/** Código comparable: mayúsculas, sin espacios ni separadores. */
export function normCode(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[\s\-_./]/g, "");
}

function brandOf(group: ProductGroup): string {
  return normalizeBrandKey(group.lead.brand ?? "") ?? "";
}

/**
 * Parecido por nombre: qué parte de las palabras del producto buscado están en
 * el producto (y al revés, para no premiar nombres larguísimos). Las palabras con
 * números (modelos: «4060», «b550m») pesan el doble.
 */
export function nameScore(query: string, candidate: string): { score: number; shared: number; total: number } {
  const q = searchTokens(query, 16);
  const c = new Set(searchTokens(candidate, 32));
  if (q.length === 0 || c.size === 0) return { score: 0, shared: 0, total: q.length };
  const weight = (t: string) => (/\d/.test(t) ? 2 : 1);
  const totalW = q.reduce((s, t) => s + weight(t), 0);
  const sharedTokens = q.filter((t) => c.has(t));
  const sharedW = sharedTokens.reduce((s, t) => s + weight(t), 0);
  const recall = sharedW / totalW;
  const precision = sharedTokens.length / c.size;
  const f = recall === 0 ? 0 : (2 * recall * precision) / (recall + precision);
  // El recall manda (lo que pidió AcuStock tiene que estar); la precisión desempata.
  return { score: Math.round(NAME_MAX * (0.75 * recall + 0.25 * f)), shared: sharedTokens.length, total: q.length };
}

export function matchProducts(groups: readonly ProductGroup[], input: MatchInput, limit: number): MatchHit[] {
  // Solo dígitos y sin ceros adelante (UPC = EAN-13 con 0). No se exige dígito verificador: hay EAN mal cargados iguales en los dos lados.
  const ean = normalizeEan(input.ean ?? "");
  const pn = normCode(input.partNumber);
  const brand = normalizeBrandKey(input.marca ?? "") ?? "";
  const codes = new Map<string, string>();
  for (const [provider, code] of input.codigos) {
    const c = normCode(code);
    if (c) codes.set(`${provider.toUpperCase()}|${c}`, `${provider.toUpperCase()} ${code}`);
  }
  const nombre = input.nombre?.trim() ?? "";
  const nameTokens = nombre ? searchTokens(nombre, 16) : [];

  const hits: MatchHit[] = [];
  for (const group of groups) {
    const motivos: MatchHit["motivos"] = [];
    const avisos: string[] = [];
    const add = (motivo: MatchReason, detalle: string, puntaje: number) => {
      if (!motivos.some((m) => m.motivo === motivo)) motivos.push({ motivo, detalle, puntaje });
    };
    for (const { row } of group.rows) {
      const key = `${row.provider}:${row.externalId}`;
      if (input.vinculadas.has(key)) {
        // Un vínculo mal hecho (código reusado, pack con el mismo EAN) no vale si los nombres se contradicen.
        const conflict = input.nombreAcuStock ? nameConflict(input.nombreAcuStock, row.name) : null;
        if (conflict) avisos.push(`NODO tiene vinculada la ficha ${row.provider} ${row.externalId} a este producto de AcuStock, pero los nombres no coinciden (${conflict}): no se tomó en cuenta`);
        else add("ficha_acustock", `NODO ya vinculó la ficha ${row.provider} ${row.externalId} a este producto de AcuStock`, MATCH_SCORES.ficha_acustock);
      }
      for (const own of [row.externalId, row.sku, row.partNumber]) {
        const hit = codes.get(`${row.provider}|${normCode(own)}`);
        if (own && hit) add("codigo_distribuidor", `mismo código ${hit}`, MATCH_SCORES.codigo_distribuidor);
      }
      if (ean && normalizeEan(row.ean ?? "") === ean) add("ean", `mismo EAN ${ean}`, MATCH_SCORES.ean);
      if (pn.length >= 4 && normCode(row.partNumber) === pn) {
        const sameBrand = brand !== "" && normalizeBrandKey(row.brand ?? "") === brand;
        if (sameBrand) add("part_number_marca", `mismo código de fábrica ${input.partNumber} y marca`, MATCH_SCORES.part_number_marca);
        else add("part_number", `mismo código de fábrica ${input.partNumber} (marca distinta o sin marca)`, MATCH_SCORES.part_number);
      }
    }
    // Antes de comparar nombres, un filtro barato: alguna palabra buscada tiene que estar en el producto.
    const haystack = group.searchText || group.lead.name.toLowerCase();
    if (nombre && nameTokens.some((t) => haystack.includes(t))) {
      const n = nameScore(nombre, group.lead.name);
      const brandBonus = brand !== "" && brandOf(group) === brand ? 5 : 0;
      const score = Math.min(NAME_MAX, n.score + (n.score > 0 ? brandBonus : 0));
      if (score >= NAME_MIN) add("nombre", `nombre parecido (${n.shared} de ${n.total} palabras${brandBonus ? ", misma marca" : ""})`, score);
    }
    if (motivos.length === 0) {
      if (avisos.length) hits.push({ group, puntaje: 0, motivos: [], avisos });
      continue;
    }
    motivos.sort((a, b) => b.puntaje - a.puntaje);
    const puntaje = Math.min(100, motivos[0].puntaje + EXTRA_SIGNAL * (motivos.length - 1));
    hits.push({ group, puntaje, motivos, avisos });
  }
  return hits.sort((a, b) => b.puntaje - a.puntaje || b.group.rows.length - a.group.rows.length).slice(0, limit);
}
