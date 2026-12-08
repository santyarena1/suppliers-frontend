import { normalizeTreeKey } from "./classify";

/**
 * Contenido que completa NODO (el agente o una carga revisada) para una ficha de
 * distribuidor. No reemplaza al de AcuStock: solo llena lo que falta. Vive en
 * PlatformProductContent con source NODO y sourceId `${provider}:${externalId}`.
 */
export const NODO_SOURCE = "NODO";

export function supplementSourceId(provider: string, externalId: string): string {
  return `${provider}:${externalId}`;
}

export interface SpecRow {
  group: string | null;
  name: string;
  value: string;
  estimated?: boolean;
}

export interface ContentParts {
  shortDescription: string | null;
  descriptionHtml: string | null;
  specs: SpecRow[];
  images: { url: string; alt: string | null }[];
}

const asSpecs = (v: unknown): SpecRow[] => (Array.isArray(v) ? (v as SpecRow[]).filter((s) => s && s.name && s.value) : []);
const asImages = (v: unknown): ContentParts["images"] => (Array.isArray(v) ? (v as ContentParts["images"]).filter((i) => i && i.url) : []);

export function toParts(c: { shortDescription: string | null; descriptionHtml: string | null; specs: unknown; images: unknown } | null): ContentParts | null {
  if (!c) return null;
  return { shortDescription: c.shortDescription, descriptionHtml: c.descriptionHtml, specs: asSpecs(c.specs), images: asImages(c.images) };
}

/** La fuente principal manda; lo de NODO solo llena huecos (descripción, fotos, datos que no están). */
export function mergeContent(base: ContentParts | null, extra: ContentParts | null): ContentParts | null {
  if (!base) return extra;
  if (!extra) return base;
  const have = new Set(base.specs.map((s) => normalizeTreeKey(s.name)));
  return {
    shortDescription: base.shortDescription || extra.shortDescription,
    descriptionHtml: base.descriptionHtml || extra.descriptionHtml,
    specs: [...base.specs, ...extra.specs.filter((s) => !have.has(normalizeTreeKey(s.name)))],
    images: base.images.length ? base.images : extra.images,
  };
}

/** Texto plano → HTML simple (párrafos), escapado. */
export function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
