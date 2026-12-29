"use client";

import { useEffect, useState } from "react";
import {
  airCheckoutApi,
  elitCheckoutApi,
  grupoNucleoCheckoutApi,
  invidCheckoutApi,
  newBytesCheckoutApi,
  type AirCheckoutPreview,
  type ElitCheckoutPreview,
  type GnCheckoutPreview,
  type InvidAddress,
  type InvidCheckoutPreview,
  type InvidPaymentOption,
  type NewBytesAddress,
  type NewBytesCheckoutPreview,
  type NewBytesPaymentOption,
  type ProviderOption,
  newTreeCheckoutApi,
  type NewTreeCheckoutPreview,
  solutionBoxCheckoutApi,
  type SolutionBoxCheckoutPreview,
  distecnaCheckoutApi,
  type DistecnaCheckoutPreview,
  polytechCheckoutApi,
  type PolytechCheckoutPreview,
} from "@/lib/api";
import { getToken, isTokenExpired } from "@/lib/auth";
import { lastCheckoutChoices, remembered } from "@/lib/checkoutMemory";
import { readPortalDrops } from "@/lib/portalCartSync";
import { rememberNbPortalCart } from "@/lib/nbPortalCart";
import { cachedSubscription, capabilityAllowed } from "@/lib/subscription";

export const WARM_PROVIDERS = ["INVID", "NEW_BYTES", "ELIT", "GRUPO_NUCLEO", "AIR", "NEW_TREE", "SOLUTION_BOX", "DISTECNA", "POLYTECH"] as const;
export type WarmProvider = (typeof WARM_PROVIDERS)[number];

export type CartLine = { code: string; qty: number; name?: string };

export function cartLinesFromItems(items: { externalId: string; qty: number; name?: string }[]): CartLine[] {
  return items.map((it) => ({ code: it.externalId, qty: it.qty, name: it.name }));
}

export function cartItemsKey(items: CartLine[]): string {
  return items.map((it) => `${it.code}:${it.qty}`).join("|");
}

export type InvidWarmData = {
  addresses: InvidAddress[];
  payments: InvidPaymentOption[];
  deliveries: InvidPaymentOption[];
  expresoCompanies: InvidPaymentOption[];
  addressId: string;
  paymentOption: string;
  deliveryOption: string;
  preview: InvidCheckoutPreview;
};

export type NewBytesWarmData = {
  addresses: NewBytesAddress[];
  payments: NewBytesPaymentOption[];
  preview: NewBytesCheckoutPreview;
};

export type ElitWarmData = { preview: ElitCheckoutPreview };

export type NewTreeWarmData = { preview: NewTreeCheckoutPreview };

export type SolutionBoxWarmData = { preview: SolutionBoxCheckoutPreview };

export type DistecnaWarmData = { preview: DistecnaCheckoutPreview };

export type PolytechWarmData = { preview: PolytechCheckoutPreview };

export type GnWarmData = {
  preview: GnCheckoutPreview;
  provinces: { value: number; label: string }[];
  documentTypes: ProviderOption[];
};

export type AirWarmData = {
  sucursales: ProviderOption[];
  vendedores: ProviderOption[];
  pagos: ProviderOption[];
  entregas: ProviderOption[];
  transportes: ProviderOption[];
  sucursal: string;
  vendedor: string;
  pago: string;
  entrega: string;
  preview: AirCheckoutPreview;
};

type WarmDataMap = {
  INVID: InvidWarmData;
  NEW_BYTES: NewBytesWarmData;
  ELIT: ElitWarmData;
  NEW_TREE: NewTreeWarmData;
  SOLUTION_BOX: SolutionBoxWarmData;
  DISTECNA: DistecnaWarmData;
  POLYTECH: PolytechWarmData;
  GRUPO_NUCLEO: GnWarmData;
  AIR: AirWarmData;
};

export type WarmSnapshot<P extends WarmProvider = WarmProvider> = {
  provider: P;
  itemsKey: string;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** Código y datos del error de la API (p. ej. ELIT_NO_STOCK con los productos sin stock). */
  errorCode?: string | null;
  errorDetails?: Record<string, unknown> | null;
  data: WarmDataMap[P] | null;
};

const EVT = "nodo-checkout-warmup";

type Slot = {
  generation: number;
  itemsKey: string;
  status: "loading" | "ready" | "error";
  error: string | null;
  errorCode?: string | null;
  errorDetails?: Record<string, unknown> | null;
  data: unknown;
  /** Cuándo quedó lista: pasado WARM_TTL_MS se vuelve a armar (el portal pudo cambiar). */
  readyAt?: number;
  failedAt?: number;
  timer: ReturnType<typeof setTimeout> | null;
};

/** Un carrito armado hace rato ya no refleja el portal (precios, stock, sesión). */
const WARM_TTL_MS = 8 * 60 * 1000;

/** Si el distribuidor falló, no se insiste con el mismo carrito cada vez que se redibuja la pantalla. */
const ERROR_RETRY_MS = 30 * 1000;

/** Al cambiar cantidades o sacar productos seguidos se arma una sola vez, con el resultado final. */
const CHANGE_DEBOUNCE_MS = 700;

const slots: Record<string, Slot> = {};

function emptySnap<P extends WarmProvider>(provider: P, itemsKey: string): WarmSnapshot<P> {
  return { provider, itemsKey, status: "idle", error: null, data: null };
}

function emit() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVT));
}

function errMessage(err: unknown, fallback: string) {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(" · ");
  return msg || (err instanceof Error ? err.message : fallback);
}

function toSnap<P extends WarmProvider>(provider: P, itemsKey: string): WarmSnapshot<P> {
  const slot = slots[provider];
  if (!slot || slot.itemsKey !== itemsKey) return emptySnap(provider, itemsKey);
  return {
    provider,
    itemsKey,
    status: slot.status,
    error: slot.error,
    errorCode: slot.errorCode ?? null,
    errorDetails: slot.errorDetails ?? null,
    data: slot.status === "ready" ? (slot.data as WarmDataMap[P]) : null,
  };
}

async function fetchWarm(provider: WarmProvider, items: CartLine[]): Promise<WarmDataMap[WarmProvider]> {
  if (provider === "INVID") {
    const [addrRes, payRes, delRes] = await Promise.all([
      invidCheckoutApi.addresses(),
      invidCheckoutApi.payments(),
      invidCheckoutApi.deliveries(),
    ]);
    const addresses = addrRes.data ?? [];
    const payments = payRes.data ?? [];
    const deliveries = delRes.data ?? [];
    const defaultAddressId = addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? "";
    if (!defaultAddressId) throw new Error("No hay dirección de Invid para armar el carrito");
    // Con lo elegido en el último pedido: si no, el panel volvía a cotizar todo apenas abría.
    const last = lastCheckoutChoices("INVID");
    const addressId = remembered(last, "addressId", defaultAddressId, addresses.map((a) => a.id));
    const paymentOption = remembered(
      last,
      "paymentOption",
      payments.some((p) => p.value === "67") ? "67" : (payments[0]?.value ?? "67"),
      payments.map((p) => p.value)
    );
    const deliveryOption = remembered(last, "deliveryOption", deliveries[0]?.value ?? "1", deliveries.map((d) => d.value));
    const preview = (await invidCheckoutApi.preview({
      items,
      addressId,
      paymentOption,
      deliveryOption,
      dropPortalCodes: readPortalDrops("INVID"),
    })).data;
    return {
      addresses,
      payments,
      deliveries: preview.deliveries?.length ? preview.deliveries : deliveries,
      expresoCompanies: preview.expresoCompanies ?? [],
      addressId,
      paymentOption,
      deliveryOption,
      preview,
    } satisfies InvidWarmData;
  }

  if (provider === "NEW_BYTES") {
    const quote = async () => {
      // Primero se mira qué tiene cargado la cuenta: la cotización lo reemplaza por NODO.
      try {
        const portal = (await newBytesCheckoutApi.portalCart()).data;
        rememberNbPortalCart(portal.items ?? [], items);
      } catch {
        // Sin lectura del portal igual se puede comprar.
      }
      return (await newBytesCheckoutApi.preview({ items, delivery: "pickup" })).data;
    };
    const [addrRes, payRes, preview] = await Promise.all([
      newBytesCheckoutApi.addresses(),
      newBytesCheckoutApi.payments(),
      quote(),
    ]);
    return {
      addresses: addrRes.data ?? [],
      payments: payRes.data ?? preview.payments ?? [],
      preview,
    } satisfies NewBytesWarmData;
  }

  if (provider === "ELIT") {
    const preview = (await elitCheckoutApi.preview({ items, dropPortalCodes: readPortalDrops("ELIT") })).data;
    return { preview } satisfies ElitWarmData;
  }

  if (provider === "NEW_TREE") {
    const preview = (await newTreeCheckoutApi.preview({ items })).data;
    return { preview } satisfies NewTreeWarmData;
  }

  if (provider === "SOLUTION_BOX") {
    const preview = (await solutionBoxCheckoutApi.preview({ items })).data;
    return { preview } satisfies SolutionBoxWarmData;
  }

  if (provider === "DISTECNA") {
    const preview = (await distecnaCheckoutApi.preview({ items })).data;
    return { preview } satisfies DistecnaWarmData;
  }

  if (provider === "POLYTECH") {
    const preview = (await polytechCheckoutApi.preview({ items })).data;
    return { preview } satisfies PolytechWarmData;
  }

  if (provider === "GRUPO_NUCLEO") {
    const [opt, prev] = await Promise.all([
      grupoNucleoCheckoutApi.options(),
      grupoNucleoCheckoutApi.preview({ items }),
    ]);
    return {
      preview: prev.data,
      provinces: opt.data.provinces,
      documentTypes: opt.data.documentTypes,
    } satisfies GnWarmData;
  }

  const options = (await airCheckoutApi.options()).data;
  const last = lastCheckoutChoices("AIR");
  const sucursal = remembered(last, "sucursal", options.sucursales[0]?.value ?? "", options.sucursales.map((o) => o.value));
  const vendedor = remembered(last, "vendedor", options.vendedores[0]?.value ?? "", options.vendedores.map((o) => o.value));
  const pago = remembered(last, "pago", options.pagos[0]?.value ?? "01", options.pagos.map((o) => o.value));
  const entrega = remembered(last, "entrega", "01", options.entregas.filter((e) => e.value !== "05").map((o) => o.value));
  const preview = (await airCheckoutApi.preview({
    items,
    sucursal,
    vendedor,
    pago,
    entrega,
    dropPortalCodes: readPortalDrops("AIR"),
  })).data;
  return {
    sucursales: options.sucursales,
    vendedores: options.vendedores,
    pagos: options.pagos,
    entregas: options.entregas.filter((e) => e.value !== "05"),
    transportes: options.transportes,
    sucursal,
    vendedor,
    pago,
    entrega,
    preview,
  } satisfies AirWarmData;
}

export function peekCheckoutWarmup<P extends WarmProvider>(provider: P, itemsKey: string): WarmSnapshot<P> {
  return toSnap(provider, itemsKey);
}

export function forgetCheckoutWarmup(provider: WarmProvider) {
  const slot = slots[provider];
  if (slot?.timer) clearTimeout(slot.timer);
  delete slots[provider];
  emit();
}

export function ensureCheckoutWarmup(
  provider: WarmProvider,
  items: CartLine[],
  debounceMs = 0
) {
  if (typeof window === "undefined") return;
  if (!getToken() || isTokenExpired()) return;
  if (items.length === 0) {
    forgetCheckoutWarmup(provider);
    return;
  }
  // Sin checkout directo en el plan no hay portal que calentar.
  if (!capabilityAllowed(cachedSubscription(), "directCheckout")) return;

  const itemsKey = cartItemsKey(items);
  const current = slots[provider];
  const fresh =
    current?.status === "loading" ||
    (current?.status === "ready" && Date.now() - (current.readyAt ?? 0) < WARM_TTL_MS) ||
    (current?.status === "error" && Date.now() - (current.failedAt ?? 0) < ERROR_RETRY_MS);
  if (current && current.itemsKey === itemsKey && fresh) {
    return;
  }
  if (current?.timer) clearTimeout(current.timer);
  const wait = current && current.itemsKey !== itemsKey ? Math.max(debounceMs, CHANGE_DEBOUNCE_MS) : debounceMs;

  const generation = (current?.generation ?? 0) + 1;
  slots[provider] = {
    generation,
    itemsKey,
    status: "loading",
    error: null,
    data: null,
    timer: null,
  };
  emit();

  const run = async () => {
    try {
      const data = await fetchWarm(provider, items);
      const slot = slots[provider];
      if (!slot || slot.generation !== generation) return;
      slot.status = "ready";
      slot.readyAt = Date.now();
      slot.data = data;
      slot.error = null;
      emit();
    } catch (err: unknown) {
      const slot = slots[provider];
      if (!slot || slot.generation !== generation) return;
      slot.status = "error";
      slot.failedAt = Date.now();
      slot.data = null;
      slot.error = errMessage(err, "No se pudo armar el carrito en el distribuidor");
      const body = (err as { response?: { data?: { code?: unknown; details?: unknown } } })?.response?.data;
      slot.errorCode = typeof body?.code === "string" ? body.code : null;
      slot.errorDetails = body?.details && typeof body.details === "object" ? (body.details as Record<string, unknown>) : null;
      emit();
    }
  };

  if (wait <= 0) {
    void run();
    return;
  }
  slots[provider].timer = setTimeout(() => {
    const slot = slots[provider];
    if (slot) slot.timer = null;
    void run();
  }, wait);
}

export function useCheckoutWarmup<P extends WarmProvider>(
  provider: P,
  items: CartLine[],
  enabled = true
): WarmSnapshot<P> {
  const itemsKey = cartItemsKey(items);
  const [snap, setSnap] = useState<WarmSnapshot<P>>(() => toSnap(provider, itemsKey));

  useEffect(() => {
    if (enabled && items.length > 0) ensureCheckoutWarmup(provider, items, 0);
    const sync = () => setSnap(toSnap(provider, cartItemsKey(items)));
    sync();
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, [provider, itemsKey, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  return snap.itemsKey === itemsKey ? snap : toSnap(provider, itemsKey);
}

/**
 * En “Todos” arma el canasto real de cada distribuidor en segundo plano
 * (Invid, New Bytes, Elit, Grupo Núcleo, Air), sin esperar a abrir la pestaña.
 * No borra el cache si todavía no hidrató el carrito: un paint vacío no cancela un warmup en curso.
 */
export function useWarmAllCheckoutCarts(
  onlineByProvider: Record<string, { externalId: string; qty: number; name?: string }[]>,
  enabled: boolean
) {
  const signature = WARM_PROVIDERS.map((p) => {
    const items = onlineByProvider[p] ?? [];
    return `${p}:${cartItemsKey(cartLinesFromItems(items))}`;
  }).join(";");

  useEffect(() => {
    if (!enabled) return;
    for (const provider of WARM_PROVIDERS) {
      const items = onlineByProvider[provider] ?? [];
      if (items.length === 0) {
        forgetCheckoutWarmup(provider);
        continue;
      }
      ensureCheckoutWarmup(provider, cartLinesFromItems(items), 0);
    }
  }, [enabled, signature, onlineByProvider]);
}
