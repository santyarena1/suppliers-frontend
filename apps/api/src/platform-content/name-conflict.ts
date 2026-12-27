/**
 * ¿Dos nombres hablan de productos distintos? Se usa para desconfiar de un
 * vínculo entre una ficha de AcuStock y una ficha de distribuidor: el código o el
 * EAN pueden coincidir por error (un distribuidor reusa códigos, un pack comparte
 * EAN), pero si un nombre dice «AA» y el otro «AAA», o «8GB» y «16GB», no son el
 * mismo producto. Función pura y conservadora: ante la duda, no hay conflicto.
 * Afinada con los vínculos reales de producción (dic-2026).
 */

/** Tamaños de pila: si los dos nombres traen uno y no coinciden, son productos distintos. */
const BATTERY_SIZES = new Set(["aa", "aaa", "aaaa", "9v", "cr2032", "cr2025", "cr2016", "18650", "21700"]);

/**
 * Unidades de capacidad o medida. Variantes que significan lo mismo van a la misma
 * clave. Sin GHz (base contra turbo de un mismo procesador) ni MB (velocidades de
 * lectura o caché que cada uno informa distinto).
 */
const UNITS: Record<string, string> = {
  gb: "gb", g: "gb", tb: "tb", t: "tb",
  w: "w", watts: "w", kw: "kw", mah: "mah", wh: "wh", v: "v", hz: "hz", mhz: "mhz",
  mm: "mm", cm: "cm", m: "m", mts: "m", metros: "m",
  pulgadas: "in", pulgada: "in", in: "in", inch: "in",
  lts: "l", l: "l", ml: "ml", kg: "kg", gr: "gr",
};

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    // Lo que va entre paréntesis suele ser un código interno («(8710)»): no describe el producto.
    .replace(/\([^)]*\)?/g, " ")
    // 15.6" → 15.6 pulgadas; 2,5 → 2.5
    .replace(/(\d)\s*(?:"|''|”)/g, "$1 pulgadas ")
    .replace(/(\d),(\d)/g, "$1.$2");
}

function tokens(text: string): string[] {
  return fold(text).split(/[^a-z0-9.]+/).map((t) => t.replace(/^\.+|\.+$/g, "")).filter(Boolean);
}

/** Medidas con unidad: «16gb», «16 gb», «750w», «2.5 m». Clave unidad → valores. */
function measures(toks: string[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const put = (unit: string, value: string) => {
    const u = UNITS[unit];
    if (!u) return;
    const v = String(Number(value));
    if (v === "NaN") return;
    out.set(u, (out.get(u) ?? new Set()).add(v));
  };
  toks.forEach((t, i) => {
    const glued = /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(t);
    if (glued) put(glued[2], glued[1]);
    else if (/^\d+(?:\.\d+)?$/.test(t) && toks[i + 1]) put(toks[i + 1], t);
  });
  return out;
}

/**
 * Números de modelo: solo números sueltos de 3 o más cifras que no son una medida
 * («5070», «2155»). Los códigos con letras («g4», «gen4», «1080p», «st4000vx016»)
 * cada distribuidor los escribe a su manera: compararlos da falsas alarmas.
 */
function models(toks: string[]): Set<string> {
  const out = new Set<string>();
  toks.forEach((t, i) => {
    if (!/^\d{3,}$/.test(t)) return;
    const next = toks[i + 1] ?? "";
    if (UNITS[next] || next === "rpm") return; // 750 w, 5400 rpm
    out.add(t);
  });
  return out;
}

/** El número de un lado aparece en el otro, aunque pegado («rtx4060» contiene «4060»). */
function modelShared(a: Set<string>, b: Set<string>, aText: string, bText: string): boolean {
  for (const m of a) if (b.has(m) || bText.includes(m)) return true;
  for (const m of b) if (aText.includes(m)) return true;
  return false;
}

/**
 * Motivo del conflicto («AA ≠ AAA», «16gb ≠ 8gb», «modelo 5070 ≠ 5080») o `null`
 * si los nombres pueden ser el mismo producto.
 */
export function nameConflict(a: string, b: string): string | null {
  if (!a?.trim() || !b?.trim()) return null;
  const ta = tokens(a);
  const tb = tokens(b);

  const sa = ta.filter((t) => BATTERY_SIZES.has(t));
  const sb = tb.filter((t) => BATTERY_SIZES.has(t));
  if (sa.length && sb.length && !sa.some((s) => sb.includes(s))) return `${sa[0].toUpperCase()} ≠ ${sb[0].toUpperCase()}`;

  const ma = measures(ta);
  const mb = measures(tb);
  for (const [unit, va] of ma) {
    const vb = mb.get(unit);
    if (vb && ![...va].some((v) => vb.has(v))) return `${[...va][0]}${unit} ≠ ${[...vb][0]}${unit}`;
  }

  const ca = models(ta);
  const cb = models(tb);
  const fa = ta.join("");
  const fb = tb.join("");
  if (ca.size && cb.size && !modelShared(ca, cb, fa, fb)) return `modelo ${[...ca][0]} ≠ ${[...cb][0]}`;
  return null;
}
