"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, FileText, Loader2, PlayCircle, Search, Truck } from "lucide-react";
import type { ProductDTO } from "@/lib/api";
import {
  CM_PROVIDER,
  cmCatalogApi,
  loadNodoCoolerMaster,
  matchNodo,
  type CmAvailability,
  type CmCatalog,
  type CmDistributorId,
  type CmProduct,
} from "@/lib/cm-catalog";
import { formatUSD, parsePrice, proxyImg } from "@/lib/format";

const DISTS: { id: CmDistributorId; name: string }[] = [
  { id: "air", name: "Air" },
  { id: "elit", name: "Elit" },
  { id: "nb", name: "New Bytes" },
];

type Filter = "stock" | "incoming" | "new";
const FILTER_LABEL: Record<Filter, string> = { stock: "Con stock", incoming: "En tránsito", new: "Nuevos" };

/** "2026-12-11" → "11/12". */
function dm(iso?: string): string {
  if (!iso) return "";
  const [, m, d] = iso.split("-");
  return d && m ? `${d}/${m}` : iso;
}

function stockQty(a?: CmAvailability): number {
  if (!a?.stock) return 0;
  if (a.stock.startsWith("+")) return 51;
  return Number(a.stock) || 0;
}

function hasStock(p: CmProduct, dist: CmDistributorId | "all") {
  const ids = dist === "all" ? DISTS.map((d) => d.id) : [dist];
  return ids.some((id) => stockQty(p.availability[id]) > 0);
}

function isIncoming(p: CmProduct, dist: CmDistributorId | "all") {
  const ids = dist === "all" ? DISTS.map((d) => d.id) : [dist];
  return ids.some((id) => p.availability[id]?.incoming);
}

function errMsg(err: unknown) {
  const status = (err as { response?: { status?: number } })?.response?.status;
  return status === 403 ? "Este catálogo no está disponible para tu organización." : "No se pudo cargar el catálogo.";
}

export default function CoolerMasterPage() {
  const [catalog, setCatalog] = useState<CmCatalog | null>(null);
  const [nodo, setNodo] = useState<ProductDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [dist, setDist] = useState<CmDistributorId | "all">("all");
  const [filters, setFilters] = useState<Filter[]>([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    cmCatalogApi
      .get()
      .then((res) => setCatalog(res.data))
      .catch((err) => setError(errMsg(err)));
    loadNodoCoolerMaster()
      .then(setNodo)
      .catch(() => setNodo([]));
  }, []);

  const toggle = (f: Filter) => setFilters((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));

  const visible = useMemo(() => {
    if (!catalog) return [];
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return catalog.products.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (filters.includes("stock") && !hasStock(p, dist)) return false;
      if (filters.includes("incoming") && !isIncoming(p, dist)) return false;
      if (filters.includes("new") && !p.isNew) return false;
      if (words.length) {
        const hay = `${p.model} ${p.pn} ${p.subtitle ?? ""} ${p.family ?? ""} ${p.group ?? ""}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }, [catalog, category, dist, filters, q]);

  /** Agrupado como el catálogo: categoría y, adentro, grupo (Compactos, Fuentes Gold…). */
  const sections = useMemo(() => {
    const out: { key: string; category: string; group?: string; items: CmProduct[] }[] = [];
    for (const p of visible) {
      const key = `${p.category}|${p.group ?? ""}`;
      let s = out.find((x) => x.key === key);
      if (!s) out.push((s = { key, category: p.category, group: p.group, items: [] }));
      s.items.push(p);
    }
    return out;
  }, [visible]);

  const matched = useMemo(() => {
    if (!catalog || !nodo) return 0;
    return catalog.products.filter((p) => DISTS.some((d) => matchNodo(nodo, p.pn, CM_PROVIDER[d.id]))).length;
  }, [catalog, nodo]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface-950">
      <header className="flex-shrink-0 border-b border-surface-800 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-300">Prueba · catálogo de marca</p>
            <h1 className="text-base font-semibold text-white sm:text-lg">Cooler Master Argentina</h1>
            {catalog && (
              <p className="mt-0.5 text-xs text-surface-400">
                Edición {dm(catalog.edition)} · stock informado:{" "}
                {catalog.distributors.map((d) => `${d.name} ${dm(d.stockAsOf)}`).join(", ")}
              </p>
            )}
          </div>
          <p className="max-w-sm text-right text-[11px] leading-snug text-surface-500">
            Descripción, stock informado e ingresos: catálogo de Cooler Master. Foto y precio de hoy: NODO.
            {nodo && catalog ? ` ${matched} de ${catalog.products.length} productos encontrados en tus distribuidores.` : ""}
          </p>
        </div>
      </header>

      {error ? (
        <p className="m-6 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>
      ) : !catalog ? (
        <div className="flex flex-1 items-center justify-center text-surface-400">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="sticky top-0 z-10 space-y-2.5 border-b border-surface-800 bg-surface-950/95 px-4 py-3 backdrop-blur sm:px-6">
            <div className="flex flex-wrap gap-1.5">
              {["all", ...catalog.categories].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  aria-pressed={category === c}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    category === c ? "border-brand-500/60 bg-brand-500/15 text-brand-200" : "border-surface-700 text-surface-300 hover:text-white"
                  }`}
                >
                  {c === "all" ? "Todo" : c}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-surface-500" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Modelo o código (Elite 302, MPE-6501…)"
                  aria-label="Buscar en el catálogo"
                  className="w-full rounded-lg border border-surface-700 bg-surface-800 py-1.5 pl-8 pr-3 text-xs text-white placeholder-surface-500 focus:border-brand-500 focus:outline-none"
                />
              </label>
              <select
                value={dist}
                onChange={(e) => setDist(e.target.value as CmDistributorId | "all")}
                aria-label="Distribuidor"
                className="rounded-lg border border-surface-700 bg-surface-800 px-2.5 py-1.5 text-xs text-white focus:border-brand-500 focus:outline-none"
              >
                <option value="all">Todos los distribuidores</option>
                {DISTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => toggle(f)}
                  aria-pressed={filters.includes(f)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    filters.includes(f) ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200" : "border-surface-700 text-surface-300 hover:text-white"
                  }`}
                >
                  {FILTER_LABEL[f]}
                </button>
              ))}
              <span className="ml-auto text-xs text-surface-500">{visible.length} productos</span>
            </div>
          </div>

          <div className="space-y-6 px-4 py-4 sm:px-6">
            {sections.length === 0 && <p className="py-10 text-center text-sm text-surface-400">Nada coincide con esos filtros.</p>}
            {sections.map((s) => (
              <section key={s.key}>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-surface-400">
                  {s.category}
                  {s.group && <span className="text-surface-500"> · {s.group}</span>}
                </h2>
                <ul className="space-y-2">
                  {s.items.map((p) => (
                    <ProductRow
                      key={p.pn}
                      product={p}
                      nodo={nodo}
                      open={open === p.pn}
                      onToggle={() => setOpen((cur) => (cur === p.pn ? null : p.pn))}
                    />
                  ))}
                </ul>
              </section>
            ))}
            <p className="pb-6 text-center text-[11px] leading-relaxed text-surface-500">
              El stock y los ingresos son los que informa el catálogo de Cooler Master en cada corte; confirmá con el distribuidor antes de vender.
              Las fechas de llegada son estimadas.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function ProductRow({ product: p, nodo, open, onToggle }: { product: CmProduct; nodo: ProductDTO[] | null; open: boolean; onToggle: () => void }) {
  const matches = DISTS.map((d) => ({ dist: d, item: nodo ? matchNodo(nodo, p.pn, CM_PROVIDER[d.id]) : null }));
  const image = matches.find((m) => m.item?.imageUrl)?.item?.imageUrl ?? null;
  const [imgErr, setImgErr] = useState(false);

  return (
    <li className="rounded-xl border border-surface-800 bg-surface-900/60">
      <div className="flex flex-col gap-3 p-3 md:flex-row md:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white">
            {image && !imgErr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={proxyImg(image)} alt="" className="h-full w-full object-contain" onError={() => setImgErr(true)} />
            ) : (
              <span className="px-1 text-center text-[9px] font-semibold uppercase text-surface-500">Sin foto</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-white">
              {p.model}
              {p.isNew && <span className="rounded-full bg-brand-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-brand-200">Nuevo</span>}
              {p.subtitle && <span className="rounded-full bg-surface-800 px-1.5 py-0.5 text-[10px] font-medium text-surface-300">{p.subtitle}</span>}
            </p>
            <p className="font-mono text-[11px] text-surface-500">{p.pn}</p>
            {p.specs?.[0] && <p className="mt-0.5 line-clamp-1 text-xs text-surface-400">{p.specs[0]}</p>}
          </div>
        </div>

        <div className="grid flex-shrink-0 grid-cols-3 gap-1.5 md:w-[420px]">
          {matches.map(({ dist, item }) => (
            <DistCell key={dist.id} name={dist.name} availability={p.availability[dist.id]} item={item} />
          ))}
        </div>

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="inline-flex flex-shrink-0 items-center justify-center gap-1 rounded-lg border border-surface-700 px-3 py-1.5 text-xs font-semibold text-surface-200 hover:border-surface-500 hover:text-white"
        >
          {open ? "Cerrar" : "Ver ficha"}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {open && (
        <div className="grid gap-4 border-t border-surface-800 p-4 md:grid-cols-2">
          <div className="space-y-3">
            {p.description && <p className="text-sm leading-relaxed text-surface-200">{p.description}</p>}
            {p.specs && p.specs.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 text-xs text-surface-300">
                {p.specs.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {p.official && (
                <a href={p.official} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-surface-700 px-2.5 py-1.5 text-xs text-surface-200 hover:text-white">
                  Página oficial <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {p.sheet && (
                <a href={p.sheet} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-surface-700 px-2.5 py-1.5 text-xs text-surface-200 hover:text-white">
                  <FileText className="h-3 w-3" /> Ficha técnica
                </a>
              )}
              {p.video && (
                <a
                  href={`https://www.youtube.com/watch?v=${encodeURIComponent(p.video)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-surface-700 px-2.5 py-1.5 text-xs text-surface-200 hover:text-white"
                >
                  <PlayCircle className="h-3 w-3" /> Video
                </a>
              )}
            </div>
          </div>
          {p.technical && p.technical.length > 0 && (
            <dl className="divide-y divide-surface-800 rounded-lg border border-surface-800 text-xs">
              {p.technical.map((t) => (
                <div key={t.label} className="grid grid-cols-[40%_1fr] gap-2 px-3 py-1.5">
                  <dt className="text-surface-500">{t.label}</dt>
                  <dd className="text-surface-200">{t.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </li>
  );
}

function DistCell({ name, availability: a, item }: { name: string; availability?: CmAvailability; item: ProductDTO | null }) {
  // Como el catálogo original: más de 50 se muestra «+50», sin el número exacto.
  const raw = a?.stock ?? "—";
  const qty = Number(raw) > 50 ? "+50" : raw;
  const inStock = qty !== "—" && qty !== "0";
  const price = item ? parsePrice(item.finalPrice ?? item.price) : 0;
  const body = (
    <>
      <span className="block text-[10px] font-semibold uppercase tracking-wide text-surface-500">{name}</span>
      <span className={`block text-sm font-semibold ${inStock ? "text-emerald-300" : "text-surface-500"}`}>{qty === "—" ? "—" : `${qty} u.`}</span>
      {a?.incoming && (
        <span className="flex items-center gap-1 text-[10px] text-amber-300">
          <Truck className="h-3 w-3" />
          {a.estimatedAvailableDate ? `Llega ${dm(a.estimatedAvailableDate)}` : "En tránsito"}
        </span>
      )}
      {price > 0 && <span className="block text-[11px] font-medium text-white">{formatUSD(price)}</span>}
    </>
  );
  const cls = "block rounded-lg border px-2 py-1.5 text-left";
  return item ? (
    <Link
      href={`/product/${encodeURIComponent(item.provider)}/${encodeURIComponent(item.externalId)}`}
      title={`Ver en NODO: ${item.name}`}
      className={`${cls} border-surface-700 bg-surface-800/60 hover:border-brand-500/60`}
    >
      {body}
    </Link>
  ) : (
    <div className={`${cls} border-surface-800`}>{body}</div>
  );
}
