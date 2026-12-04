"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { brandItemsApi, type BrandImportItem, type BrandItemsView } from "@/lib/api";

const CHUNK = 200;

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});

/** La fecha de llegada más próxima entre los distribuidores que informan ingreso. */
function nextArrival(availability: unknown): string | null {
  const dates = Object.values(obj(availability))
    .map((a) => obj(a))
    .filter((a) => a.incoming)
    .map((a) => str(a.estimatedAvailableDate))
    .filter((d): d is string => Boolean(d))
    .sort();
  return dates[0] ?? null;
}

/**
 * Lee el catálogo de la marca. Acepta el formato del catálogo web de la marca
 * (products con pn, model, details…) o una lista ya armada con partNumber y name.
 */
export function parseCatalog(json: unknown): BrandImportItem[] {
  const root = obj(json);
  const list: unknown[] = Array.isArray(json) ? json : Array.isArray(root.products) ? root.products : Array.isArray(root.items) ? root.items : [];
  const out: BrandImportItem[] = [];
  for (const entry of list) {
    const p = obj(entry);
    const details = obj(p.details);
    const links = obj(p.resourceLinks);
    const sheets = Array.isArray(links.sheets) ? links.sheets.map(obj) : [];
    const partNumber = str(p.pn) ?? str(p.partNumber);
    const name = str(p.displayModel) ?? str(p.model) ?? str(p.name);
    if (!partNumber || !name) continue;
    const subtitle = str(p.subtitle);
    const given = obj(p.details);
    out.push({
      partNumber,
      name: subtitle ? `${name} · ${subtitle}` : name,
      category: str(p.category),
      group: str(p.catalogGroup) ?? str(p.group),
      isNew: Boolean(p.isNew),
      incomingAt: nextArrival(p.availability) ?? str(p.incomingAt),
      details: {
        description: str(details.description) ?? str(given.description),
        specs: (Array.isArray(details.specs) ? details.specs : []).map(str).filter((s): s is string => Boolean(s)).slice(0, 30),
        technical: (Array.isArray(details.technicalSpecs) ? details.technicalSpecs : Array.isArray(given.technical) ? given.technical : [])
          .map(obj)
          .map((r) => ({ label: str(r.label) ?? "", value: str(r.value) ?? "" }))
          .filter((r) => r.label && r.value)
          .slice(0, 60),
        officialUrl: str(details.url) ?? str(obj(links.official).url) ?? str(given.officialUrl),
        sheetUrl: str(sheets[0]?.url) ?? str(given.sheetUrl),
        videoId: str(obj(p.galleryVideo).youtubeId) ?? str(given.videoId),
      },
    });
  }
  return out;
}

/**
 * Importar el catálogo de la marca: crea o actualiza cada producto por código
 * de fábrica, con su ficha, y lo vincula solo con sus códigos en los distribuidores.
 */
export function ImportCatalogPanel({ canWrite, onDone }: { canWrite: boolean; onDone: (view: BrandItemsView, message: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!canWrite) return null;

  async function onFile(file: File) {
    setError(null);
    let items: BrandImportItem[];
    try {
      items = parseCatalog(JSON.parse(await file.text()));
    } catch {
      setError("No se pudo leer el archivo. Tiene que ser el catálogo en formato JSON.");
      return;
    }
    if (items.length === 0) {
      setError("El archivo no trae productos con código y nombre.");
      return;
    }
    let created = 0;
    let updated = 0;
    let linked = 0;
    let last: BrandItemsView | null = null;
    try {
      for (let i = 0; i < items.length; i += CHUNK) {
        setBusy(`Importando ${Math.min(i + CHUNK, items.length)} de ${items.length}…`);
        const res = await brandItemsApi.importCatalog(items.slice(i, i + CHUNK));
        created += res.data.created;
        updated += res.data.updated;
        linked += res.data.linked;
        last = res.data;
      }
      if (last) onDone(last, `Catálogo importado: ${created} nuevos, ${updated} actualizados, ${linked} códigos de distribuidores vinculados.`);
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
      setError(Array.isArray(msg) ? msg[0] : msg ?? "No se pudo importar el catálogo.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-surface-800 bg-surface-900/50 px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">Importar catálogo</p>
        <p className="text-xs text-surface-400">
          Subí tu catálogo (JSON): cada producto se crea o se actualiza por su código, con descripción, especificaciones y links, y se vincula solo con tus códigos en los distribuidores.
        </p>
        {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
      </div>
      <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <button
        type="button"
        disabled={Boolean(busy)}
        onClick={() => input.current?.click()}
        className="inline-flex flex-shrink-0 items-center gap-2 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-500 disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
        {busy ?? "Elegir archivo"}
      </button>
    </section>
  );
}
