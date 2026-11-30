"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState, useCallback, useMemo, useRef } from "react";
import { orgCartApi, ProductDTO, type OrgCartSnapshot } from "@/lib/api";
import { isOlder, mergeCartItems, mergeSchemes, sameCart, type CartVersion } from "@/lib/cartSync";
import { SESSION_EVENT, getImpersonator, getTenant, getUser } from "@/lib/auth";
import { subscribeChatEvents } from "@/components/chat/ChatRealtime";
import { extractTaxLines } from "@/lib/tax";
import { getArsPerUsd, needsFx, normalizeProductFx, onArsPerUsd } from "@/lib/fx";
import {
  ALL_PEOPLE,
  addShares,
  includesPerson,
  mergeShares,
  pickShares,
  sharesOf,
  takeShares,
  totalShares,
  type CartShares,
  type OrderFilter,
} from "@/lib/cartPeople";

export type CartChannel = "online" | "offline";

export interface CartScheme {
  id: string;
  name: string;
  provider: string;
}

export interface CartItem extends ProductDTO {
  qty: number;
  addedAt: number;
  channel: CartChannel;
  schemeId: string | null;
  /** Unidades por integrante del comercio (ver lib/cartPeople.ts). */
  by?: CartShares;
}

export type CartRef = {
  provider: string;
  externalId: string;
  channel?: CartChannel;
  schemeId?: string | null;
};

export type AddToCartOpts = {
  channel?: CartChannel;
  schemeId?: string | null;
};

interface CartContextValue {
  items: CartItem[];
  schemes: CartScheme[];
  totalCount: number;
  onlineCount: number;
  offlineCount: number;
  hydrated: boolean;
  add: (product: ProductDTO, qty?: number, opts?: AddToCartOpts) => CartItem;
  remove: (ref: CartRef) => void;
  setQty: (ref: CartRef, qty: number) => void;
  patchItem: (ref: CartRef, data: Partial<Pick<CartItem, "taxes" | "finalPrice">>) => void;
  move: (from: CartRef, to: { channel: CartChannel; schemeId?: string | null }) => void;
  clear: (channel?: CartChannel) => void;
  clearProvider: (provider: string, channel?: CartChannel) => void;
  has: (ref: CartRef) => boolean;
  byProvider: Record<string, CartItem[]>;
  onlineByProvider: Record<string, CartItem[]>;
  offlineByProvider: Record<string, CartItem[]>;
  createScheme: (provider: string, name?: string) => CartScheme;
  renameScheme: (id: string, name: string) => void;
  deleteScheme: (id: string) => void;
  schemesFor: (provider: string) => CartScheme[];
  /** Nombre de cada integrante del comercio, por id. */
  people: Record<string, string>;
  /** Con lo de quién se arma el pedido. Lo que queda afuera sigue en el carrito. */
  orderFilter: OrderFilter;
  setOrderFilter: (filter: OrderFilter) => void;
  /** Lo que entra al pedido según el filtro (todo, si no hay filtro). */
  orderItems: CartItem[];
  orderOnlineByProvider: Record<string, CartItem[]>;
  orderOfflineByProvider: Record<string, CartItem[]>;
  /** Saca del carrito lo que entró al pedido: con filtro, solo las unidades de esas personas. */
  consumeOrdered: (provider?: string, channel?: CartChannel) => void;
  /** Quitar desde la vista del pedido: con filtro, solo las unidades de esas personas. */
  removeFromOrder: (ref: CartRef) => void;
  /** Cambiar la cantidad que se ve en el pedido. */
  setOrderQty: (ref: CartRef, qty: number) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

/** Claves viejas, compartidas por todo el navegador. Solo se leen una vez para migrar. */
const SHARED_STORAGE_KEY = "tgs_cart_v2";
const LEGACY_KEY = "tgs_cart_v1";
const SHARED_SYNC_KEY = "tgs_cart_sync_at";

/**
 * El carrito local es de cada usuario. Antes era uno solo por navegador: al
 * "Entrar como" otra cuenta se veía el carrito propio y, en un comercio, podía
 * terminar subido al carrito compartido de la otra organización.
 */
function userScope(): string {
  return getUser()?.id ?? "anon";
}

function storageKey(): string {
  return `${SHARED_STORAGE_KEY}:${userScope()}`;
}

function syncKey(): string {
  return `${SHARED_SYNC_KEY}:${userScope()}`;
}

/**
 * Carrito local del usuario. La copia vieja compartida se migra una sola vez a
 * la primera sesión propia que la abra; nunca a una sesión de "Entrar como".
 */
function readLocalCart(): string | null {
  const own = localStorage.getItem(storageKey());
  if (own !== null || getImpersonator()) return own;
  const shared = localStorage.getItem(SHARED_STORAGE_KEY) ?? localStorage.getItem(LEGACY_KEY);
  if (shared !== null) {
    localStorage.setItem(storageKey(), shared);
    const sharedSync = localStorage.getItem(SHARED_SYNC_KEY);
    if (sharedSync) localStorage.setItem(syncKey(), sharedSync);
    localStorage.removeItem(SHARED_STORAGE_KEY);
    localStorage.removeItem(LEGACY_KEY);
    localStorage.removeItem(SHARED_SYNC_KEY);
  }
  return shared;
}
/**
 * Marca del carrito del servidor con el que este navegador está sincronizado
 * (por usuario, ver `syncKey`).
 *
 * Sin esto, un carrito remoto vacío es ambiguo: puede ser "nunca hubo carrito"
 * o "se vació porque se hizo el pedido". Antes se asumía lo primero y se volvía
 * a subir la copia local, así que los productos ya pedidos reaparecían.
 */
function readSyncedAt(): string | null {
  try {
    return localStorage.getItem(syncKey());
  } catch {
    return null;
  }
}

function writeSyncedAt(value: string | null): void {
  try {
    if (value) localStorage.setItem(syncKey(), value);
    else localStorage.removeItem(syncKey());
  } catch {
    /* sin storage no hay nada que recordar */
  }
}

/**
 * Saca de la copia local del carrito lo de ciertos distribuidores (los de prueba
 * del recorrido, al terminarlo). El servidor los borra en la misma operación; sin
 * esto la copia local los volvía a mostrar hasta la próxima sincronización.
 */
export function dropLocalCartProviders(isDropped: (provider: string) => boolean): void {
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return;
    const parsed = JSON.parse(raw) as { items?: { provider?: string }[]; schemes?: { provider?: string }[] };
    if (!parsed || typeof parsed !== "object") return;
    const items = Array.isArray(parsed.items) ? parsed.items.filter((i) => !isDropped(String(i?.provider ?? ""))) : parsed.items;
    const schemes = Array.isArray(parsed.schemes) ? parsed.schemes.filter((s) => !isDropped(String(s?.provider ?? ""))) : parsed.schemes;
    localStorage.setItem(storageKey(), JSON.stringify({ ...parsed, items, schemes }));
  } catch {
    /* carrito local ilegible o sin storage: queda lo del servidor */
  }
}

export function cartItemKey(ref: CartRef): string {
  const channel = ref.channel ?? "online";
  const schemeId = ref.schemeId ?? "";
  return `${channel}::${ref.provider}::${schemeId}::${ref.externalId}`;
}

function normalizeRef(ref: CartRef): Required<CartRef> {
  return {
    provider: ref.provider,
    externalId: ref.externalId,
    channel: ref.channel ?? "online",
    schemeId: ref.schemeId ?? null,
  };
}

function compactProduct(product: ProductDTO): ProductDTO {
  const { raw: _raw, ...rest } = product;
  return { ...rest, taxes: extractTaxLines(product) };
}

function migrateLegacy(raw: unknown): { items: CartItem[]; schemes: CartScheme[] } {
  if (Array.isArray(raw)) {
    return {
      items: (raw as Array<CartItem & { channel?: CartChannel; schemeId?: string | null }>).map((it) => ({
        ...compactProduct(it),
        qty: it.qty,
        addedAt: it.addedAt,
        channel: it.channel === "offline" ? "offline" : "online",
        schemeId: it.schemeId ?? null,
      })),
      schemes: [],
    };
  }
  if (raw && typeof raw === "object") {
    const o = raw as { items?: CartItem[]; schemes?: CartScheme[] };
    return {
      items: (o.items ?? []).map((it) => ({
        ...compactProduct(it),
        qty: it.qty,
        addedAt: it.addedAt,
        channel: it.channel === "offline" ? "offline" : "online",
        schemeId: it.schemeId ?? null,
      })),
      schemes: Array.isArray(o.schemes) ? o.schemes : [],
    };
  }
  return { items: [], schemes: [] };
}

function groupByProvider(list: CartItem[]): Record<string, CartItem[]> {
  const map: Record<string, CartItem[]> = {};
  for (const it of list) {
    if (!map[it.provider]) map[it.provider] = [];
    map[it.provider].push(it);
  }
  return map;
}

/** Cambia la cantidad total: lo que se suma va a quien edita; lo que se baja sale primero de lo suyo. */
function withQty(item: CartItem, qty: number): CartItem {
  if (qty === item.qty) return item;
  const me = getUser()?.id ?? null;
  const shares = sharesOf(item);
  const by = qty > item.qty
    ? (me ? addShares(shares, me, qty - item.qty) : shares)
    : takeShares(shares, item.qty - qty, me);
  return { ...item, qty, by };
}

/** La línea sin las unidades de las personas del filtro (las que entraron al pedido). */
function withoutPeople(item: CartItem, filter: OrderFilter): CartItem[] {
  const left = takeShares(sharesOf(item), item.qty, null, (userId) => includesPerson(filter, userId));
  const qty = totalShares(left);
  return qty > 0 ? [{ ...item, qty, by: left }] : [];
}

/** Identifica esta pestaña: el aviso de un cambio que guardó ella misma se ignora. */
const CART_TAB_ID =
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

function versionOf(snapshot: OrgCartSnapshot): CartVersion<CartItem, CartScheme> {
  const items = Array.isArray(snapshot.items) ? (snapshot.items as CartItem[]) : [];
  return {
    items: items.map((it) => ({ ...it, channel: it.channel === "offline" ? "offline" : "online", schemeId: it.schemeId ?? null })),
    schemes: Array.isArray(snapshot.schemes) ? (snapshot.schemes as CartScheme[]) : [],
    updatedAt: snapshot.updatedAt ?? null,
  };
}

function nextSchemeName(existing: CartScheme[], provider: string): string {
  const n = existing.filter((s) => s.provider === provider).length + 1;
  return `Esquema ${n}`;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [schemes, setSchemes] = useState<CartScheme[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [orderFilter, setOrderFilter] = useState<OrderFilter>(ALL_PEOPLE);
  const [fxTick, setFxTick] = useState(0);
  const saveTimer = useRef<number | null>(null);
  // Lo último que se sabe del carrito del servidor. Cada guardado dice sobre qué
  // versión se hizo; si hay otra más nueva, se juntan (lib/cartSync.ts).
  const baseRef = useRef<CartVersion<CartItem, CartScheme> | null>(null);
  const localRef = useRef<{ items: CartItem[]; schemes: CartScheme[] }>({ items: [], schemes: [] });
  const savingRef = useRef(false);
  const saveAgainRef = useRef(false);
  const remoteSyncRef = useRef(false);
  const pushRef = useRef<() => Promise<void>>(async () => undefined);
  // Lo que se ve en pantalla, para leerlo fuera del render (avisos en vivo, guardados).
  useLayoutEffect(() => {
    localRef.current = { items, schemes };
  }, [items, schemes]);
  // El carrito es de quien está logueado: si cambia la sesión sin recargar la
  // página, se descarta el de la sesión anterior y se carga el de la nueva.
  const [sessionUserId, setSessionUserId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getUser()?.id ?? null
  );

  // Productos en pesos guardados antes de pasar el catálogo a USD (lib/fx.ts):
  // se corrigen apenas hay cotización, así el total no los suma como dólares.
  useEffect(() => onArsPerUsd(() => setFxTick((t) => t + 1)), []);
  useEffect(() => {
    if (!getArsPerUsd() || !items.some(needsFx)) return;
    setItems((prev) => prev.map((it) => normalizeProductFx(it)));
  }, [items, fxTick]);

  useEffect(() => {
    const sync = () => setSessionUserId(getUser()?.id ?? null);
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === "user" || event.key === null) sync();
    };
    window.addEventListener(SESSION_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SESSION_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setBase = useCallback((version: CartVersion<CartItem, CartScheme>) => {
    // Una respuesta lenta no hace volver a una versión más vieja.
    if (baseRef.current && isOlder(version.updatedAt, baseRef.current.updatedAt)) return;
    baseRef.current = version;
    writeSyncedAt(version.updatedAt);
  }, []);

  /**
   * Llega el carrito del servidor (otra pestaña, otra PC, otra persona, un
   * pedido que se concilió). Si acá no hay nada sin guardar se toma tal cual;
   * si lo hay, se juntan los dos y el resultado se guarda.
   */
  const applyRemote = useCallback((snapshot: OrgCartSnapshot) => {
    if (snapshot.people) setPeople(snapshot.people);
    const remote = versionOf(snapshot);
    const base = baseRef.current;
    if (base && (remote.updatedAt === base.updatedAt || isOlder(remote.updatedAt, base.updatedAt))) return;
    const local = localRef.current;
    const pristine = base !== null && sameCart(local, base);
    const next = pristine
      ? { items: remote.items, schemes: remote.schemes }
      : {
          items: mergeCartItems(base?.items ?? null, local.items, remote.items, withQty),
          schemes: mergeSchemes(base?.schemes ?? null, local.schemes, remote.schemes),
        };
    setBase(remote);
    localRef.current = next;
    setItems(next.items);
    setSchemes(next.schemes);
  }, [setBase]);

  const pushNow = useCallback(async () => {
    if (getTenant()?.type !== "RETAILER") return;
    if (savingRef.current) {
      saveAgainRef.current = true;
      return;
    }
    const base = baseRef.current;
    const local = localRef.current;
    if (base && sameCart(local, base)) return;
    savingRef.current = true;
    try {
      const res = await orgCartApi.save({
        items: local.items,
        schemes: local.schemes,
        ...(base ? { baseUpdatedAt: base.updatedAt } : {}),
        clientId: CART_TAB_ID,
      });
      setBase(versionOf(res.data));
    } catch (err: unknown) {
      const res = (err as { response?: { status?: number; data?: { code?: string; details?: { cart?: OrgCartSnapshot } } } })?.response;
      if (res?.status === 409 && res.data?.code === "CART_CONFLICT" && res.data.details?.cart) {
        applyRemote(res.data.details.cart);
        saveAgainRef.current = true;
      }
      // Sin red queda en este navegador y se reintenta al volver o al próximo cambio.
    } finally {
      savingRef.current = false;
      if (saveAgainRef.current) {
        saveAgainRef.current = false;
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => void pushRef.current(), 150);
      }
    }
  }, [applyRemote, setBase]);
  useEffect(() => {
    pushRef.current = pushNow;
  }, [pushNow]);

  /** Vuelve a leer el carrito del servidor (al volver a la pestaña, al reconectar). */
  const pullRemote = useCallback(async () => {
    if (getTenant()?.type !== "RETAILER" || remoteSyncRef.current) return;
    remoteSyncRef.current = true;
    try {
      const res = await orgCartApi.get();
      applyRemote(res.data);
      // Lo local que todavía no llegó al servidor (p. ej. se cortó la red) se sube ahora.
      void pushNow();
    } catch {
      /* sin red: se reintenta en el próximo aviso */
    } finally {
      remoteSyncRef.current = false;
    }
  }, [applyRemote, pushNow]);

  useEffect(() => {
    let cancelled = false;
    // Hasta terminar de cargar el carrito de esta sesión no se guarda ni se sube nada.
    setHydrated(false);
    setItems([]);
    setSchemes([]);
    setPeople({});
    setOrderFilter(ALL_PEOPLE);
    baseRef.current = null;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    async function boot() {
      const tenant = getTenant();
      try {
        const stored = readLocalCart();
        const local = stored ? migrateLegacy(JSON.parse(stored)) : { items: [] as CartItem[], schemes: [] as CartScheme[] };
        if (tenant?.type === "RETAILER") {
          try {
            const remote = await orgCartApi.get();
            if (cancelled) return;
            const version = versionOf(remote.data);
            if (remote.data.people) setPeople(remote.data.people);
            if (version.items.length > 0 || version.schemes.length > 0) {
              baseRef.current = version;
              writeSyncedAt(version.updatedAt);
              localRef.current = { items: version.items, schemes: version.schemes };
              setItems(version.items);
              setSchemes(version.schemes);
            } else if ((local.items.length > 0 || local.schemes.length > 0) && readSyncedAt() === version.updatedAt) {
              // El remoto está vacío y no cambió desde la última vez: lo local es
              // una edición nuestra que todavía no llegó al servidor y se sube.
              // Si cambió, lo vaciaron a propósito (un pedido, otra sesión).
              baseRef.current = version;
              localRef.current = { items: local.items, schemes: local.schemes };
              setItems(local.items);
              setSchemes(local.schemes);
            } else {
              baseRef.current = version;
              writeSyncedAt(version.updatedAt);
            }
          } catch {
            // Sin servidor se trabaja con lo de este navegador; al volver se junta (pullRemote).
            if (!cancelled) {
              localRef.current = { items: local.items, schemes: local.schemes };
              setItems(local.items);
              setSchemes(local.schemes);
            }
          }
        } else if (stored) {
          if (!cancelled) {
            setItems(local.items);
            setSchemes(local.schemes);
          }
        }
      } catch { /* ignore */ }
      if (!cancelled) setHydrated(true);
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, [sessionUserId]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(storageKey(), JSON.stringify({ items, schemes }));
    } catch {
      /* storage lleno o bloqueado: el carrito sigue en el servidor */
    }
    if (getTenant()?.type !== "RETAILER") return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      if (baseRef.current) void pushNow();
      else void pullRemote();
    }, 450);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [items, schemes, hydrated, pushNow, pullRemote]);

  useEffect(() => {
    if (!hydrated) return;
    const unsubscribe = subscribeChatEvents((type, payload) => {
      // Al (re)conectar el aviso en vivo pudo perderse cambios: se relee.
      if (type === "hello") {
        void pullRemote();
        return;
      }
      if (type !== "cart_updated") return;
      const data = payload.data as (OrgCartSnapshot & { clientId?: string | null }) | null;
      if (!data) return;
      if (data.people) setPeople(data.people);
      // Lo guardó esta misma pestaña. Otra pestaña o PC del mismo usuario sí se aplica.
      if (data.clientId === CART_TAB_ID) return;
      if (!Array.isArray(data.items)) return;
      applyRemote(data);
      void pushNow();
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") void pullRemote();
    };
    const onOnline = () => void pullRemote();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    // Por si el aviso en vivo se cae sin enterarse (Wi-Fi, suspensión de la PC).
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void pullRemote();
    }, 60_000);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.clearInterval(poll);
    };
  }, [hydrated, applyRemote, pushNow, pullRemote]);

  const add = useCallback((product: ProductDTO, qty = 1, opts: AddToCartOpts = {}): CartItem => {
    const ref = normalizeRef({
      provider: product.provider,
      externalId: product.externalId,
      channel: opts.channel,
      schemeId: opts.schemeId,
    });
    const k = cartItemKey(ref);
    const compact = compactProduct(product);
    const me = getUser()?.id ?? null;
    let result: CartItem = {
      ...compact,
      qty,
      addedAt: Date.now(),
      channel: ref.channel,
      schemeId: ref.schemeId,
      ...(me ? { by: { [me]: qty } } : {}),
    };
    setItems((prev) => {
      const idx = prev.findIndex((it) => cartItemKey(it) === k);
      if (idx >= 0) {
        const next = [...prev];
        const current = next[idx];
        // Precio y datos del producto, los de ahora (pudo cambiar el precio o la
        // configuración). Los impuestos ya cotizados se conservan si el producto
        // nuevo no trae los suyos (una tarjeta de búsqueda puede no traerlos).
        result = {
          ...current,
          ...compact,
          taxes: compact.taxes?.length ? compact.taxes : current.taxes,
          qty: current.qty + qty,
          channel: ref.channel,
          schemeId: ref.schemeId,
          ...(me ? { by: addShares(sharesOf(current), me, qty) } : {}),
        };
        next[idx] = result;
        return next;
      }
      return [...prev, result];
    });
    return result;
  }, []);

  const remove = useCallback((ref: CartRef) => {
    const k = cartItemKey(normalizeRef(ref));
    setItems((prev) => prev.filter((it) => cartItemKey(it) !== k));
  }, []);

  const setQty = useCallback((ref: CartRef, qty: number) => {
    const k = cartItemKey(normalizeRef(ref));
    setItems((prev) => prev.map((it) => (cartItemKey(it) === k ? withQty(it, Math.max(1, qty)) : it)));
  }, []);

  const patchItem = useCallback((ref: CartRef, data: Partial<Pick<CartItem, "taxes" | "finalPrice">>) => {
    const k = cartItemKey(normalizeRef(ref));
    setItems((prev) => prev.map((it) => (cartItemKey(it) === k ? { ...it, ...data } : it)));
  }, []);

  const move = useCallback((from: CartRef, to: { channel: CartChannel; schemeId?: string | null }) => {
    const src = normalizeRef(from);
    const dest = normalizeRef({
      provider: src.provider,
      externalId: src.externalId,
      channel: to.channel,
      schemeId: to.channel === "offline" ? null : (to.schemeId ?? null),
    });
    if (cartItemKey(src) === cartItemKey(dest)) return;
    setItems((prev) => {
      const srcIdx = prev.findIndex((it) => cartItemKey(it) === cartItemKey(src));
      if (srcIdx < 0) return prev;
      const moving = prev[srcIdx];
      const destKey = cartItemKey(dest);
      const destIdx = prev.findIndex((it) => cartItemKey(it) === destKey);
      const next = prev.filter((_, i) => i !== srcIdx);
      if (destIdx >= 0) {
        const adjDest = destIdx > srcIdx ? destIdx - 1 : destIdx;
        next[adjDest] = {
          ...next[adjDest],
          qty: next[adjDest].qty + moving.qty,
          by: mergeShares(sharesOf(next[adjDest]), sharesOf(moving)),
        };
        return next;
      }
      return [...next, { ...moving, channel: dest.channel, schemeId: dest.schemeId }];
    });
  }, []);

  const clear = useCallback((channel?: CartChannel) => {
    if (!channel) {
      setItems([]);
      return;
    }
    setItems((prev) => prev.filter((it) => it.channel !== channel));
  }, []);

  const clearProvider = useCallback((provider: string, channel?: CartChannel) => {
    setItems((prev) => prev.filter((it) => {
      if (it.provider !== provider) return true;
      if (channel && it.channel !== channel) return true;
      return false;
    }));
  }, []);

  const has = useCallback((ref: CartRef) => {
    const k = cartItemKey(normalizeRef(ref));
    return items.some((it) => cartItemKey(it) === k);
  }, [items]);

  const createScheme = useCallback((provider: string, name?: string): CartScheme => {
    const scheme: CartScheme = {
      id: typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `sch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: (name ?? "").trim() || nextSchemeName(schemes, provider),
      provider,
    };
    setSchemes((prev) => {
      const named = { ...scheme, name: scheme.name || nextSchemeName(prev, provider) };
      return [...prev, named];
    });
    return scheme;
  }, [schemes]);

  const renameScheme = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSchemes((prev) => prev.map((s) => (s.id === id ? { ...s, name: trimmed } : s)));
  }, []);

  const deleteScheme = useCallback((id: string) => {
    setSchemes((prev) => prev.filter((s) => s.id !== id));
    setItems((prev) => prev.map((it) => (it.schemeId === id ? { ...it, schemeId: null } : it)));
  }, []);

  const schemesFor = useCallback((provider: string) => schemes.filter((s) => s.provider === provider), [schemes]);

  const consumeOrdered = useCallback((provider?: string, channel?: CartChannel) => {
    const inScope = (it: CartItem) =>
      (!provider || it.provider === provider) && (!channel || it.channel === channel);
    setItems((prev) => prev.flatMap((it) => (inScope(it) ? withoutPeople(it, orderFilter) : [it])));
  }, [orderFilter]);

  const removeFromOrder = useCallback((ref: CartRef) => {
    const k = cartItemKey(normalizeRef(ref));
    setItems((prev) => prev.flatMap((it) => (cartItemKey(it) === k ? withoutPeople(it, orderFilter) : [it])));
  }, [orderFilter]);

  const setOrderQty = useCallback((ref: CartRef, qty: number) => {
    const k = cartItemKey(normalizeRef(ref));
    const me = getUser()?.id ?? null;
    setItems((prev) =>
      prev.map((it) => {
        if (cartItemKey(it) !== k) return it;
        const shown = pickShares(it, orderFilter)?.qty ?? 0;
        const delta = Math.max(1, qty) - shown;
        if (delta === 0) return it;
        if (delta > 0) return { ...it, qty: it.qty + delta, by: me ? addShares(sharesOf(it), me, delta) : it.by };
        const by = takeShares(sharesOf(it), -delta, me, (userId) => includesPerson(orderFilter, userId));
        return { ...it, qty: totalShares(by), by };
      })
    );
  }, [orderFilter]);

  const orderItems = useMemo(
    () => items.flatMap((it) => {
      const picked = pickShares(it, orderFilter);
      return picked ? [picked] : [];
    }),
    [items, orderFilter]
  );
  const orderOnlineByProvider = useMemo(
    () => groupByProvider(orderItems.filter((it) => it.channel !== "offline")),
    [orderItems]
  );
  const orderOfflineByProvider = useMemo(
    () => groupByProvider(orderItems.filter((it) => it.channel === "offline")),
    [orderItems]
  );

  const onlineItems = useMemo(() => items.filter((it) => it.channel !== "offline"), [items]);
  const offlineItems = useMemo(() => items.filter((it) => it.channel === "offline"), [items]);
  const totalCount = items.reduce((sum, it) => sum + it.qty, 0);
  const onlineCount = onlineItems.reduce((sum, it) => sum + it.qty, 0);
  const offlineCount = offlineItems.reduce((sum, it) => sum + it.qty, 0);
  const byProvider = useMemo(() => groupByProvider(items), [items]);
  const onlineByProvider = useMemo(() => groupByProvider(onlineItems), [onlineItems]);
  const offlineByProvider = useMemo(() => groupByProvider(offlineItems), [offlineItems]);

  return (
    <CartContext.Provider
      value={{
        items,
        schemes,
        totalCount,
        onlineCount,
        offlineCount,
        hydrated,
        add,
        remove,
        setQty,
        patchItem,
        move,
        clear,
        clearProvider,
        has,
        byProvider,
        onlineByProvider,
        offlineByProvider,
        createScheme,
        renameScheme,
        deleteScheme,
        schemesFor,
        people,
        orderFilter,
        setOrderFilter,
        orderItems,
        orderOnlineByProvider,
        orderOfflineByProvider,
        consumeOrdered,
        removeFromOrder,
        setOrderQty,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
