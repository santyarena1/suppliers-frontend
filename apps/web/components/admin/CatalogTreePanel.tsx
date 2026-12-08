"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, Check, Loader2, Play, RefreshCw, X } from "lucide-react";
import { catalogTreeAdminApi, type CatalogGapRow, type CatalogTreeSummary } from "@/lib/api";
import { providerLabel } from "@/components/ProviderBadge";
import { proxyImg } from "@/lib/format";

const KIND_LABEL: Record<string, string> = {
  photo: "Foto",
  description: "Descripción",
  category: "Categoría",
  specs: "Ficha técnica",
};
const VIA_LABEL: Record<string, string> = {
  acustock: "AcuStock",
  translation: "Traducción del distribuidor",
  shared: "Traducción de otro distribuidor",
  name: "Por el nombre",
  category: "Por la categoría",
  ai: "Agente",
  manual: "A mano",
  none: "Sin ubicar",
};
const STATUS: { key: string; label: string }[] = [
  { key: "PENDING", label: "Pendientes" },
  { key: "REVIEW", label: "Para revisar" },
  { key: "SKIPPED", label: "Descartados" },
  { key: "DONE", label: "Completos" },
];
const PAGE = 50;

type TreeNodeOpt = { code: string; path: string[] };

export default function CatalogTreePanel({ showToast }: { showToast: (msg: string, ok?: boolean) => void }) {
  const [summary, setSummary] = useState<CatalogTreeSummary | null>(null);
  const [nodes, setNodes] = useState<TreeNodeOpt[]>([]);
  const [rows, setRows] = useState<CatalogGapRow[]>([]);
  const [status, setStatus] = useState("PENDING");
  const [kind, setKind] = useState("");
  const [skip, setSkip] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [budget, setBudget] = useState("");

  const pathOf = useMemo(() => new Map(nodes.map((n) => [n.code, n.path.join(" › ")])), [nodes]);
  const leafOptions = useMemo(
    () => nodes.filter((n) => !nodes.some((m) => m.code !== n.code && m.code.startsWith(n.code + "."))).sort((a, b) => a.path.join().localeCompare(b.path.join(), "es")),
    [nodes]
  );

  const loadSummary = useCallback(async () => {
    const { data } = await catalogTreeAdminApi.summary();
    setSummary(data);
    setBudget((b) => b || String(data.agent.weeklyBudgetUsd));
  }, []);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await catalogTreeAdminApi.gaps({ status, kind: kind || undefined, take: PAGE, skip });
      setRows(data);
    } finally {
      setLoading(false);
    }
  }, [status, kind, skip]);

  useEffect(() => {
    void loadSummary();
    void catalogTreeAdminApi.nodes().then(({ data }) => setNodes(data.nodes));
  }, [loadSummary]);
  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  async function act(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try {
      await fn();
      showToast(ok);
      await Promise.all([loadRows(), loadSummary()]);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo", false);
    } finally {
      setBusy(null);
    }
  }

  const s = summary;
  const totalActive = s ? Object.values(s.classification).reduce((a, b) => a + b, 0) : 0;
  const placed = s ? totalActive - (s.classification.none ?? 0) : 0;

  return (
    <div className="space-y-5">
      <p className="text-sm text-surface-400 max-w-3xl">
        El árbol de NODO es la categoría que ve el comercio. La del distribuidor no se toca: un distribuidor o una marca sigue
        viendo la suya. Acá ves qué le falta a cada producto activo y lo que completa el agente.
      </p>

      {/* Resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Ubicados en el árbol" value={s ? `${placed.toLocaleString("es-AR")} de ${totalActive.toLocaleString("es-AR")}` : "…"} sub={s && totalActive ? `${Math.round((100 * placed) / totalActive)} %` : undefined} />
        <Stat label="Con algo pendiente" value={s ? (s.byStatus.PENDING ?? 0).toLocaleString("es-AR") : "…"} warn />
        <Stat label="Para revisar" value={s ? (s.byStatus.REVIEW ?? 0).toLocaleString("es-AR") : "…"} />
        <Stat label="Completos" value={s ? (s.byStatus.DONE ?? 0).toLocaleString("es-AR") : "…"} />
      </div>

      {s && (
        <div className="grid lg:grid-cols-2 gap-3">
          <Box title="Qué falta">
            <div className="flex flex-wrap gap-2">
              {Object.entries(KIND_LABEL).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setStatus("PENDING"); setKind(kind === k ? "" : k); setSkip(0); }}
                  className={`px-3 py-1.5 rounded-lg border text-xs ${kind === k ? "border-brand-500 bg-brand-600/20 text-brand-200" : "border-surface-700 text-surface-300 hover:border-surface-500"}`}
                >
                  {l}: <b>{(s.missing[k] ?? 0).toLocaleString("es-AR")}</b>
                </button>
              ))}
            </div>
          </Box>
          <Box title="Cómo se ubicaron">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-surface-300">
              {Object.entries(s.classification)
                .sort((a, b) => b[1] - a[1])
                .map(([via, n]) => (
                  <span key={via}>
                    {VIA_LABEL[via] ?? via}: <b className="text-surface-100">{n.toLocaleString("es-AR")}</b>
                  </span>
                ))}
            </div>
          </Box>
        </div>
      )}

      {/* Agente */}
      {s && (
        <Box title="Agente que completa el catálogo" icon={<Bot className="w-4 h-4 text-brand-400" />}>
          <p className="text-xs text-surface-400 mb-3">
            Corre los domingos 7:30. Completa descripción, ficha técnica y categoría por prioridad (lo que más comercios ven, con
            stock y lo del armador). Lo que está seguro se aplica solo; lo dudoso queda en «Para revisar». Las fotos las sigue buscando
            la carga de imágenes.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-surface-200">
              <input
                type="checkbox"
                checked={s.agent.enabled}
                onChange={(e) => act("enabled", () => catalogTreeAdminApi.saveSettings({ enabled: e.target.checked }), e.target.checked ? "Agente semanal prendido" : "Agente semanal apagado")}
              />
              Semanal prendido
            </label>
            <label className="flex items-center gap-2 text-sm text-surface-200">
              Tope por semana USD
              <input
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                inputMode="decimal"
                className="w-20 px-2 py-1 rounded-md bg-surface-900 border border-surface-700 text-surface-100"
              />
            </label>
            <button
              type="button"
              disabled={busy === "budget"}
              onClick={() => act("budget", () => catalogTreeAdminApi.saveSettings({ weeklyBudgetUsd: Number(budget.replace(",", ".")) }), "Tope guardado")}
              className="px-3 py-1.5 rounded-md border border-surface-700 text-xs text-surface-200 hover:border-surface-500"
            >
              Guardar tope
            </button>
            <button
              type="button"
              disabled={busy === "run"}
              onClick={() =>
                act("run", async () => {
                  const { data } = await catalogTreeAdminApi.runAgent({ budgetUsd: Number(budget.replace(",", ".")) || undefined });
                  if (!data.started) throw new Error(data.reason === "already_running" ? "Ya está corriendo" : data.reason === "no_key" ? "Falta la clave de OpenAI" : "No arrancó");
                }, "El agente arrancó")
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold"
            >
              {busy === "run" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />} Correr ahora
            </button>
            <button
              type="button"
              disabled={busy === "refresh"}
              onClick={() => act("refresh", () => catalogTreeAdminApi.refresh(), "Recalculando: tarda un par de minutos")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-surface-700 text-xs text-surface-200 hover:border-surface-500"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Recalcular árbol y cola
            </button>
          </div>
          {s.runs.length > 0 && (
            <ul className="mt-4 space-y-1.5 text-xs">
              {s.runs.slice(0, 5).map((r) => (
                <li key={r.id} className="text-surface-300">
                  <span className="text-surface-500">{new Date(r.startedAt).toLocaleString("es-AR")} · {r.kind === "weekly" ? "semanal" : r.kind === "manual" ? "a mano" : r.kind}</span>{" "}
                  {r.status === "RUNNING" ? "corriendo…" : r.status === "FAILED" ? `falló: ${r.error ?? ""}` : r.summary}
                </li>
              ))}
            </ul>
          )}
        </Box>
      )}

      {/* Cola */}
      <Box title="Productos">
        <div className="flex flex-wrap gap-2 mb-3">
          {STATUS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => { setStatus(t.key); setSkip(0); }}
              className={`px-3 py-1.5 rounded-lg text-xs border ${status === t.key ? "border-brand-500 bg-brand-600/20 text-brand-200" : "border-surface-700 text-surface-400"}`}
            >
              {t.label} {s ? `(${(s.byStatus[t.key] ?? 0).toLocaleString("es-AR")})` : ""}
            </button>
          ))}
          {kind && (
            <button type="button" onClick={() => setKind("")} className="px-3 py-1.5 rounded-lg text-xs border border-surface-700 text-surface-300">
              Falta: {KIND_LABEL[kind]} <X className="inline w-3 h-3" />
            </button>
          )}
        </div>

        {loading ? (
          <div className="py-10 text-center text-surface-500"><Loader2 className="w-5 h-5 animate-spin inline" /></div>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-surface-500">No hay productos acá.</p>
        ) : (
          <ul className="divide-y divide-surface-800">
            {rows.map((g) => {
              const key = `${g.provider}|${g.externalId}`;
              return (
                <li key={g.id} className="py-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <a
                      href={`/product/${encodeURIComponent(g.provider)}/${encodeURIComponent(g.externalId)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm text-surface-100 hover:text-brand-300 font-medium flex-1 min-w-[240px]"
                    >
                      {g.name}
                    </a>
                    <span className="text-xs text-surface-500">{providerLabel(g.provider)}{g.brand ? ` · ${g.brand}` : ""} · prioridad {g.priority}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-surface-400">{g.treeCode ? pathOf.get(g.treeCode) ?? g.treeCode : "Sin categoría"}</span>
                    {g.missing.map((m) => (
                      <span key={m} className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300">
                        {KIND_LABEL[m] ?? m}
                        {m === "specs" && g.missingSpecs.length ? `: ${g.missingSpecs.join(", ")}` : ""}
                      </span>
                    ))}
                    <select
                      value=""
                      onChange={(e) => e.target.value && act(key + ":cat", () => catalogTreeAdminApi.setCategory(g.provider, g.externalId, e.target.value), "Categoría guardada")}
                      className="ml-auto max-w-[260px] px-2 py-1 rounded-md bg-surface-900 border border-surface-700 text-surface-300"
                    >
                      <option value="">Cambiar categoría…</option>
                      {leafOptions.map((n) => (
                        <option key={n.code} value={n.code}>{n.path.join(" › ")}</option>
                      ))}
                    </select>
                    {status !== "SKIPPED" && (
                      <button
                        type="button"
                        disabled={busy === key}
                        onClick={() => act(key, () => catalogTreeAdminApi.setGapStatus(g.provider, g.externalId, "SKIPPED"), "Descartado")}
                        className="px-2 py-1 rounded-md border border-surface-700 text-surface-400 hover:text-surface-200"
                      >
                        Descartar
                      </button>
                    )}
                    {status === "SKIPPED" && (
                      <button
                        type="button"
                        onClick={() => act(key, () => catalogTreeAdminApi.setGapStatus(g.provider, g.externalId, "PENDING"), "Vuelve a la cola")}
                        className="px-2 py-1 rounded-md border border-surface-700 text-surface-400 hover:text-surface-200"
                      >
                        Volver a la cola
                      </button>
                    )}
                  </div>
                  {g.status === "REVIEW" && g.proposal && (
                    <div className="rounded-lg border border-surface-700 bg-surface-900/60 p-3 text-xs space-y-2">
                      <div className="text-surface-400">
                        Propuesta del agente{g.proposal.confidence != null ? ` · confianza ${Math.round(g.proposal.confidence * 100)} %` : ""}
                      </div>
                      {g.proposal.treeCode && <div className="text-surface-200">Categoría: {pathOf.get(g.proposal.treeCode) ?? g.proposal.treeCode}</div>}
                      {g.proposal.description && <p className="text-surface-300 whitespace-pre-line line-clamp-6">{g.proposal.description}</p>}
                      {!!g.proposal.images?.length && (
                        <div className="flex gap-2">
                          {g.proposal.images.slice(0, 3).map((u) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={u} src={proxyImg(u)} alt="" className="w-20 h-20 object-contain rounded bg-white" />
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy === key + ":ok"}
                          onClick={() => act(key + ":ok", () => catalogTreeAdminApi.approve(g.provider, g.externalId, {
                            treeCode: g.proposal?.treeCode,
                            description: g.proposal?.description,
                            images: g.proposal?.images,
                          }).then(() => catalogTreeAdminApi.setGapStatus(g.provider, g.externalId, "PENDING")), "Aprobado")}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> Aprobar
                        </button>
                        <button
                          type="button"
                          onClick={() => act(key, () => catalogTreeAdminApi.setGapStatus(g.provider, g.externalId, "SKIPPED"), "Descartado")}
                          className="px-2.5 py-1 rounded-md border border-surface-700 text-surface-300"
                        >
                          Descartar
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex justify-between mt-3 text-xs">
          <button type="button" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - PAGE))} className="px-3 py-1.5 rounded-md border border-surface-700 text-surface-300 disabled:opacity-40">
            Anteriores
          </button>
          <button type="button" disabled={rows.length < PAGE} onClick={() => setSkip(skip + PAGE)} className="px-3 py-1.5 rounded-md border border-surface-700 text-surface-300 disabled:opacity-40">
            Siguientes
          </button>
        </div>
      </Box>
    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-surface-800 bg-surface-900/60 p-4">
      <div className="text-xs text-surface-400">{label}</div>
      <div className={`text-xl font-semibold mt-1 ${warn ? "text-amber-300" : "text-surface-100"}`}>{value}</div>
      {sub && <div className="text-xs text-surface-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function Box({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-surface-800 bg-surface-900/40 p-4">
      <h3 className="text-sm font-semibold text-surface-100 mb-3 flex items-center gap-2">{icon}{title}</h3>
      {children}
    </section>
  );
}
