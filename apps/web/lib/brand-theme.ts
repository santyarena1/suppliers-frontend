import type { CSSProperties } from "react";

type Rgb = [number, number, number];

function parseHex(value: string | null | undefined): Rgb | null {
  const hex = value?.trim().replace(/^#/, "");
  if (!hex || !/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

/** Mezcla `a` con `b`: t = 0 es `a`, t = 1 es `b`. */
function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t)) as Rgb;
}

const css = (c: Rgb) => `${c[0]} ${c[1]} ${c[2]}`;
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Escala de grises de NODO (--s-*) armada entre el fondo y el texto de la marca. */
const SURFACE_STEPS: [string, number][] = [
  ["950", 0],
  ["900", 0.06],
  ["800", 0.12],
  ["700", 0.2],
  ["600", 0.3],
  ["500", 0.42],
  ["400", 0.55],
  ["300", 0.7],
  ["200", 0.83],
  ["100", 0.91],
  ["50", 0.96],
];

/** Escala del color principal (--brand-*), del más claro al más oscuro. */
const ACCENT_STEPS: [string, Rgb, number][] = [
  ["50", WHITE, 0.9],
  ["100", WHITE, 0.8],
  ["200", WHITE, 0.62],
  ["300", WHITE, 0.42],
  ["400", WHITE, 0.2],
  ["500", WHITE, 0],
  ["600", BLACK, 0.12],
  ["700", BLACK, 0.25],
  ["800", BLACK, 0.4],
  ["900", BLACK, 0.55],
  ["950", BLACK, 0.7],
];

export interface BrandThemeInput {
  primaryColor?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
  fontFamily?: string | null;
}

/**
 * Variables de color de NODO reescritas con los colores de la marca, para que
 * todo su espacio (secciones, tarjetas, botones, textos) tome su estética.
 * Lo que la marca no cargó queda como en NODO.
 */
export function brandThemeStyle(theme: BrandThemeInput): CSSProperties {
  const vars: Record<string, string> = {};
  const accent = parseHex(theme.primaryColor);
  if (accent) {
    for (const [step, toward, t] of ACCENT_STEPS) vars[`--brand-${step}`] = css(mix(accent, toward, t));
  }
  const bg = parseHex(theme.backgroundColor);
  const fg = parseHex(theme.textColor) ?? (bg ? (luminance(bg) > 0.5 ? [15, 23, 42] : WHITE) : null);
  if (bg && fg) {
    for (const [step, t] of SURFACE_STEPS) vars[`--s-${step}`] = css(mix(bg, fg, t));
    vars["--s-base"] = css(bg);
    vars["--fg"] = css(fg);
    vars["--card-bg"] = css(mix(bg, fg, 0.06));
    vars["--card-border"] = css(mix(bg, fg, 0.12));
  }
  const style = vars as CSSProperties;
  if (bg) style.backgroundColor = `rgb(${css(bg)})`;
  if (fg && bg) style.color = `rgb(${css(fg)})`;
  if (theme.fontFamily?.trim()) style.fontFamily = theme.fontFamily;
  return style;
}

/** Hay colores de fondo propios: el texto blanco fijo pasa a ser el de la marca. */
export function hasBrandSurface(theme: BrandThemeInput): boolean {
  return Boolean(parseHex(theme.backgroundColor));
}

function luminance([r, g, b]: Rgb) {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
