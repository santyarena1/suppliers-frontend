"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ExternalLink, FileText, Package, PlayCircle, Search, Truck, X } from "lucide-react";
import { assetUrl } from "@/lib/assets";
import type { BrandAvailabilityItem } from "@/lib/api";
import { STOCK_STATUS_CHIP, STOCK_STATUS_DOT, STOCK_STATUS_LABEL, bestStatus } from "@/lib/brand-stock";
import { formatReferencePrice } from "@/components/brands/BrandAvailability";
import { SURFACE } from "./Section";

type Filter = "stock" | "incoming" | "new";
const FILTER_LABEL: Record<Filter, string> = { stock: "Con stock hoy", incoming: "Con ingreso en camino", new: "Nuevos" };
const PAGE = 24;

/** La marca importó su catálogo: hay categorías o fichas para mostrar. */
export function hasCatalog(items: BrandAvailabilityItem[]) {
  return items.some((i) => i.category || i.details?.description);
}

const inStock = (i: BrandAvailabilityItem) => ["LOW", "MEDIUM", "HIGH"].includes(bestStatus(i));
const arriving = (i: BrandAvailabilityItem) =>
  i.state === "INCOMING" || Boolean(i.incomingAt && Date.parse(i.incomingAt) >= Date.now() - 86_400_000);

function arrivalLabel(iso: string | null) {
  if (!iso) return "Ingreso en camino";
  return `Ingreso estimado: ${new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "UTC" })}`;
}

/**
 * Catálogo de la marca dentro de su espacio: por categoría, con la ficha de cada
 * producto y el semáforo en cada distribuidor. Usa los colores de la marca
 * (las variables de NODO ya vienen teñidas por el espacio).
 */
export function BrandCatalog({ items, audience }: { items: BrandAvailabilityItem[]; audience: "client" | "public" }) {
  const categories = useMemo(() => [...new Set(items.map((i) => i.category).filter((c): c is string => Boolean(c)))], [items]);
  const [category, setCategory] = useState<string>("all");
  const [filters, setFilters] = useState<Filter[]>([]);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<BrandAvailabilityItem | null>(null);
  const client = audience === "client";

  const visible = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((i) => {
      if (category !== "all" && i.category !== category) return false;
      if (filters.includes("stock") && !inStock(i)) return false;
      if (filters.includes("incoming") && !arriving(i)) return false;
      if (filters.includes("new") && !i.isNew) return false;
      if (words.length) {
        const hay = `${i.name} ${i.partNumber ?? ""} ${i.groupName ?? ""}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }, [items, category, filters, q]);

  const groups = useMemo(() => {
    const out: { key: string; title: string; items: BrandAvailabilityItem[] }[] = [];
    for (const item of visible.slice(0, limit)) {
      const title = [category === "all" || !item.groupName ? item.category : null, item.groupName].filter(Boolean).join(" · ") || "Productos";
      let g = out.find((x) => x.title === title);
      if (!g) out.push((g = { key: title, title, items: [] }));
      g.items.push(item);
    }
    return out;
  }, [visible, limit, category]);

  const toggle = (f: Filter) => {
    setLimit(PAGE);
    setFilters((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {["all", ...categories].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCategory(c);
                setLimit(PAGE);
              }}
              aria-pressed={category === c}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                category === c ? "bg-brand-500 text-white" : "bg-surface-900 text-surface-300 ring-1 ring-white/[0.06] hover:text-white"
              }`}
            >
              {c === "all" ? "Todo" : c}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-surface-500" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Modelo o código"
              aria-label="Buscar en el catálogo"
              className="w-full rounded-lg bg-surface-900 py-2 pl-8 pr-3 text-sm text-white placeholder-surface-500 ring-1 ring-white/[0.06] focus:outline-none focus:ring-brand-500"
            />
          </label>
          {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => toggle(f)}
              aria-pressed={filters.includes(f)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                filters.includes(f) ? "bg-brand-500/20 text-brand-200 ring-1 ring-brand-500/50" : "text-surface-300 ring-1 ring-white/[0.06] hover:text-white"
              }`}
            >
              {FILTER_LABEL[f]}
            </button>
          ))}
          <span className="ml-auto text-xs tabular-nums text-surface-500">{visible.length} productos</span>
        </div>
        <StockLegend client={client} />
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-surface-400">Nada coincide con esos filtros.</p>
      ) : (
        groups.map((g) => (
          <section key={g.key}>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-brand-300">{g.title}</h3>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {g.items.map((item) => (
                <ProductCard key={item.id} item={item} client={client} onOpen={() => setOpen(item)} />
              ))}
            </ul>
          </section>
        ))
      )}

      {visible.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((n) => n + PAGE * 2)}
          className="self-center rounded-lg px-4 py-2 text-sm font-semibold text-brand-300 ring-1 ring-brand-500/40 hover:bg-brand-500/10"
        >
          Ver más ({visible.length - limit})
        </button>
      )}

      {open && <ProductSheet item={open} client={client} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ProductImage({ item, className }: { item: BrandAvailabilityItem; className: string }) {
  const [err, setErr] = useState(false);
  return item.imageUrl && !err ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={assetUrl(item.imageUrl)} alt={item.name} className={className} onError={() => setErr(true)} />
  ) : (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
      <Package className="h-8 w-8 text-brand-300/70" />
      {item.partNumber && <span className="font-mono text-[10px] text-surface-500">{item.partNumber}</span>}
    </div>
  );
}

/** Qué quiere decir cada color, arriba del catálogo. */
function StockLegend({ client }: { client: boolean }) {
  return (
    <div className={`${SURFACE} flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-xs text-surface-300`}>
      <span className="font-semibold text-white">Stock en cada distribuidor:</span>
      {(["HIGH", "MEDIUM", "LOW", "NONE", "UNKNOWN"] as const).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${STOCK_STATUS_DOT[s]}`} />
          {STOCK_STATUS_LABEL[s]}
        </span>
      ))}
      {client && (
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded bg-brand-500/20 px-1 text-[10px] font-bold text-brand-200">TUYO</span>
          distribuidor con el que trabajás
        </span>
      )}
    </div>
  );
}

/** Cada distribuidor en su renglón, con el estado escrito (no solo un color). */
function Distributors({ item, client }: { item: BrandAvailabilityItem; client: boolean }) {
  if (item.distributors.length === 0) {
    return <p className="rounded-lg bg-surface-950/60 px-2.5 py-2 text-xs text-surface-500">Todavía no está en ningún distribuidor.</p>;
  }
  return (
    <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-lg bg-surface-950/60">
      {item.distributors.map((d) => (
        <li key={d.provider} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={`truncate ${d.yours ? "font-semibold text-white" : "text-surface-300"}`}>{d.label}</span>
            {client && d.yours && <span className="rounded bg-brand-500/20 px-1 text-[9px] font-bold text-brand-200">TUYO</span>}
          </span>
          <span className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${STOCK_STATUS_CHIP[d.status]}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${STOCK_STATUS_DOT[d.status]}`} />
            {STOCK_STATUS_LABEL[d.status]}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ProductCard({ item, client, onOpen }: { item: BrandAvailabilityItem; client: boolean; onOpen: () => void }) {
  const price = formatReferencePrice(item.referencePrice, item.currency);
  return (
    <li className={`${SURFACE} group flex flex-col overflow-hidden transition-shadow hover:ring-brand-500/60`}>
      <button
        type="button"
        onClick={onOpen}
        className={`relative h-44 w-full flex-shrink-0 overflow-hidden ${item.imageUrl ? "bg-white" : "bg-gradient-to-br from-brand-500/20 via-surface-900 to-surface-900"}`}
        aria-label={`Ver ficha de ${item.name}`}
      >
        <ProductImage item={item} className="absolute inset-0 h-full w-full object-contain p-4 transition-transform group-hover:scale-[1.04]" />
        <span className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
          {item.isNew && <span className="rounded bg-brand-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Nuevo</span>}
        </span>
      </button>
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        <div className="min-w-0">
          <button type="button" onClick={onOpen} className="line-clamp-2 min-h-[2.5rem] text-left text-sm font-semibold leading-5 text-white hover:text-brand-200">
            {item.name}
          </button>
          {item.partNumber && <p className="mt-0.5 font-mono text-[11px] text-surface-500">Código {item.partNumber}</p>}
          {item.details?.specs?.[0] && <p className="mt-1.5 line-clamp-2 min-h-[2rem] text-xs text-surface-400">{item.details.specs[0]}</p>}
        </div>
        {arriving(item) && (
          <p className="flex items-center gap-1.5 rounded-lg bg-brand-500/10 px-2.5 py-1.5 text-xs text-brand-100">
            <Truck className="h-3.5 w-3.5 flex-shrink-0 text-brand-300" />
            {arrivalLabel(item.incomingAt)}
          </p>
        )}
        <div className="mt-auto flex flex-col gap-3">
          <Distributors item={item} client={client} />
          {price && (
            <p className="text-xs text-surface-400">
              Precio sugerido <span className="font-semibold text-white">{price}</span>
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onOpen} className="rounded-lg px-2.5 py-2 text-xs font-semibold text-surface-200 ring-1 ring-white/[0.08] hover:text-white">
              Ver ficha
            </button>
            {client && item.state !== "DISCONTINUED" ? (
              <Link
                href={`/search?q=${encodeURIComponent(item.partNumber || item.name)}`}
                title="Busca este producto en tus distribuidores, con tu precio"
                className="rounded-lg bg-brand-500 px-2.5 py-2 text-center text-xs font-semibold text-white hover:bg-brand-400"
              >
                Ver precios
              </Link>
            ) : (
              <span />
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Ficha completa en un panel: va por portal y hereda las variables de color de la marca. */
function ProductSheet({ item, client, onClose }: { item: BrandAvailabilityItem; client: boolean; onClose: () => void }) {
  const [themeVars, setThemeVars] = useState<React.CSSProperties>({});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // El portal sale del espacio de la marca: copia sus colores y tipografía.
    const space = document.querySelector<HTMLElement>("[data-brand-space]");
    if (space) {
      const vars: Record<string, string> = {};
      for (const prop of Array.from(space.style)) if (prop.startsWith("--")) vars[prop] = space.style.getPropertyValue(prop);
      setThemeVars({ ...(vars as React.CSSProperties), fontFamily: space.style.fontFamily || undefined });
    }
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const d = item.details ?? {};
  const price = formatReferencePrice(item.referencePrice, item.currency);
  const themed = Boolean(document.querySelector("[data-brand-space].brand-space-themed"));

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        onClick={(e) => e.stopPropagation()}
        style={themeVars}
        className={`flex h-full w-full max-w-2xl flex-col overflow-hidden bg-surface-950 text-white shadow-2xl ${themed ? "brand-space-themed" : ""}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-5 py-4">
          <div className="min-w-0">
            {(item.category || item.groupName) && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-300">
                {[item.category, item.groupName].filter(Boolean).join(" · ")}
              </p>
            )}
            <h3 className="mt-1 text-lg font-semibold text-white">{item.name}</h3>
            {item.partNumber && <p className="font-mono text-xs text-surface-500">{item.partNumber}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-md p-1.5 text-surface-400 hover:bg-white/[0.05] hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {item.imageUrl && (
            <div className="relative h-64 bg-white sm:h-72">
              <ProductImage item={item} className="absolute inset-0 h-full w-full object-contain p-6" />
            </div>
          )}
          <div className="space-y-6 px-5 py-5">
            <div className="flex flex-wrap items-center gap-2">
              {item.isNew && <span className="rounded bg-brand-500 px-2 py-0.5 text-xs font-bold uppercase text-white">Nuevo</span>}
              {arriving(item) && (
                <span className="inline-flex items-center gap-1 rounded bg-brand-500/15 px-2 py-0.5 text-xs font-semibold text-brand-200">
                  <Truck className="h-3.5 w-3.5" /> {arrivalLabel(item.incomingAt)}
                </span>
              )}
              {price && <span className="text-sm font-semibold text-white">Precio sugerido {price}</span>}
            </div>

            {d.description && <p className="text-sm leading-relaxed text-surface-200">{d.description}</p>}
            {d.specs && d.specs.length > 0 && (
              <ul className="space-y-1.5">
                {d.specs.map((s) => (
                  <li key={s} className="flex gap-2 text-sm text-surface-300">
                    <span className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-brand-500" />
                    {s}
                  </li>
                ))}
              </ul>
            )}

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-surface-400">Stock en distribuidores</h4>
              <ul className="grid gap-2 sm:grid-cols-2">
                {item.distributors.map((dist) => (
                  <li key={dist.provider} className={`${SURFACE} flex items-center justify-between px-3 py-2`}>
                    <span className={`text-sm ${dist.yours ? "font-semibold text-white" : "text-surface-200"}`}>{dist.label}</span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-surface-300">
                      <span className={`h-2.5 w-2.5 rounded-full ${STOCK_STATUS_DOT[dist.status]}`} />
                      {STOCK_STATUS_LABEL[dist.status]}
                    </span>
                  </li>
                ))}
                {item.distributors.length === 0 && <li className="text-sm text-surface-500">Sin distribuidores vinculados.</li>}
              </ul>
            </div>

            {d.technical && d.technical.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-surface-400">Especificaciones</h4>
                <dl className={`${SURFACE} divide-y divide-white/[0.06] text-sm`}>
                  {d.technical.map((t) => (
                    <div key={t.label} className="grid grid-cols-[42%_1fr] gap-3 px-3.5 py-2">
                      <dt className="text-surface-400">{t.label}</dt>
                      <dd className="text-surface-100">{t.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {(d.officialUrl || d.sheetUrl || d.videoId) && (
              <div className="flex flex-wrap gap-2">
                {d.officialUrl && (
                  <a href={d.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-surface-200 ring-1 ring-white/[0.06] hover:text-white">
                    Página oficial <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                {d.sheetUrl && (
                  <a href={d.sheetUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-surface-200 ring-1 ring-white/[0.06] hover:text-white">
                    <FileText className="h-3.5 w-3.5" /> Ficha técnica
                  </a>
                )}
                {d.videoId && (
                  <a
                    href={`https://www.youtube.com/watch?v=${encodeURIComponent(d.videoId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-surface-200 ring-1 ring-white/[0.06] hover:text-white"
                  >
                    <PlayCircle className="h-3.5 w-3.5" /> Video
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
        {client && item.state !== "DISCONTINUED" && (
          <div className="border-t border-white/[0.06] px-5 py-3">
            <Link
              href={`/search?q=${encodeURIComponent(item.partNumber || item.name)}`}
              className="flex items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-400"
            >
              <Search className="h-4 w-4" /> Ver precios en tus distribuidores
            </Link>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
