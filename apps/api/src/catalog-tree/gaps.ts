import { NODE_BY_CODE, normalizeTreeKey, treePath } from "./classify";
import { PC_BUILDER_CODES, TREE_NODES } from "./tree.data";
import { SPEC_TEMPLATES } from "./spec-templates.data";
import type { SpecTemplate } from "./tree.types";

/**
 * Qué le falta a cada producto y en qué categoría del árbol lo puso AcuStock.
 * Funciones puras: sin base de datos.
 */

/** «Componentes de PC > Almacenamiento > Discos SSD» (normalizada) → código. */
const CODE_BY_PATH: ReadonlyMap<string, string> = new Map(
  TREE_NODES.map((n) => [treePath(n.code).map(normalizeTreeKey).join(" > "), n.code])
);

/** La ruta de categorías de una ficha de AcuStock en el árbol (es el mismo árbol). */
export function codeFromAcuStockPath(path: readonly string[] | null | undefined): string | null {
  if (!path?.length) return null;
  const parts = path.map(normalizeTreeKey).filter(Boolean);
  // Lo más específico que exista: si la hoja cambió de nombre, sirve el padre.
  for (let n = parts.length; n > 0; n--) {
    const code = CODE_BY_PATH.get(parts.slice(0, n).join(" > "));
    if (code) return code;
  }
  return null;
}

const TEMPLATE_BY_CODE: ReadonlyMap<string, SpecTemplate> = (() => {
  const m = new Map<string, SpecTemplate>();
  for (const t of SPEC_TEMPLATES) for (const c of t.codes) m.set(c, t);
  return m;
})();

export function templateFor(code: string | null | undefined): SpecTemplate | null {
  return code ? TEMPLATE_BY_CODE.get(code) ?? null : null;
}

export type GapKind = "photo" | "description" | "category" | "specs";

export interface GapInput {
  treeCode: string | null;
  hasPhoto: boolean;
  hasDescription: boolean;
  /** Nombres de los datos técnicos que ya tiene (de cualquier fuente). */
  specNames: readonly string[];
}

export interface GapResult {
  missing: GapKind[];
  missingSpecs: string[];
}

export function computeGap(p: GapInput): GapResult {
  const missing: GapKind[] = [];
  if (!p.hasPhoto) missing.push("photo");
  if (!p.hasDescription) missing.push("description");
  if (!p.treeCode || !NODE_BY_CODE.has(p.treeCode)) missing.push("category");
  const tpl = templateFor(p.treeCode);
  const have = new Set(p.specNames.map(normalizeTreeKey));
  const missingSpecs = tpl ? tpl.fields.filter((f) => f.required && !have.has(normalizeTreeKey(f.label))).map((f) => f.label) : [];
  if (missingSpecs.length) missing.push("specs");
  return { missing, missingSpecs };
}

const BUILDER_CODES = new Set(Object.values(PC_BUILDER_CODES).flat());

/**
 * Orden de la cola: lo que más comercios ven, con stock, y lo que usa el armador.
 * Una foto o una descripción que falta pesa más que un dato técnico.
 */
export function gapPriority(p: { offers: number; inStock: boolean; treeCode: string | null; missing: readonly GapKind[] }): number {
  let score = Math.min(p.offers, 20) * 10;
  if (p.inStock) score += 40;
  if (p.treeCode && BUILDER_CODES.has(p.treeCode)) score += 25;
  if (p.missing.includes("photo")) score += 20;
  if (p.missing.includes("description")) score += 10;
  return score;
}

/** El código y todos los que cuelgan de él (para filtrar por una rama del árbol). */
export function descendantCodes(code: string): string[] {
  const out = [code];
  for (let i = 0; i < out.length; i++) {
    for (const n of TREE_NODES) if (n.parent === out[i]) out.push(n.code);
  }
  return out;
}

/** El árbol con cuántos productos tiene cada rama (suma de sus hijas). */
export function treeWithCounts(counts: ReadonlyMap<string, number>) {
  const total = new Map<string, number>();
  for (const [code, own] of counts) {
    let cur: string | null = NODE_BY_CODE.has(code) ? code : null;
    for (let g = 0; cur && g < 10; g++) {
      total.set(cur, (total.get(cur) ?? 0) + own);
      cur = NODE_BY_CODE.get(cur)?.parent ?? null;
    }
  }
  return TREE_NODES.map((n) => ({ code: n.code, label: n.label, parent: n.parent, order: n.order, count: total.get(n.code) ?? 0 }));
}
