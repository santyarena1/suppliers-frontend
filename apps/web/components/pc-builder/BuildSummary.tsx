"use client";

import { useState } from "react";
import { Check, ImageOff, X } from "lucide-react";
import type { ProductDTO } from "@/lib/api";
import { formatARS, formatUSD, proxyImg } from "@/lib/format";
import { usePrefs } from "@/lib/prefs";
import { DistLogo, DistName } from "./Dist";
import { STEP_LABEL, byLevel, checks, optionalNote, powerNeed, psuWatts, worst, type Build, type PcStep, type Qty } from "@/lib/pc-builder/compat";
import { PART_STEPS, type ChosenPart, type CustomLine, type ExtraLine, type StepId, useOfferPricer } from "@/lib/pc-builder/state";

const DOT = { ok: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-red-400" } as const;

export interface Totals {
  amount: number;
  byProvider: Record<string, { amount: number; units: number }>;
  missing: number;
}

/** Suma del armado en la moneda del comercio, con el reparto por distribuidor. */
export function useBuildTotals(
  parts: Partial<Record<PcStep, ChosenPart>>,
  offers: Partial<Record<PcStep, ProductDTO | null>>,
  extras: ExtraLine[],
  custom: CustomLine[]
): Totals {
  const price = useOfferPricer();
  const { currency, convert } = usePrefs();
  const t: Totals = { amount: 0, byProvider: {}, missing: 0 };
  const add = (p: ProductDTO | null | undefined, qty: number) => {
    const pr = p ? price(p) : null;
    if (!p || !pr) { t.missing++; return; }
    t.amount += pr.amount * qty;
    const row = (t.byProvider[p.provider] ??= { amount: 0, units: 0 });
    row.amount += pr.amount * qty;
    row.units += qty;
  };
  for (const s of PART_STEPS) if (parts[s]) add(offers[s], parts[s]!.qty);
  for (const e of extras) add(e.product, e.qty);
  // Las líneas libres se cargan en pesos con IVA: en dólares se pasan con la cotización del comercio.
  const arsPerUsd = currency === "ARS" ? 1 : convert(1).currency === "USD" ? null : convert(1).amount;
  for (const c of custom) {
    if (currency === "ARS") t.amount += c.unitFinalPrice * c.qty;
    else if (arsPerUsd) t.amount += (c.unitFinalPrice / arsPerUsd) * c.qty;
  }
  return t;
}

export function money(amount: number, currency: string) {
  return currency === "USD" ? formatUSD(amount) : formatARS(amount);
}

/** Resumen fijo del armado: piezas, compatibilidad, consumo y total. */
export default function BuildSummary({
  build, qty, parts, offers, extras, custom, totals, split, onSplit, onGo, onRemove, onQuote, onCart, busy, labor, laborOn, onLabor, canSetMargin = true,
}: {
  build: Build;
  qty: Qty;
  parts: Partial<Record<PcStep, ChosenPart>>;
  offers: Partial<Record<PcStep, ProductDTO | null>>;
  extras: ExtraLine[];
  custom: CustomLine[];
  totals: Totals;
  split: "cheap" | "few";
  onSplit: (s: "cheap" | "few") => void;
  onGo: (s: StepId) => void;
  /** Saca una pieza del armado. */
  onRemove: (s: PcStep) => void;
  /** `margin`: porcentaje de ganancia propio sobre el costo; null = el margen de venta configurado en el sistema. */
  onQuote: (margin: number | null) => void;
  onCart: () => void;
  busy: boolean;
  /** Línea de armado que configuró el comercio (null = no cobra armado). */
  labor: { name: string; price: number } | null;
  laborOn: boolean;
  onLabor: (on: boolean) => void;
  /** Solo quien ve costos pone un margen propio; el resto usa el del sistema. */
  canSetMargin?: boolean;
}) {
  const price = useOfferPricer();
  const { currency } = usePrefs();
  const cs = checks(build, qty).sort(byLevel);
  const level = worst(cs);
  const bad = cs.filter((c) => c.level === "bad").length;
  const warn = cs.filter((c) => c.level === "warn").length;
  const need = powerNeed(build, qty);
  const have = psuWatts(build);
  const count = Object.keys(parts).length + extras.length + custom.length;

  const providers = Object.entries(totals.byProvider).sort((a, b) => b[1].amount - a[1].amount);
  // Lo que todavía falta elegir (sin contar lo opcional: video integrado, cooler incluido, fuente del gabinete).
  const missing = PART_STEPS.filter((s) => !parts[s] && !optionalNote(s, build));
  // "Falta…" ya está en la lista de arriba: no se repite.
  const listed = cs.filter((c) => c.name !== "Falta");
  const [ownMargin, setOwnMargin] = useState(false);
  const [marginText, setMarginText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const marginValue = Number(marginText.replace(",", "."));
  const margin = ownMargin && marginText.trim() !== "" && Number.isFinite(marginValue) && marginValue >= 0 ? marginValue : null;
  const laborAmount = labor && laborOn ? labor.price : 0;
  const issues = listed.filter((c) => c.level !== "ok");
  const okCount = listed.length - issues.length;
  const card = "shrink-0 overflow-hidden rounded-xl border border-surface-800 bg-surface-900";
  const head = "flex items-center justify-between gap-2 border-b border-surface-800 px-4 py-3";

  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]" aria-label="Tu armado">
      <section className={card}>
        <div className={head}>
          <h2 className="text-sm font-semibold text-white">Tu armado <span className="font-normal text-surface-500">· {PART_STEPS.filter((s) => parts[s]).length} de {PART_STEPS.length}</span></h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-surface-200">
            <span className={`h-2 w-2 rounded-full ${Object.keys(parts).length ? DOT[level] : "bg-surface-600"}`} />
            {bad ? `${bad} incompatible${bad > 1 ? "s" : ""}` : warn ? `${warn} para verificar` : Object.keys(parts).length ? "Compatible" : "Vacío"}
          </span>
        </div>

        <ul className="m-0 flex list-none flex-col p-0">
          {PART_STEPS.map((s) => {
            const c = parts[s];
            const o = offers[s];
            const p = o ? price(o) : null;
            const img = c ? c.part.image ?? c.part.offers.find((x) => x.imageUrl)?.imageUrl ?? null : null;
            return (
              <li key={s} className="group/row relative border-b border-surface-800/70">
                <button type="button" onClick={() => onGo(s)} className={`flex w-full items-center gap-3 py-2.5 pl-4 text-left hover:bg-surface-800/50 ${c ? "pr-11" : "pr-4"}`}>
                  <span className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded-md bg-white">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={proxyImg(img)} alt="" className="h-full w-full object-contain p-0.5" />
                    ) : c ? <ImageOff className="h-4 w-4 text-surface-400" /> : <span className="h-full w-full bg-surface-800" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-surface-500">{STEP_LABEL[s]}</span>
                    <span className={`block truncate text-[13px] ${c ? "text-white" : "text-surface-500"}`}>
                      {c ? c.part.name : optionalNote(s, build) ? "Opcional" : "Sin elegir"}
                    </span>
                  </span>
                  {c && (
                    <span className="flex flex-shrink-0 flex-col items-end gap-1">
                      <span className="font-mono text-xs tabular-nums text-surface-100">{p ? p.label : "—"}</span>
                      {o && <DistLogo provider={o.provider} size={18} />}
                    </span>
                  )}
                </button>
                {c && (
                  <button type="button" onClick={() => onRemove(s)} aria-label={`Quitar ${STEP_LABEL[s]}`} title="Quitar del armado" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-surface-500 hover:bg-surface-800 hover:text-red-300">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => onGo("extras")} className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[13px] hover:bg-surface-800/50">
              <span className="text-surface-300">Extras y periféricos</span>
              <span className="text-surface-500">{extras.length + custom.length ? `${extras.length + custom.length} línea${extras.length + custom.length > 1 ? "s" : ""}` : "Agregar"}</span>
            </button>
          </li>
        </ul>

        {need && (
          <div className="border-t border-surface-800 px-4 py-3">
            <div className="flex justify-between text-xs text-surface-400">
              <span>Consumo estimado {need.estimate} W</span>
              <span className="font-mono tabular-nums text-surface-100">{have ? `${have} W` : "sin fuente"}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-800">
              <div className={`h-full ${have && have >= need.recommended * 1.1 ? "bg-emerald-400" : have && have >= need.recommended ? "bg-amber-400" : "bg-red-400"}`} style={{ width: `${have ? Math.min(100, Math.round((need.estimate / have) * 100)) : 0}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-surface-500">Fuente recomendada: {need.recommended} W o más.</p>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-surface-800 px-4 py-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-surface-300">Total costo</span>
            <span className="font-mono text-2xl font-semibold tabular-nums text-white">{money(totals.amount, currency)}</span>
          </div>
          {labor && (
            <label className="flex items-center justify-between gap-2 text-xs text-surface-300">
              <span className="inline-flex items-center gap-2"><input type="checkbox" checked={laborOn} onChange={(e) => onLabor(e.target.checked)} className="accent-brand-500" /> {labor.name}</span>
              <span className="font-mono tabular-nums text-surface-100">$ {Math.round(labor.price).toLocaleString("es-AR")}</span>
            </label>
          )}
          {totals.missing > 0 && <p className="text-[11px] text-amber-300">{totals.missing} pieza{totals.missing > 1 ? "s" : ""} sin precio o sin stock no suma{totals.missing > 1 ? "n" : ""}.</p>}
          <div className="flex flex-col gap-2 border-t border-surface-800 pt-3">
            <span className="text-xs text-surface-400">Ganancia para el cliente</span>
            {canSetMargin && <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-surface-700 text-xs font-semibold" role="group" aria-label="Ganancia">
              <button type="button" aria-pressed={!ownMargin} onClick={() => setOwnMargin(false)} className={`py-1.5 ${!ownMargin ? "bg-surface-800 text-white" : "text-surface-400 hover:text-white"}`}>Margen del sistema</button>
              <button type="button" aria-pressed={ownMargin} onClick={() => setOwnMargin(true)} className={`py-1.5 ${ownMargin ? "bg-surface-800 text-white" : "text-surface-400 hover:text-white"}`}>Porcentaje propio</button>
            </div>}
            {ownMargin ? (
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-surface-400">
                  <input value={marginText} onChange={(e) => setMarginText(e.target.value)} inputMode="decimal" placeholder="25" aria-label="Porcentaje de ganancia" className="h-8 w-16 rounded-md border border-surface-700 bg-surface-950 px-2 text-right font-mono text-sm text-white focus:border-brand-500 focus:outline-none" />
                  % sobre el costo
                </label>
                {margin != null && (
                  <span className="text-right text-xs text-surface-400">
                    Venta <span className="font-mono text-sm font-semibold tabular-nums text-white">{money(totals.amount * (1 + margin / 100) + laborAmount, currency)}</span>
                  </span>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-surface-500">Cada pieza va con el margen de venta que tenés configurado por distribuidor y categoría.</p>
            )}
          </div>
          <button type="button" disabled={!count || busy || (ownMargin && margin == null)} onClick={() => onQuote(ownMargin ? margin : null)} className="h-10 rounded-lg bg-brand-600 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-40">
            {busy ? "Armando el presupuesto…" : "Presupuesto en PDF"}
          </button>
        </div>
      </section>

      <section className={card} aria-label="Compra por distribuidor">
        <div className={head}>
          <h2 className="text-sm font-semibold text-white">Compra por distribuidor</h2>
          <span className="text-xs text-surface-500">{providers.length} pedido{providers.length === 1 ? "" : "s"}</span>
        </div>
        <div className="flex flex-col gap-3 px-4 py-3">
          <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-surface-700 text-xs font-semibold" role="group" aria-label="De qué distribuidor sale cada pieza">
            <button type="button" aria-pressed={split === "cheap"} onClick={() => onSplit("cheap")} className={`py-1.5 ${split === "cheap" ? "bg-surface-800 text-white" : "text-surface-400 hover:text-white"}`}>Más barato</button>
            <button type="button" aria-pressed={split === "few"} onClick={() => onSplit("few")} className={`py-1.5 ${split === "few" ? "bg-surface-800 text-white" : "text-surface-400 hover:text-white"}`}>Menos distribuidores</button>
          </div>
          {providers.length ? (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {providers.map(([prov, r]) => (
                <li key={prov} className="flex items-center justify-between gap-3">
                  <DistName provider={prov} sub={`${r.units} pieza${r.units === 1 ? "" : "s"}`} />
                  <span className="whitespace-nowrap font-mono text-sm font-semibold tabular-nums text-white">{money(r.amount, currency)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-surface-500">Elegí piezas para ver cuánto le comprás a cada uno.</p>}
          <button type="button" disabled={!count || busy || bad > 0} onClick={onCart} title={bad ? "Hay piezas incompatibles" : undefined} className="h-10 rounded-lg border border-surface-700 text-sm font-semibold text-surface-100 hover:border-surface-500 disabled:opacity-40">
            Pasar al carrito
          </button>
        </div>
      </section>

      <section className={card} aria-label="Chequeos de compatibilidad">
        <div className={head}><h2 className="text-sm font-semibold text-white">Chequeos de compatibilidad</h2></div>
        {missing.length > 0 && (
          <div className="border-b border-surface-800 px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-surface-500">Falta elegir</p>
            <ul className="m-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0">
              {missing.map((s) => (
                <li key={s}>
                  <button type="button" onClick={() => onGo(s)} className="inline-flex items-center gap-1.5 rounded-md border border-surface-700 px-2 py-1 text-xs text-surface-200 hover:border-surface-500 hover:text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-surface-500" />{STEP_LABEL[s]}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {listed.length ? (
          <ul className="m-0 list-none px-4 py-1">
            {(showAll ? listed : issues).map((c, i) => (
              <li key={i} className="flex items-start gap-2.5 border-b border-surface-800/70 py-2.5 text-[13px] leading-snug last:border-0">
                <span className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${DOT[c.level]}`} />
                <span><span className="font-semibold text-white">{c.name}</span> <span className="text-surface-300">· {c.text}</span></span>
              </li>
            ))}
          </ul>
        ) : !missing.length ? <p className="px-4 py-3 text-xs text-surface-500">Elegí piezas para ver los chequeos.</p> : null}
        {okCount > 0 && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="flex w-full items-center gap-2 border-t border-surface-800 px-4 py-2.5 text-left text-xs text-surface-400 hover:text-white">
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            {showAll ? "Ocultar los que están bien" : `${okCount} chequeo${okCount === 1 ? "" : "s"} sin problemas`}
          </button>
        )}
      </section>
    </aside>
  );
}
