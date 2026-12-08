import { detectCategory, normalizeForTaxonomy, TAXONOMY } from "../enrichment/taxonomy";
import { PROVIDER_TRANSLATIONS } from "./translations.data";
import { TREE_NODES } from "./tree.data";
import type { TreeNode } from "./tree.types";

/**
 * Ubica un producto en el árbol de NODO. Es una capa de VISTA para el comercio:
 * la categoría cruda del distribuidor nunca se toca (el distribuidor ve la suya).
 */

export const NODE_BY_CODE: ReadonlyMap<string, TreeNode> = new Map(TREE_NODES.map((n) => [n.code, n]));

export interface TreeClassification {
  code: string;
  /**
   * translation: traducción cargada para ese distribuidor (la más confiable).
   * shared: la misma categoría traducida en otro distribuidor.
   * category / name: detectada por palabras clave en la categoría o en el nombre.
   */
  via: "translation" | "shared" | "category" | "name";
}

export function normalizeTreeKey(raw: string | null | undefined): string {
  return (raw ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Claves a buscar en las traducciones, de la más específica a la más general. */
export function translationKeys(category: string | null | undefined, subcategory: string | null | undefined): string[] {
  const c = normalizeTreeKey(category);
  const s = normalizeTreeKey(subcategory);
  const keys: string[] = [];
  if (c && s) keys.push(`${c} > ${s}`);
  if (s) keys.push(s);
  if (c) keys.push(c);
  // Algunos distribuidores mandan la ruta entera en un solo campo.
  if (c.includes(">")) {
    const parts = c.split(">").map((p) => p.trim()).filter(Boolean);
    if (parts.length) keys.push(parts[parts.length - 1]);
  }
  return [...new Set(keys)];
}

/** Índice cruzado: categoría normalizada → código, solo si todos los distribuidores coinciden. */
const SHARED: ReadonlyMap<string, string> = (() => {
  const seen = new Map<string, Set<string>>();
  for (const map of Object.values(PROVIDER_TRANSLATIONS)) {
    for (const [k, code] of Object.entries(map)) {
      const set = seen.get(k) ?? new Set<string>();
      set.add(code);
      seen.set(k, set);
    }
  }
  const out = new Map<string, string>();
  for (const [k, codes] of seen) if (codes.size === 1) out.set(k, [...codes][0]);
  return out;
})();

/** Clave de la taxonomía de enriquecimiento → nodo del árbol (con ajustes por nombre). */
export function taxonomyToTree(key: string, name: string): string | null {
  const n = normalizeTreeKey(name);
  switch (key) {
    case "notebook": return "pcs.notebooks";
    case "all_in_one": return "pcs.aio";
    case "desktop_pc": return /\bmini ?pc\b/.test(n) ? "pcs.aio" : /gamer|gaming|rtx|radeon rx/.test(n) ? "pcs.gamer" : "pcs.oficina";
    case "tablet": return "pcs.tablets";
    case "server": return "pcs.servidores";
    case "gpu": return "comp.gpu";
    case "motherboard": return "comp.mobo";
    case "cpu": return "comp.cpu";
    case "ram": return /sodimm|so-dimm|notebook|laptop/.test(n) ? "comp.ram.notebook" : "comp.ram.pc";
    case "storage_ssd": return /extern|portatil|portable/.test(n) ? "comp.alm.externo" : "comp.alm.ssd";
    case "storage_hdd": return /extern|portatil|portable/.test(n) ? "comp.alm.externo" : "comp.alm.hdd";
    case "external_storage": return /pendrive|micro ?sd|\bsd\b|memoria flash|tarjeta/.test(n) ? "comp.alm.pendrive" : "comp.alm.externo";
    case "psu": return "comp.psu";
    case "case": return "comp.case";
    case "cooler":
      if (/water|liquid|\baio\b|\blc\b|refrigeracion liquida|\b(240|280|360|420) ?(mm)?\b/.test(n)) return "comp.refri.agua";
      if (/^(fan|ventilador)\b|\bkit de fans?\b|\bfan\b.*\d{2,3} ?mm/.test(n) && !/cpu|procesador|hyper|tower|torre|disipador/.test(n)) return "comp.refri.fan";
      return "comp.refri.cpu";
    case "thermal_paste": return "comp.refri.pasta";
    case "monitor": return /gamer|gaming|1[4-9]\d ?hz|[2-9]\d\d ?hz/.test(n) ? "mon.gamer" : "mon.oficina";
    case "tv": return "hogar.tv";
    case "projector": return "mon.proyectores";
    case "mouse": return "peri.mouse";
    case "mousepad": return "peri.pads";
    case "keyboard": return /\+ ?mouse|\bcombo\b|\bkit\b.*mouse|teclado y mouse/.test(n) ? "peri.combos" : "peri.teclados";
    case "combo_kb_mouse": return "peri.combos";
    case "headset": return "peri.auriculares";
    case "speaker": return "peri.parlantes";
    case "microphone": return "peri.microfonos";
    case "webcam": return "peri.webcams";
    case "router": return /access point|^ap\b|extensor|repetidor|range extender|\bunifi ap\b/.test(n) ? "red.ap" : "red.routers";
    case "switch": return "red.switches";
    case "network_adapter": return "red.placas";
    case "printer": return "imp.impresoras";
    case "ink_toner": return "imp.insumos";
    case "ups": return "hogar.energia";
    case "cable_adapter": return /\bhub\b|dock/.test(n) ? "acc.hubs" : "acc.cables";
    case "chair": return "peri.sillas";
    case "console_gaming": return /^consola|playstation|xbox series|nintendo switch/.test(n) ? "hogar.consolas" : "peri.joysticks";
    case "smartwatch": return "hogar.celulares";
    case "phone": return "hogar.celulares";
    case "camera_security": return "hogar.camaras";
    case "software": return "serv.software";
    case "battery_power": return "acc.cargadores";
    default: return null;
  }
}

export interface ClassifyInput {
  provider: string;
  category?: string | null;
  subcategory?: string | null;
  name?: string | null;
}

/** Correcciones propias de NODO sobre traducciones compartidas que quedaban mal. */
const NODO_FIXES: Readonly<Record<string, string>> = {
  "power banks": "acc.cargadores",
  "carga > power banks": "acc.cargadores",
};

/** Cajones genéricos: una traducción a estos no le gana a lo que dice el nombre o la categoría. */
const WEAK_CODES = new Set(["acc.varios", "hogar.otros", "comp.otros"]);

/** Tipo de producto cuando el nombre EMPIEZA con él ("Mouse …", "Fuente 850W …"): lo más confiable. */
function nameStartCode(name: string): string | null {
  const nm = normalizeForTaxonomy(name);
  if (!nm) return null;
  for (const c of TAXONOMY) {
    if (!c.name.some((re) => re.exec(nm)?.index === 0)) continue;
    // «CPU COOLER …», «CPU FAN …»: es refrigeración, no un procesador.
    // Solo si viene pegado a «CPU»: «CPU … SIN COOLER» / «WITH WRAITH COOLER» siguen siendo procesadores.
    if (c.key === "cpu" && /^(cpu|procesador) (cooler|disipador|ventilador|fan|water|liquid|refrigeracion|air cooler)\b/.test(nm)) return taxonomyToTree("cooler", name);
    return taxonomyToTree(c.key, name);
  }
  return null;
}

export function classifyProduct(p: ClassifyInput): TreeClassification | null {
  const name = p.name ?? "";
  const keys = translationKeys(p.category, p.subcategory);
  const known = (code: string | null | undefined): code is string => Boolean(code && NODE_BY_CODE.has(code));

  const fromName = nameStartCode(name);
  if (known(fromName)) return { code: fromName, via: "name" };

  let weak: TreeClassification | null = null;
  const own = PROVIDER_TRANSLATIONS[p.provider];
  if (own) {
    for (const k of keys) {
      const code = own[k];
      if (!known(code)) continue;
      if (WEAK_CODES.has(code)) { weak ??= { code, via: "translation" }; continue; }
      return { code, via: "translation" };
    }
  }
  for (const k of keys) {
    const code = NODO_FIXES[k] ?? SHARED.get(k);
    if (!known(code)) continue;
    if (WEAK_CODES.has(code)) { weak ??= { code, via: "shared" }; continue; }
    return { code, via: "shared" };
  }
  const raw = [p.category, p.subcategory].filter(Boolean).join(" > ");
  const detected = detectCategory(raw, name);
  if (detected) {
    const code = taxonomyToTree(detected.key, name);
    if (known(code)) return { code, via: detected.via };
  }
  return weak;
}

/** Ruta de etiquetas desde la raíz: ["Componentes de PC", "Almacenamiento", "Discos SSD"]. */
export function treePath(code: string): string[] {
  const out: string[] = [];
  let cur = NODE_BY_CODE.get(code);
  for (let guard = 0; cur && guard < 10; guard++) {
    out.unshift(cur.label);
    cur = cur.parent ? NODE_BY_CODE.get(cur.parent) : undefined;
  }
  return out;
}
