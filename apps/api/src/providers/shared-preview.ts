/**
 * Cotizaciones idénticas compartidas.
 *
 * Armar el carrito en el portal tarda varios segundos y va de a uno por cuenta.
 * Con el mismo carrito abierto en varias pestañas o PCs, cada una pedía su
 * cotización y se hacían en fila: la última esperaba a todas las anteriores,
 * que eran iguales. Ahora un pedido idéntico usa la cotización en curso, o la
 * recién hecha si salió limpia.
 *
 * Es en memoria: alcanza mientras la API corra en una sola instancia. Solo es
 * para mostrar: confirmar un pedido siempre vuelve a armar el carrito.
 */
export const SHARED_PREVIEW_MS = 45_000;
const MAX_ENTRIES = 500;

type Entry = { promise: Promise<unknown>; doneAt?: number };
const entries = new Map<string, Entry>();

/** Solo se reusa una vez terminada si está todo bien y no hay nada del portal para avisar. */
function reusable(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const v = value as { stockOk?: unknown; sync?: Record<string, unknown>; unavailable?: unknown[] };
  if (v.stockOk !== true) return false;
  if (Array.isArray(v.unavailable) && v.unavailable.length > 0) return false;
  return Object.values(v.sync ?? {}).every((list) => !Array.isArray(list) || list.length === 0);
}

export function sharedPreview<T>(tenantId: string, provider: string, input: unknown, task: () => Promise<T>): Promise<T> {
  const now = Date.now();
  for (const [k, e] of entries) if (e.doneAt != null && now - e.doneAt >= SHARED_PREVIEW_MS) entries.delete(k);
  const key = `${tenantId}|${provider}|${JSON.stringify(input)}`;
  const hit = entries.get(key);
  if (hit) return hit.promise as Promise<T>;

  const entry: Entry = { promise: Promise.resolve() };
  const promise = task().then(
    (value) => {
      if (reusable(value)) entry.doneAt = Date.now();
      else if (entries.get(key) === entry) entries.delete(key);
      return value;
    },
    (err: unknown) => {
      if (entries.get(key) === entry) entries.delete(key);
      throw err;
    }
  );
  entry.promise = promise;
  if (entries.size < MAX_ENTRIES) entries.set(key, entry);
  return promise;
}

/** Al mandar un pedido, lo cotizado antes ya no describe nada. */
export function forgetSharedPreviews(tenantId: string, provider: string) {
  const prefix = `${tenantId}|${provider}|`;
  for (const k of [...entries.keys()]) if (k.startsWith(prefix)) entries.delete(k);
}
