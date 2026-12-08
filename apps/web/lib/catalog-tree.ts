import { useEffect, useState } from "react";
import { catalogApi, type CatalogTreeNode } from "@/lib/api";

/**
 * Árbol de categorías de NODO en la web del comercio. Los valores de filtro son
 * «tree:<código>» (la API filtra por esa rama y sus hijas).
 */
export const TREE_PREFIX = "tree:";

export const isTreeValue = (v: string) => v.startsWith(TREE_PREFIX);

/** Recorre el árbol en orden (padre, después sus hijas). */
function walk(nodes: CatalogTreeNode[], visit: (n: CatalogTreeNode, depth: number) => void) {
  const kids = new Map<string | null, CatalogTreeNode[]>();
  for (const n of nodes) {
    const list = kids.get(n.parent) ?? [];
    list.push(n);
    kids.set(n.parent, list);
  }
  for (const list of kids.values()) list.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "es"));
  const go = (parent: string | null, depth: number) => {
    for (const n of kids.get(parent) ?? []) {
      visit(n, depth);
      go(n.code, depth + 1);
    }
  };
  go(null, 0);
}

export function treePathLabel(nodes: CatalogTreeNode[], code: string): string {
  const byCode = new Map(nodes.map((n) => [n.code, n]));
  const parts: string[] = [];
  let cur = byCode.get(code);
  for (let g = 0; cur && g < 10; g++) {
    parts.unshift(cur.label);
    cur = cur.parent ? byCode.get(cur.parent) : undefined;
  }
  return parts.join(" › ");
}

/** Opciones del filtro «Categoría»: solo las ramas con productos, en el orden del árbol. */
export function treeFilterOptions(nodes: CatalogTreeNode[]) {
  const out: { value: string; label: string; count: number }[] = [];
  walk(nodes, (n) => {
    if (n.count > 0) out.push({ value: TREE_PREFIX + n.code, label: treePathLabel(nodes, n.code), count: n.count });
  });
  return out;
}

/** El código y todas sus hijas. */
export function treeDescendants(nodes: CatalogTreeNode[], code: string): Set<string> {
  const out = new Set([code]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of nodes) if (n.parent && out.has(n.parent) && !out.has(n.code)) { out.add(n.code); grew = true; }
  }
  return out;
}

/** Texto para mostrar un valor de categoría (del árbol o de un distribuidor). */
export function categoryValueLabel(nodes: CatalogTreeNode[], value: string): string {
  if (!isTreeValue(value)) return value;
  const code = value.slice(TREE_PREFIX.length);
  return nodes.find((n) => n.code === code)?.label ?? value;
}

/* ───────── Hook: el árbol una sola vez por sesión ───────── */


let treeCache: Promise<CatalogTreeNode[] | null> | null = null;

function loadTree(): Promise<CatalogTreeNode[] | null> {
  treeCache ??= catalogApi
    .tree()
    .then((r) => (r.data?.enabled && Array.isArray(r.data.nodes) ? r.data.nodes : null))
    .catch(() => {
      treeCache = null;
      return null;
    });
  return treeCache;
}

/** Nodos del árbol para el comercio; null para distribuidores y marcas (ven sus categorías). */
export function useCatalogTree(): CatalogTreeNode[] | null {
  const [nodes, setNodes] = useState<CatalogTreeNode[] | null>(null);
  useEffect(() => {
    let alive = true;
    void loadTree().then((n) => alive && setNodes(n));
    return () => {
      alive = false;
    };
  }, []);
  return nodes;
}

/**
 * Categoría a mostrar de un producto: la del árbol si quien mira es un comercio y
 * el producto está ubicado; si no, la del distribuidor (unificada o cruda).
 */
export function productCategoryView(
  product: { treeCode?: string | null; displayCategory?: string | null; category?: string | null },
  nodes: CatalogTreeNode[] | null
): { label: string; path: string; value: string } | null {
  if (nodes && product.treeCode) {
    const node = nodes.find((n) => n.code === product.treeCode);
    if (node) return { label: node.label, path: treePathLabel(nodes, node.code), value: TREE_PREFIX + node.code };
  }
  const raw = product.displayCategory ?? product.category ?? null;
  return raw ? { label: raw, path: raw, value: raw } : null;
}
