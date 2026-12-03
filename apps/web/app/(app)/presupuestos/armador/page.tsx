"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, ClipboardList, FilePlus2, FolderOpen, LayoutTemplate, Save } from "lucide-react";
import PartsStep from "@/components/pc-builder/PartsStep";
import ExtrasStep from "@/components/pc-builder/ExtrasStep";
import ReviewStep from "@/components/pc-builder/ReviewStep";
import AutoBuildPanel from "@/components/pc-builder/AutoBuildPanel";
import BuildsDialog from "@/components/pc-builder/BuildsDialog";
import BuildSummary, { useBuildTotals } from "@/components/pc-builder/BuildSummary";
import { STEP_LABEL, checks, marks, optionalNote, worst, type PcStep } from "@/lib/pc-builder/compat";
import { ALL_STEPS, PART_STEPS, hydrateBuild, resolveOffers, serializeDraft, usePcBuilder, useOfferPricer, type CustomLine, type StepId } from "@/lib/pc-builder/state";
import { quotesApi, useQuotes, type Quote } from "@/lib/quotes";
import QuotePdfPreview from "@/components/quotes/QuotePdfPreview";
import { useCart } from "@/lib/cart";
import { getTenant } from "@/lib/auth";
import { pcBuilderApi, type PcBuilderSettings, type ProductDTO } from "@/lib/api";
import { providerLabel } from "@/components/ProviderBadge";

/** Armado automático por gama: apagado hasta revisarlo con el catálogo real (03/12/2026). */
const AUTO_BUILD_ON = false;

const LABEL: Record<StepId, string> = { ...STEP_LABEL, extras: "Extras", review: "Resumen" };
const DOT = { ok: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-red-400" } as const;
const INPUT = "h-9 rounded-lg border border-surface-700 bg-surface-950 px-3 text-sm text-white placeholder:text-surface-500 focus:border-brand-500 focus:outline-none";
const BUTTON = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-surface-700 px-3 text-sm text-surface-300 hover:border-surface-500 hover:text-white disabled:opacity-40";

export default function PcBuilderPage() {
  const router = useRouter();
  const pc = usePcBuilder();
  const price = useOfferPricer();
  const quotes = useQuotes();
  const cart = useCart();
  const [step, setStep] = useState<StepId>("cpu");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showBuilds, setShowBuilds] = useState(false);
  const [settings, setSettings] = useState<PcBuilderSettings | null>(null);
  const [manager, setManager] = useState(false);
  /** Pide confirmar antes de borrar el armado actual. */
  const [confirmNew, setConfirmNew] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string; href?: string; link?: string } | null>(null);
  /** El presupuesto recién armado, abierto en la vista del PDF. */
  const [pdfQuote, setPdfQuote] = useState<Quote | null>(null);

  useEffect(() => {
    const role = getTenant()?.role;
    setManager(role === "OWNER" || role === "ADMIN");
    pcBuilderApi.settings().then((r) => setSettings(r.data)).catch(() => undefined);
  }, []);

  const { draft, build, qty } = pc;
  const offers = useMemo(() => resolveOffers(draft.parts, draft.split, price), [draft.parts, draft.split, price]);
  // La línea de armado del comercio va como una línea libre más, si está prendida.
  const labor = settings?.laborPrice != null && settings.laborPrice > 0 ? { name: settings.laborName?.trim() || "Armado y prueba", price: settings.laborPrice, iva: settings.laborIva } : null;
  const custom: CustomLine[] = useMemo(
    () => (labor && draft.labor ? [...draft.custom, { id: "labor", name: labor.name, unitFinalPrice: labor.price, ivaPercent: labor.iva, qty: 1 }] : draft.custom),
    [draft.custom, draft.labor, labor?.name, labor?.price, labor?.iva] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const totals = useBuildTotals(draft.parts, offers, draft.extras, custom);
  const cs = checks(build, qty);

  const chosenCount = PART_STEPS.filter((s) => draft.parts[s]).length;
  const hasSomething = chosenCount + draft.extras.length + draft.custom.length > 0;
  const startNew = () => { pc.reset(); go("cpu"); setNotice(null); setConfirmNew(false); };
  const go = (s: StepId) => { setStep(s); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const next = (from: StepId) => { const i = ALL_STEPS.indexOf(from); if (i < ALL_STEPS.length - 1) go(ALL_STEPS[i + 1]); };

  /** Lo que va al presupuesto o al carrito: piezas con su oferta y los extras. */
  const productLines = (): { product: ProductDTO; qty: number }[] => [
    ...PART_STEPS.filter((s) => draft.parts[s] && offers[s]).map((s) => ({ product: offers[s]!, qty: draft.parts[s]!.qty })),
    ...draft.extras.map((e) => ({ product: e.product, qty: e.qty })),
  ];

  /** Arma el presupuesto (con el margen del sistema o uno propio sobre el costo) y abre el PDF. */
  async function createQuote(margin: number | null) {
    setBusy(true);
    setNotice(null);
    try {
      const lines = productLines();
      const { data } = await quotesApi.createWithItems({
        title: draft.title.trim() || "Armado de PC",
        ...(draft.client.trim() ? { clientName: draft.client.trim() } : {}),
        ...(margin != null ? { marginPercent: margin } : {}),
        items: lines.map((l) => ({ provider: l.product.provider, externalId: l.product.externalId, qty: l.qty })),
        custom: custom.map((c) => ({ name: c.name, unitFinalPrice: c.unitFinalPrice, currency: "ARS" as const, qty: c.qty, ivaPercent: c.ivaPercent })),
      });
      void quotes.reload();
      if (data.skipped.length) {
        const names = data.skipped.map((s) => lines.find((l) => l.product.provider === s.provider && l.product.externalId === s.externalId)?.product.name ?? `${providerLabel(s.provider)} ${s.externalId}`);
        setNotice({ ok: false, text: `Presupuesto creado, pero no tienen precio de venta hoy: ${names.join(", ")}.`, href: `/presupuestos?id=${data.quote.id}`, link: "Abrir el presupuesto" });
      }
      setPdfQuote(data.quote);
    } catch {
      setNotice({ ok: false, text: "No se pudo crear el presupuesto. Reintentá en un momento." });
    } finally {
      setBusy(false);
    }
  }

  function addToCart() {
    const lines = productLines();
    for (const l of lines) cart.add(l.product, l.qty);
    setNotice({ ok: true, text: `${lines.length} producto${lines.length === 1 ? "" : "s"} en el carrito, cada uno con su distribuidor.${custom.length ? " Las líneas libres y el armado van solo en el presupuesto." : ""}`, href: "/cart", link: "Ir al carrito" });
  }

  async function save(asTemplate = false) {
    setSaving(true);
    setNotice(null);
    const title = draft.title.trim() || (asTemplate ? "Plantilla de armado" : `Armado del ${new Date().toLocaleDateString("es-AR")}`);
    const body = { title, clientName: asTemplate ? null : draft.client.trim() || null, template: asTemplate, data: serializeDraft(draft) };
    try {
      if (draft.buildId && !asTemplate) {
        await pcBuilderApi.updateBuild(draft.buildId, body);
        setNotice({ ok: true, text: `Guardado "${title}".` });
      } else {
        const { data } = await pcBuilderApi.createBuild(body);
        if (!asTemplate) pc.setMeta({ buildId: data.id, title });
        setNotice({ ok: true, text: asTemplate ? `Plantilla "${title}" guardada: el equipo la ve en Armados guardados.` : `Guardado "${title}". Lo retomás desde Armados guardados en cualquier compu.` });
      }
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setNotice({ ok: false, text: typeof msg === "string" ? msg : "No se pudo guardar el armado." });
    } finally {
      setSaving(false);
    }
  }

  const open = useCallback(async (id: string, asTemplate: boolean) => {
    setShowBuilds(false);
    setNotice(null);
    try {
      const { data } = await pcBuilderApi.build(id);
      const { draft: next, gone } = await hydrateBuild(data.data, {
        id: asTemplate ? null : data.id,
        title: asTemplate ? "" : data.title,
        client: asTemplate ? "" : data.clientName ?? "",
      });
      pc.replace(next);
      setStep("review");
      setNotice({
        ok: gone.length === 0,
        text: `${asTemplate ? `Plantilla "${data.title}" cargada` : `"${data.title}" abierto`} con los precios y el stock de hoy.${gone.length ? ` Ya no están en tus distribuidores: ${gone.join(", ")}. Elegí otro.` : ""}`,
      });
    } catch {
      setNotice({ ok: false, text: "No se pudo abrir el armado." });
    }
  }, [pc]);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="flex flex-col gap-4 px-5 py-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-white">Armador de PC</h1>
            <p className="text-xs text-surface-400">
              Elegí las piezas en orden. NODO te avisa si algo no es compatible y te muestra el precio en cada distribuidor.{" "}
              <Link href="/presupuestos" className="text-surface-300 underline underline-offset-2 hover:text-white">Ver mis presupuestos</Link>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowBuilds(true)} className={BUTTON} title="Abrir un armado o una plantilla que guardaste">
              <FolderOpen className="h-4 w-4" /> Abrir guardado
            </button>
            <button type="button" disabled={saving || chosenCount === 0} onClick={() => void save(false)} className={BUTTON} title="Guardalo para seguirlo después, desde cualquier compu">
              <Save className="h-4 w-4" /> {draft.buildId ? "Guardar cambios" : "Guardar armado"}
            </button>
            {manager && (
              <button type="button" disabled={saving || chosenCount === 0} onClick={() => void save(true)} className={BUTTON} title="Tu equipo la usa como punto de partida para sus armados">
                <LayoutTemplate className="h-4 w-4" /> Guardar como plantilla
              </button>
            )}
            <button type="button" onClick={() => (hasSomething ? setConfirmNew(true) : startNew())} className={BUTTON} title="Vacía el armado para empezar otro">
              <FilePlus2 className="h-4 w-4" /> Armado nuevo
            </button>
          </div>
        </header>

        {confirmNew && (
          <div role="alertdialog" aria-label="Empezar un armado nuevo" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
            <p className="text-sm text-amber-100">
              ¿Empezar un armado nuevo? Se van a sacar las {chosenCount + draft.extras.length + draft.custom.length} líneas que elegiste{draft.buildId ? " (lo guardado no se borra)" : ". Si lo querés seguir después, guardalo antes"}.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmNew(false)} className={BUTTON}>Cancelar</button>
              <button type="button" onClick={startNew} className="inline-flex h-9 items-center rounded-lg bg-amber-500 px-3 text-sm font-semibold text-surface-950 hover:bg-amber-400">Sí, empezar de nuevo</button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-surface-400">
            Nombre del armado
            <input value={draft.title} onChange={(e) => pc.setMeta({ title: e.target.value })} placeholder="Ej: PC gamer Juan" className={`${INPUT} w-56`} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-surface-400">
            Cliente (opcional)
            <input value={draft.client} onChange={(e) => pc.setMeta({ client: e.target.value })} placeholder="Nombre del cliente" className={`${INPUT} w-48`} />
          </label>
          <p className="ml-auto self-center text-xs text-surface-400">
            <span className="font-semibold text-white">{chosenCount}</span> de {PART_STEPS.length} piezas elegidas
          </p>
        </div>

        <div className="flex items-end gap-2 border-b border-surface-800">
        <ol className="m-0 flex min-w-0 flex-1 list-none gap-0.5 overflow-x-auto" aria-label="Pasos del armado">
          {ALL_STEPS.filter((s) => s !== "review").map((s: StepId, i) => {
            const chosen = s !== "extras" && s !== "review" ? draft.parts[s as PcStep] : null;
            const issues = chosen ? cs.filter((c) => marks(c, s as PcStep)) : [];
            const level = issues.length ? worst(issues) : "ok";
            const optional = s !== "extras" && s !== "review" && !chosen && optionalNote(s as PcStep, build);
            const done = Boolean(chosen) || (s === "extras" && draft.extras.length + draft.custom.length > 0);
            return (
              <li key={s} className="flex-shrink-0">
                <button
                  type="button"
                  onClick={() => go(s)}
                  aria-current={step === s ? "step" : undefined}
                  title={done && level !== "ok" ? `${level === "bad" ? "No es compatible" : "Para revisar"}: ${issues.filter((c) => c.level !== "ok").map((c) => c.text).join(" ")}` : undefined}
                  className={`-mb-px flex h-10 items-center gap-1.5 border-b-2 px-3 text-left text-[13px] transition-colors ${step === s ? "border-brand-500 text-white" : "border-transparent text-surface-400 hover:text-white"}`}
                >
                  {done && level === "ok" ? <Check className="h-3.5 w-3.5 text-surface-500" /> : <span className="font-mono text-[11px] text-surface-600">{i + 1}</span>}
                  <span className="whitespace-nowrap">{LABEL[s]}</span>
                  {optional && <span className="text-[11px] text-surface-600">· opcional</span>}
                  {done && level !== "ok" && <span className={`h-1.5 w-1.5 rounded-full ${DOT[level]}`} aria-hidden />}
                </button>
              </li>
            );
          })}
        </ol>
          <button
            type="button"
            onClick={() => go("review")}
            aria-current={step === "review" ? "step" : undefined}
            className={`mb-1.5 inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors ${
              step === "review" ? "bg-brand-600 text-white" : "border border-brand-500/60 text-brand-200 hover:bg-brand-600 hover:text-white"
            }`}
          >
            <ClipboardList className="h-4 w-4" /> Ver resumen
          </button>
        </div>

        {notice && (
          <p role="status" className={`text-sm ${notice.ok ? "text-surface-300" : "text-amber-300"}`}>
            {notice.text} {notice.href && <Link href={notice.href} className="font-semibold underline underline-offset-2">{notice.link}</Link>}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-5">
            {AUTO_BUILD_ON && step !== "extras" && step !== "review" && Object.keys(draft.parts).length < PART_STEPS.length && (
              <AutoBuildPanel build={build} qty={qty} onApply={(parts, message) => { pc.chooseMany(parts); setNotice({ ok: !/no alcanza|No hay|sale más/.test(message), text: message }); go("review"); }} />
            )}
            {step === "extras" ? (
              <ExtrasStep extras={draft.extras} custom={draft.custom} onAdd={pc.addExtra} onQty={pc.setExtraQty} onRemove={pc.removeExtra} onAddCustom={pc.addCustom} onRemoveCustom={pc.removeCustom} />
            ) : step === "review" ? (
              <ReviewStep parts={draft.parts} offers={offers} extras={draft.extras} custom={custom} missing={PART_STEPS.filter((s) => !draft.parts[s]).map((s) => ({ step: s, optional: Boolean(optionalNote(s, build)) }))} onOffer={pc.setOffer} onQty={pc.setQty} onRemove={pc.remove} onRemoveExtra={pc.removeExtra} onRemoveCustom={pc.removeCustom} onGo={go} />
            ) : (
              <PartsStep
                step={step}
                build={build}
                qty={qty}
                chosen={draft.parts[step]}
                onChoose={(part, offer) => { pc.choose(step, part, offer); if (!offer) next(step); }}
                onRemove={() => pc.remove(step)}
                onSkip={() => next(step)}
              />
            )}
            <div className="flex flex-wrap justify-between gap-2 border-t border-surface-800 pt-4">
              <button type="button" disabled={step === ALL_STEPS[0]} onClick={() => go(ALL_STEPS[ALL_STEPS.indexOf(step) - 1])} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-surface-700 px-4 text-sm font-semibold text-surface-200 hover:border-surface-500 disabled:opacity-40">
                <ArrowLeft className="h-4 w-4" /> {step === ALL_STEPS[0] ? "Anterior" : LABEL[ALL_STEPS[ALL_STEPS.indexOf(step) - 1]]}
              </button>
              {step !== "review" && (
                <button type="button" onClick={() => next(step)} className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold text-white ${ALL_STEPS[ALL_STEPS.indexOf(step) + 1] === "review" ? "bg-brand-600 hover:bg-brand-500" : "border border-surface-600 hover:border-surface-400"}`}>
                  {ALL_STEPS[ALL_STEPS.indexOf(step) + 1] === "review" ? "Ver resumen" : `Siguiente: ${LABEL[ALL_STEPS[ALL_STEPS.indexOf(step) + 1]]}`} <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <BuildSummary
            build={build}
            qty={qty}
            parts={draft.parts}
            offers={offers}
            extras={draft.extras}
            custom={custom}
            totals={totals}
            split={draft.split}
            onSplit={(s) => pc.setMeta({ split: s })}
            onGo={go}
            onRemove={pc.remove}
            onQuote={(margin) => void createQuote(margin)}
            canSetMargin={manager}
            onCart={addToCart}
            busy={busy}
            labor={labor}
            laborOn={draft.labor}
            onLabor={(on) => pc.setMeta({ labor: on })}
          />
        </div>
      </div>
      {pdfQuote && (
        <QuotePdfPreview quote={pdfQuote} onClose={() => setPdfQuote(null)} onOpen={() => router.push(`/presupuestos?id=${pdfQuote.id}`)} />
      )}
      {showBuilds && (
        <BuildsDialog
          currentId={draft.buildId}
          manager={manager}
          onOpen={(id, asTemplate) => void open(id, asTemplate)}
          onClose={() => setShowBuilds(false)}
          onSettings={setSettings}
        />
      )}
    </div>
  );
}
