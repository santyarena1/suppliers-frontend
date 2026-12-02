"use client";

import { useState, useMemo, useRef, useEffect, useCallback, Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import PrefsPanel from "@/components/PrefsPanel";
import InvidDraftPanel from "@/components/InvidDraftPanel";
import NewBytesDraftPanel from "@/components/NewBytesDraftPanel";
import FreeShippingCartNote from "@/components/FreeShippingCartNote";
import ElitCheckoutPanel from "@/components/ElitCheckoutPanel";
import NewTreeCheckoutPanel from "@/components/NewTreeCheckoutPanel";
import SolutionBoxCheckoutPanel from "@/components/SolutionBoxCheckoutPanel";
import GrupoNucleoCheckoutPanel from "@/components/GrupoNucleoCheckoutPanel";
import AirCheckoutPanel from "@/components/AirCheckoutPanel";
import DistecnaCheckoutPanel from "@/components/DistecnaCheckoutPanel";
import PolytechCheckoutPanel from "@/components/PolytechCheckoutPanel";
import PendingOrdersBanner from "@/components/checkout/PendingOrdersBanner";
import { useCart, CartItem, cartItemKey, type CartRef, type CartScheme } from "@/lib/cart";
import { usePrefs } from "@/lib/prefs";
import { useIsRetailer, usePurchasePolicies, usePurchasePolicy } from "@/lib/purchase";
import { purchaseLinePricing, priceModeForCartItem } from "@/lib/purchase-price";
import { buildArsSellerMessage, buildSellerMessage } from "@/lib/seller-message";
import { messageOrdersFromCart, offlineOrdersFromCart } from "@/lib/offline-order";
import { providerPricesFromList } from "@/lib/purchase-pricing";
import { proxyImg, formatUSD, parsePrice } from "@/lib/format";
import { getTenant } from "@/lib/auth";
import { useMyProviders } from "@/lib/myProviders";
import ProviderBadge, { providerLabel } from "@/components/ProviderBadge";
import {
  taxByKind,
  formatAlicuota,
  perceptionGroupLabel,
  linePerceptionFromOrder,
  type TaxLine,
} from "@/lib/tax";
import { cartLinesFromItems, useCheckoutWarmup, useWarmAllCheckoutCarts } from "@/lib/checkoutWarmup";
import { rememberIibbRate, getIibbRatePercent, useIibbRatesEpoch } from "@/lib/iibb-rates";
import {
  ALL_PROVIDERS,
  ElitCheckoutPreview,
  InvidCheckoutPreview,
  NewBytesCartSnapshot,
  AirCheckoutPreview,
  DistecnaCheckoutPreview,
  PolytechCheckoutPreview,
  ordersApi,
  myApi,
} from "@/lib/api";
import {
  Trash2, Minus, Plus, Download, AlertTriangle, ImageOff,
  FileText, MessageCircle, Check, Copy, ChevronDown, History, StickyNote, ShoppingCart, Layers, ArrowRightLeft, Loader2,
} from "lucide-react";
import { providerHasOrderHistory, providerOrdersHref } from "@/lib/providerOrders";
import { SchemePicker } from "@/components/SchemePicker";
import OrderPeopleFilter from "@/components/cart/OrderPeopleFilter";
import PortalPendingBanner from "@/components/checkout/PortalPendingBanner";
import RecentOrdersNotice from "@/components/checkout/RecentOrdersNotice";
import { orderableItems, stockIssuesFor, type QuoteForStock, type StockIssue } from "@/lib/cart-stock";
import { PackageX } from "lucide-react";
import LineAuthors from "@/components/cart/LineAuthors";
import { isFiltering } from "@/lib/cartPeople";
import { providerHasIvaRate } from "@/lib/purchase-pricing";
import type { PendingOrderProvider } from "@/lib/pendingOrders";
import UpsellNotice from "@/components/subscription/UpsellNotice";
import StorefrontCartAction from "@/components/storefront/StorefrontCartAction";
import RetailCartLinkButton from "@/components/cart/RetailCartLinkButton";
import WhatsAppSellerPicker, { type ProviderSeller } from "@/components/cart/WhatsAppSellerPicker";
import { capabilityAllowed, useSubscription } from "@/lib/subscription";
import { csvText } from "@/lib/csv";
import { PurchaseHistoryButton } from "@/components/orders/PurchaseHistorySearch";

type PerceptionLine = { label: string; amount: number };

type SummaryComponent = "iva" | "internos" | "iibb" | "envio" | "otros";

/**
 * Lo que quedó sin conciliar entre el total que cotizó el portal de un
 * distribuidor y la suma de los renglones del resumen. Se muestra con nombre
 * y desglose: el comercio tiene que poder ver de dónde sale cada peso.
 */
type PortalReconciliation = {
  provider: string;
  quotedTotalUSD: number;
  computedTotalUSD: number;
  /** Positivo: el portal cobra más de lo que suman los renglones. */
  diffUSD: number;
  breakdown: { label: string; amount: number }[];
};

type Totals = {
  subtotalUSD: number;
  ivaUSD: number;
  internosUSD: number;
  iibbUSD: number;
  otherUSD: number;
  shippingUSD: number;
  quotedShipping: boolean;
  taxUSD: number;
  totalUSD: number;
  itemCount: number;
  productCount: number;
  perceptionLines: PerceptionLine[];
  /** Qué renglones vienen del portal del distribuidor en vez del cálculo de NODO. */
  portalSources: Partial<Record<SummaryComponent, string[]>>;
  reconciliations: PortalReconciliation[];
};

type TaxExtra = {
  shippingUSD?: number;
  percepcionPercent?: number;
  perceptionsUSD?: number;
  perceptionLines?: PerceptionLine[];
  totalUSD?: number;
  /**
   * Desglose que cotizó el portal. Cuando viene, manda sobre el cálculo de
   * NODO: es lo que el distribuidor efectivamente cobra.
   */
  quotedVatUSD?: number;
  quotedInternosUSD?: number;
  /** Recargos/descuentos del portal que no son impuestos (New Tree: interés, descuento). */
  quotedOtherUSD?: number;
  /** El % lo cargó el comercio en Configuración y pisa lo que cotice el portal. */
  manual?: boolean;
};

const EMPTY_TOTALS: Totals = {
  subtotalUSD: 0,
  ivaUSD: 0,
  internosUSD: 0,
  iibbUSD: 0,
  otherUSD: 0,
  shippingUSD: 0,
  quotedShipping: false,
  taxUSD: 0,
  totalUSD: 0,
  itemCount: 0,
  productCount: 0,
  perceptionLines: [],
  portalSources: {},
  reconciliations: [],
};

/** Diferencias menores a esto son redondeo de centavos entre renglones, no un cargo. */
const RECONCILE_TOLERANCE_USD = 0.05;

function mergePortalSources(
  a: Totals["portalSources"],
  b: Totals["portalSources"]
): Totals["portalSources"] {
  const out: Totals["portalSources"] = { ...a };
  for (const [k, v] of Object.entries(b) as [SummaryComponent, string[]][]) {
    out[k] = [...(out[k] ?? []), ...v];
  }
  return out;
}

function cartPerception(item: CartItem, siblings: CartItem[], extra?: TaxExtra): TaxLine | null {
  if (item.channel === "offline") return null;
  const quoted = linePerceptionFromOrder(item, siblings, extra);
  if (quoted && quoted.unitAmount > 0.0001) return quoted;
  if (priceModeForCartItem(item) === "offline") return null;
  const pct = extra?.percepcionPercent ?? getIibbRatePercent(item.provider);
  if (pct == null || pct <= 0) return null;
  const unitNet = parsePrice(item.price);
  if (unitNet <= 0) return null;
  return {
    kind: "iibb",
    label: extra?.perceptionLines?.[0]?.label || "Percepciones",
    percent: pct,
    unitAmount: Math.round(unitNet * (pct / 100) * 10000) / 10000,
  };
}

export default function CartPage() {
  return (
    <Suspense fallback={<div className="flex h-full items-center justify-center text-surface-500 text-sm">Cargando carrito…</div>}>
      <CartPageInner />
    </Suspense>
  );
}

function CartPageInner() {
  // La página trabaja sobre lo que entra al pedido: con el filtro «Productos de»
  // (lib/cartPeople.ts) solo las unidades de esas personas. Al pedir o quitar,
  // sale solo eso del carrito; lo del resto queda.
  const {
    orderItems: items, schemes, orderOnlineByProvider: onlineByProvider, orderOfflineByProvider: offlineByProvider,
    setOrderQty: setQty, removeFromOrder: remove, consumeOrdered: clearProvider, hydrated,
    orderFilter, setOrderFilter, items: allItems,
  } = useCart();
  const clear = useCallback((channel?: "online" | "offline") => clearProvider(undefined, channel), [clearProvider]);
  const onlineCount = useMemo(
    () => items.filter((it) => it.channel !== "offline").reduce((sum, it) => sum + it.qty, 0),
    [items]
  );
  const offlineCount = useMemo(
    () => items.filter((it) => it.channel === "offline").reduce((sum, it) => sum + it.qty, 0),
    [items]
  );
  const filtering = isFiltering(orderFilter);
  const searchParams = useSearchParams();
  const { currency, withIva, convert, currentRate, dollarLabel, dollarType } = usePrefs();
  const iibbEpoch = useIibbRatesEpoch();
  const retailer = useIsRetailer();
  const policies = usePurchasePolicies();
  const { providers: myProviders } = useMyProviders();
  // NODO Base arma el carrito igual, pero no manda al portal: genera el pedido en
  // Nodo y el mensaje para el vendedor. El backend corta el checkout de todos modos.
  const { subscription } = useSubscription();
  const directCheckout = capabilityAllowed(subscription, "directCheckout");
  const [generating, setGenerating] = useState<string | null>(null);
  const [channelTab, setChannelTab] = useState<"online" | "offline">("online");
  const [invidPreview, setInvidPreview] = useState<InvidCheckoutPreview | null>(null);
  const [elitPreview, setElitPreview] = useState<ElitCheckoutPreview | null>(null);
  const [distecnaPreview, setDistecnaPreview] = useState<DistecnaCheckoutPreview | null>(null);
  const [polytechPreview, setPolytechPreview] = useState<PolytechCheckoutPreview | null>(null);
  const [nbSnapshot, setNbSnapshot] = useState<NewBytesCartSnapshot | null>(null);
  // Envío elegido en el panel de NewBytes, en pesos (lo cobra NewBytes).
  const [nbShippingArs, setNbShippingArs] = useState<number | null>(null);

  const [confirmClear, setConfirmClear] = useState<"all" | string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pedidosOpen, setPedidosOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingOffline, setConfirmingOffline] = useState(false);
  const [confirmingList, setConfirmingList] = useState<string | null>(null);
  /** Locales con carrito por link (Compra Gamer) para lo que hay en el carrito. */
  const [retailCartReady, setRetailCartReady] = useState<Record<string, boolean>>({});
  // Distribuidores por lista que toman pedidos por WhatsApp: sus vendedores y el pedido listo para mandar.
  const [sellersByProvider, setSellersByProvider] = useState<Record<string, ProviderSeller[]>>({});
  const [waHandoff, setWaHandoff] = useState<{ provider: string; name: string; text: string; sellers: ProviderSeller[] } | null>(null);
  useEffect(() => {
    if (!activeTab.startsWith("LIST_") || activeTab.startsWith("LIST_RETAIL_") || activeTab in sellersByProvider) return;
    const provider = activeTab;
    myApi
      .providerSellers(provider)
      .then((res) => setSellersByProvider((prev) => ({ ...prev, [provider]: res.data?.sellers ?? [] })))
      .catch(() => setSellersByProvider((prev) => ({ ...prev, [provider]: [] })));
  }, [activeTab, sellersByProvider]);
  // Proveedores cuyos precios salen de una lista: el carrito no compra en ningún portal, arma un mensaje.
  const pricesFromList = (p: string) => providerPricesFromList(p, policies[p]?.priceChannel);
  const exportRef = useRef<HTMLDivElement>(null);
  const pedidosRef = useRef<HTMLDivElement>(null);
  const appliedProviderParam = useRef<string | null>(null);

  const viewByProvider = channelTab === "offline" ? offlineByProvider : onlineByProvider;
  const viewItems = useMemo(
    () => (channelTab === "offline" ? items.filter((it) => it.channel === "offline") : items.filter((it) => it.channel !== "offline")),
    [items, channelTab]
  );
  const anyOfflinePolicy = Object.values(policies).some((p) => p.acceptsOffline);
  const showOfflineTab = retailer;

  // Deep-link desde el flotante: /cart?provider=ELIT
  useEffect(() => {
    const raw = searchParams.get("provider");
    if (!raw) {
      appliedProviderParam.current = null;
      return;
    }
    const provider = raw.toUpperCase();
    if (appliedProviderParam.current === provider) return;
    const online = onlineByProvider[provider]?.length ?? 0;
    const offline = offlineByProvider[provider]?.length ?? 0;
    if (online === 0 && offline === 0) return;
    if (online === 0 && offline > 0) setChannelTab("offline");
    else setChannelTab("online");
    setActiveTab(provider);
    appliedProviderParam.current = provider;
  }, [searchParams, onlineByProvider, offlineByProvider]);

  useEffect(() => {
    if (activeTab !== "all" && !viewByProvider[activeTab]?.length) setActiveTab("all");
  }, [activeTab, viewByProvider]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const onBackgroundOrderCreated = useCallback((provider: PendingOrderProvider, message: string) => {
    setNotice(message);
    if (provider === "INVID") setInvidPreview(null);
    if (provider === "DISTECNA") setDistecnaPreview(null);
    if (provider === "POLYTECH") setPolytechPreview(null);
    setActiveTab("all");
    clearProvider(provider, "online");
  }, [clearProvider]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
      if (pedidosRef.current && !pedidosRef.current.contains(e.target as Node)) setPedidosOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const sortedProviders = useMemo(
    () => Object.keys(viewByProvider).sort(),
    [viewByProvider]
  );

  function totalsFor(its: CartItem[], extra?: TaxExtra, provider?: string): Totals {
    let subtotalUSD = 0, ivaUSD = 0, internosUSD = 0, iibbUSD = 0, otherUSD = 0;
    const perceptionLines: PerceptionLine[] = [...(extra?.perceptionLines ?? [])];
    const quotedLump = (extra?.perceptionsUSD ?? 0) > 0.0005;
    const estimatePct = channelTab !== "offline" && !quotedLump;
    void iibbEpoch;
    for (const it of its) {
      const pricing = purchaseLinePricing(it, policies[it.provider], priceModeForCartItem(it), it.qty);
      subtotalUSD += pricing.net;
      let lineIibb = 0;
      for (const line of pricing.lines) {
        const amt = line.unitAmount * it.qty;
        if (line.kind === "iva") ivaUSD += amt;
        else if (line.kind === "internos") internosUSD += amt;
        else if (line.kind === "iibb") {
          if (quotedLump) continue;
          lineIibb += amt;
          iibbUSD += amt;
          if (amt > 0.0005 && !extra?.perceptionLines?.length) {
            perceptionLines.push({ label: line.label || "Percepciones", amount: amt });
          }
        } else otherUSD += amt;
      }
      if (estimatePct && lineIibb <= 0.0005 && priceModeForCartItem(it) !== "offline") {
        const pct = extra?.percepcionPercent ?? getIibbRatePercent(it.provider);
        if (pct != null && pct > 0) {
          const amt = pricing.net * (pct / 100);
          if (amt > 0.0005) {
            iibbUSD += amt;
            if (!extra?.perceptionLines?.length) {
              perceptionLines.push({
                label: `Percepciones ${pct % 1 === 0 ? pct : pct.toFixed(1)}%`,
                amount: amt,
              });
            }
          }
        }
      }
    }
    const shippingUSD = extra?.shippingUSD ?? 0;
    const shippingIibb = shippingUSD * ((extra?.percepcionPercent ?? 0) / 100);
    iibbUSD += shippingIibb;
    if (extra?.perceptionsUSD) iibbUSD += extra.perceptionsUSD;

    // Lo que el portal cotizó reemplaza el cálculo propio, renglón por renglón.
    // Antes solo se tomaba su total y todo lo que no coincidía (internos que el
    // producto no traía, redondeos de IVA) terminaba en un "ajuste" sin nombre.
    const portalSources: Totals["portalSources"] = {};
    const src = (k: SummaryComponent) => {
      if (provider) portalSources[k] = [provider];
    };
    if (withIva && extra?.quotedVatUSD != null) {
      ivaUSD = extra.quotedVatUSD;
      src("iva");
    } else {
      ivaUSD += shippingUSD * 0.21;
    }
    if (withIva && extra?.quotedInternosUSD != null) {
      internosUSD = extra.quotedInternosUSD;
      src("internos");
    }
    if (withIva && extra?.quotedOtherUSD) {
      otherUSD += extra.quotedOtherUSD;
      src("otros");
    }
    if (withIva && (extra?.perceptionsUSD ?? 0) > 0.0005) src("iibb");
    if (extra?.shippingUSD != null) src("envio");

    const taxUSD = ivaUSD + internosUSD + iibbUSD + otherUSD;
    const calculadoUSD = withIva ? subtotalUSD + taxUSD + shippingUSD : subtotalUSD + shippingUSD;
    let totalUSD = calculadoUSD;
    const reconciliations: PortalReconciliation[] = [];
    // El total que muestra el carrito es el que cobra el portal. Si sus renglones
    // no lo explican, la diferencia se muestra con nombre, no se esconde.
    if (withIva && extra?.totalUSD != null && provider) {
      totalUSD = extra.totalUSD;
      const diffUSD = extra.totalUSD - calculadoUSD;
      if (Math.abs(diffUSD) >= RECONCILE_TOLERANCE_USD) {
        reconciliations.push({
          provider,
          quotedTotalUSD: extra.totalUSD,
          computedTotalUSD: calculadoUSD,
          diffUSD,
          breakdown: [
            { label: "Neto", amount: subtotalUSD },
            { label: "Envío", amount: shippingUSD },
            { label: "IVA", amount: ivaUSD },
            { label: "Imp. internos", amount: internosUSD },
            { label: "Percepciones", amount: iibbUSD },
            { label: "Otros", amount: otherUSD },
          ].filter((b) => b.amount > 0.0005),
        });
      }
    }
    return {
      subtotalUSD,
      ivaUSD,
      internosUSD,
      iibbUSD,
      otherUSD,
      shippingUSD,
      quotedShipping: extra?.shippingUSD != null,
      taxUSD,
      totalUSD,
      itemCount: its.reduce((s, it) => s + it.qty, 0),
      productCount: its.length,
      perceptionLines,
      portalSources,
      reconciliations,
    };
  }

  const invidLines = useMemo(() => cartLinesFromItems(onlineByProvider.INVID ?? []), [onlineByProvider.INVID]);
  const elitLines = useMemo(() => cartLinesFromItems(onlineByProvider.ELIT ?? []), [onlineByProvider.ELIT]);
  const nbLines = useMemo(() => cartLinesFromItems(onlineByProvider.NEW_BYTES ?? []), [onlineByProvider.NEW_BYTES]);
  const airLines = useMemo(() => cartLinesFromItems(onlineByProvider.AIR ?? []), [onlineByProvider.AIR]);
  const gnLines = useMemo(() => cartLinesFromItems(onlineByProvider.GRUPO_NUCLEO ?? []), [onlineByProvider.GRUPO_NUCLEO]);
  const ntLines = useMemo(() => cartLinesFromItems(onlineByProvider.NEW_TREE ?? []), [onlineByProvider.NEW_TREE]);
  const sbLines = useMemo(() => cartLinesFromItems(onlineByProvider.SOLUTION_BOX ?? []), [onlineByProvider.SOLUTION_BOX]);
  const dtLines = useMemo(() => cartLinesFromItems(onlineByProvider.DISTECNA ?? []), [onlineByProvider.DISTECNA]);
  const ptLines = useMemo(() => cartLinesFromItems(onlineByProvider.POLYTECH ?? []), [onlineByProvider.POLYTECH]);
  const warmEnabled = hydrated && channelTab === "online" && directCheckout;
  const invidWarm = useCheckoutWarmup("INVID", invidLines, warmEnabled);
  const elitWarm = useCheckoutWarmup("ELIT", elitLines, warmEnabled);
  const nbWarm = useCheckoutWarmup("NEW_BYTES", nbLines, warmEnabled);
  const airWarm = useCheckoutWarmup("AIR", airLines, warmEnabled);
  const gnWarm = useCheckoutWarmup("GRUPO_NUCLEO", gnLines, warmEnabled);
  const ntWarm = useCheckoutWarmup("NEW_TREE", ntLines, warmEnabled);
  const sbWarm = useCheckoutWarmup("SOLUTION_BOX", sbLines, warmEnabled);
  const dtWarm = useCheckoutWarmup("DISTECNA", dtLines, warmEnabled);
  const ptWarm = useCheckoutWarmup("POLYTECH", ptLines, warmEnabled);
  useWarmAllCheckoutCarts(onlineByProvider, warmEnabled);

  const invidQuoted = invidPreview ?? (invidWarm.status === "ready" ? invidWarm.data?.preview ?? null : null);
  const elitQuoted = elitPreview ?? (elitWarm.status === "ready" ? elitWarm.data?.preview ?? null : null);
  const nbQuoted = nbSnapshot ?? (nbWarm.status === "ready" ? nbWarm.data?.preview ?? null : null);
  const airQuoted: AirCheckoutPreview | null =
    airWarm.status === "ready" ? airWarm.data?.preview ?? null : null;
  const warmSnap: Record<string, { status: string }> = {
    INVID: invidWarm,
    ELIT: elitWarm,
    NEW_BYTES: nbWarm,
    AIR: airWarm,
    GRUPO_NUCLEO: gnWarm,
    NEW_TREE: ntWarm,
    SOLUTION_BOX: sbWarm,
    DISTECNA: dtWarm,
    POLYTECH: ptWarm,
  };

  // Un 0 o ausente en el desglose del portal no es "cotizó cero": New Bytes
  // manda `iva: 0` con un total que sí lo incluye. Solo se toma lo que trae valor.
  const quotedAmount = (n: number | null | undefined) =>
    typeof n === "number" && Number.isFinite(n) && n > 0.0005 ? n : undefined;

  const invidExtra: TaxExtra | undefined = invidQuoted
    ? {
        shippingUSD: invidQuoted.shippingCost ?? 0,
        percepcionPercent: invidQuoted.percepcionPercent ?? 0,
        quotedVatUSD: quotedAmount(invidQuoted.iva),
        quotedInternosUSD: quotedAmount(invidQuoted.impuestos),
        totalUSD: quotedAmount(invidQuoted.total),
      }
    : undefined;
  const elitExtra: TaxExtra | undefined = elitQuoted
    ? {
        shippingUSD: elitQuoted.shippingCost ?? 0,
        perceptionsUSD: elitQuoted.perceptions ?? 0,
        perceptionLines: elitQuoted.perceptionLines ?? [],
        quotedVatUSD: quotedAmount(elitQuoted.vat),
        quotedInternosUSD: quotedAmount(elitQuoted.internalTax),
        totalUSD: elitQuoted.total,
      }
    : undefined;
  // NewBytes cotiza el envío en pesos; el carrito suma en dólares.
  const nbShippingUSD =
    nbShippingArs != null && currentRate?.venta ? nbShippingArs / currentRate.venta : undefined;
  const nbExtra: TaxExtra | undefined = nbQuoted
    ? {
        shippingUSD: nbShippingUSD,
        perceptionsUSD: nbQuoted.perceptions ?? 0,
        perceptionLines: nbQuoted.perceptionLines ?? [],
        quotedVatUSD: quotedAmount(nbQuoted.iva),
        // El total del portal no trae el envío: se suma el que se eligió.
        totalUSD: nbQuoted.total != null ? nbQuoted.total + (nbShippingUSD ?? 0) : undefined,
      }
    : undefined;
  /**
   * Percepción de Air: solo la que Air informa.
   *
   * Antes, cuando no venía el dato, se tomaba como percepción todo lo que
   * sobraba de la cotización (total menos neto, IVA e internos). Ahí cae
   * cualquier cosa que Air cobre y nosotros no descontemos —envío, redondeos,
   * otro impuesto—, así que aparecían percepciones que no existen; peor todavía,
   * ese sobrante se aprendía como alícuota del proveedor y después se aplicaba
   * en la búsqueda. Ahora se toma el desglose completo de Air (IVA 21 + 10,5,
   * internos, percepción) y si algo queda afuera se muestra como diferencia
   * con nombre, no como percepción.
   */
  const airPerc =
    airQuoted != null && typeof airQuoted.perceptions === "number" && airQuoted.perceptions > 0.0005
      ? airQuoted.perceptions
      : 0;
  const airExtra: TaxExtra | undefined = airQuoted
    ? {
        perceptionsUSD: airPerc > 0.0005 ? airPerc : 0,
        perceptionLines:
          airPerc > 0.0005 ? [{ label: "Percepciones", amount: airPerc }] : [],
        quotedVatUSD: quotedAmount((airQuoted.iva21 ?? 0) + (airQuoted.iva105 ?? 0)),
        quotedInternosUSD: quotedAmount(airQuoted.ii),
        totalUSD: airQuoted.total,
      }
    : undefined;

  const ntQuoted = ntWarm.status === "ready" ? ntWarm.data?.preview ?? null : null;
  const ntExtra: TaxExtra | undefined = ntQuoted
    ? {
        perceptionsUSD: ntQuoted.perceptions ?? 0,
        perceptionLines:
          (ntQuoted.perceptions ?? 0) > 0.0005
            ? [{ label: "Percepciones", amount: ntQuoted.perceptions }]
            : [],
        quotedVatUSD: quotedAmount(ntQuoted.vat),
        // Recargo por forma de pago menos descuento: no es impuesto, pero está en el total.
        quotedOtherUSD: (ntQuoted.interest ?? 0) - (ntQuoted.discount ?? 0) || undefined,
        totalUSD: ntQuoted.total,
      }
    : undefined;

  const sbQuoted = sbWarm.status === "ready" ? sbWarm.data?.preview ?? null : null;
  const sbExtra: TaxExtra | undefined = sbQuoted
    ? {
        shippingUSD: sbQuoted.shippingCost ?? 0,
        perceptionsUSD: sbQuoted.perceptions ?? 0,
        perceptionLines: sbQuoted.perceptionLines ?? [],
        quotedVatUSD: quotedAmount(sbQuoted.vat),
        quotedInternosUSD: quotedAmount(sbQuoted.internalTax),
        totalUSD: quotedAmount(sbQuoted.total),
      }
    : undefined;

  const dtQuoted = distecnaPreview ?? (dtWarm.status === "ready" ? dtWarm.data?.preview ?? null : null);
  const dtExtra: TaxExtra | undefined = dtQuoted
    ? {
        quotedVatUSD: quotedAmount(dtQuoted.vat),
        quotedInternosUSD: quotedAmount(dtQuoted.internals),
        totalUSD: quotedAmount(dtQuoted.total),
      }
    : undefined;

  const ptQuoted = polytechPreview ?? (ptWarm.status === "ready" ? ptWarm.data?.preview ?? null : null);
  const ptExtra: TaxExtra | undefined = ptQuoted
    ? {
        perceptionsUSD: ptQuoted.perceptionsAmount ?? 0,
        perceptionLines: ptQuoted.perceptionLines ?? [],
        quotedVatUSD: quotedAmount(ptQuoted.vat),
        totalUSD: quotedAmount(ptQuoted.total),
      }
    : undefined;

  const quoteForStock: Record<string, QuoteForStock | null> = {
    INVID: invidQuoted,
    ELIT: elitQuoted,
    NEW_BYTES: nbQuoted,
    AIR: airQuoted,
    NEW_TREE: ntQuoted,
    SOLUTION_BOX: sbQuoted,
    DISTECNA: dtQuoted,
    POLYTECH: ptQuoted,
  } as Record<string, QuoteForStock | null>;
  const stockIssues = useMemo(() => {
    const m: Record<string, Map<string, StockIssue>> = {};
    if (channelTab !== "online") return m;
    for (const [p, its] of Object.entries(onlineByProvider)) m[p] = stockIssuesFor(its, quoteForStock[p]);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelTab, onlineByProvider, invidQuoted, elitQuoted, nbQuoted, airQuoted, ntQuoted, sbQuoted, dtQuoted, ptQuoted]);
  /** Lo que entra en el pedido: sin lo que el distribuidor no tiene en stock. */
  const orderable = (p: string, its: CartItem[]) =>
    channelTab === "online" ? orderableItems(its, stockIssues[p] ?? new Map()) : its;

  function extraFor(provider: string): TaxExtra | undefined {
    if (channelTab === "offline") return undefined;
    // El % de IIBB cargado en Configuración del distribuidor pisa lo que cotice
    // su portal: se conserva solo el envío cotizado y se descarta la percepción.
    const manualPct = policies[provider]?.manualIibbPercent;
    if (manualPct != null) {
      const quotedShipping =
        provider === "INVID" ? invidExtra?.shippingUSD
        : provider === "ELIT" ? elitExtra?.shippingUSD
        : provider === "NEW_BYTES" ? nbExtra?.shippingUSD
        : provider === "AIR" ? airExtra?.shippingUSD
        : provider === "SOLUTION_BOX" ? sbExtra?.shippingUSD
        : provider === "NEW_TREE" ? ntExtra?.shippingUSD
        : provider === "DISTECNA" ? dtExtra?.shippingUSD
        : provider === "POLYTECH" ? ptExtra?.shippingUSD
        : undefined;
      return {
        shippingUSD: quotedShipping ?? 0,
        percepcionPercent: Math.max(0, manualPct),
        manual: true,
      };
    }
    const cfgPct = getIibbRatePercent(provider);
    const cfg: TaxExtra | undefined =
      cfgPct != null && cfgPct > 0 ? { percepcionPercent: cfgPct } : undefined;
    const hasScheme = (onlineByProvider[provider] ?? []).some((it) => it.schemeId);
    if (hasScheme) return cfg;
    let quoted: TaxExtra | undefined;
    if (provider === "INVID") quoted = invidExtra;
    else if (provider === "ELIT") quoted = elitExtra;
    else if (provider === "NEW_BYTES") quoted = nbExtra;
    else if (provider === "AIR") quoted = airExtra;
    else if (provider === "SOLUTION_BOX") quoted = sbExtra;
    else if (provider === "NEW_TREE") quoted = ntExtra;
    else if (provider === "DISTECNA") quoted = dtExtra;
    else if (provider === "POLYTECH") quoted = ptExtra;
    const quotedHasPerc =
      quoted != null &&
      ((quoted.perceptionsUSD ?? 0) > 0.0005 || (quoted.percepcionPercent ?? 0) > 0);
    if (quotedHasPerc) return quoted;
    if (!quoted) return cfg;
    // Air a veces cotiza sin leftover de percepción: se mezcla el % configurado.
    if (provider === "AIR" && cfg) return { ...quoted, percepcionPercent: cfg.percepcionPercent };
    return quoted;
  }

  useEffect(() => {
    if ((invidQuoted?.percepcionPercent ?? 0) > 0) {
      rememberIibbRate("INVID", invidQuoted!.percepcionPercent!);
    }
  }, [invidQuoted]);
  useEffect(() => {
    if (!elitQuoted) return;
    const perc = elitQuoted.perceptions ?? 0;
    const net = elitQuoted.subtotal ?? 0;
    if (perc > 0.0005 && net > 0) {
      rememberIibbRate("ELIT", (perc / net) * 100);
    }
  }, [elitQuoted]);
  useEffect(() => {
    if (!nbQuoted) return;
    const perc = nbQuoted.perceptions ?? 0;
    const net = nbQuoted.subtotal ?? 0;
    if (perc > 0.0005 && net > 0) {
      rememberIibbRate("NEW_BYTES", (perc / net) * 100);
    }
  }, [nbQuoted]);
  useEffect(() => {
    if (!airQuoted) return;
    const perc = airPerc;
    const net = airQuoted.subtotal ?? 0;
    if (perc > 0.0005 && net > 0) {
      rememberIibbRate("AIR", (perc / net) * 100);
    }
  }, [airQuoted, airPerc]);
  useEffect(() => {
    if (!ptQuoted) return;
    const perc = ptQuoted.perceptionsAmount ?? 0;
    const net = ptQuoted.subtotal ?? 0;
    if (perc > 0.0005 && net > 0) {
      rememberIibbRate("POLYTECH", (perc / net) * 100);
    }
  }, [ptQuoted]);
  useEffect(() => {
    if (!sbQuoted) return;
    const perc = sbQuoted.perceptions ?? 0;
    const net = sbQuoted.subtotal ?? 0;
    if (perc > 0.0005 && net > 0) {
      rememberIibbRate("SOLUTION_BOX", (perc / net) * 100);
    }
  }, [sbQuoted]);
  useEffect(() => {
    if (!ntQuoted) return;
    const perc = ntQuoted.perceptions ?? 0;
    const net = ntQuoted.subtotal ?? 0;
    if (perc > 0.0005 && net > 0) {
      rememberIibbRate("NEW_TREE", (perc / net) * 100);
    }
  }, [ntQuoted]);

  const grand = useMemo(() => {
    const tot = totalsFor(viewItems);
    const parts = Object.entries(viewByProvider).map(([p, its]) => totalsFor(orderable(p, its), extraFor(p), p));
    if (parts.length === 0) return tot;
    return parts.reduce((acc, t) => ({
      subtotalUSD: acc.subtotalUSD + t.subtotalUSD,
      ivaUSD: acc.ivaUSD + t.ivaUSD,
      internosUSD: acc.internosUSD + t.internosUSD,
      iibbUSD: acc.iibbUSD + t.iibbUSD,
      otherUSD: acc.otherUSD + t.otherUSD,
      shippingUSD: acc.shippingUSD + t.shippingUSD,
      quotedShipping: acc.quotedShipping || t.quotedShipping,
      taxUSD: acc.taxUSD + t.taxUSD,
      totalUSD: acc.totalUSD + t.totalUSD,
      portalSources: mergePortalSources(acc.portalSources, t.portalSources),
      reconciliations: [...acc.reconciliations, ...t.reconciliations],
      itemCount: acc.itemCount + t.itemCount,
      productCount: acc.productCount + t.productCount,
      perceptionLines: [...acc.perceptionLines, ...t.perceptionLines],
    }), { ...EMPTY_TOTALS });
  }, [viewItems, viewByProvider, withIva, invidQuoted, elitQuoted, nbQuoted, airQuoted, ntQuoted, sbQuoted, channelTab, policies, iibbEpoch, onlineByProvider, stockIssues]);
  const providerTotals = useMemo(() => {
    const m: Record<string, Totals> = {};
    for (const [p, its] of Object.entries(viewByProvider)) {
      m[p] = totalsFor(orderable(p, its), extraFor(p), p);
    }
    return m;
  }, [viewByProvider, withIva, invidQuoted, elitQuoted, nbQuoted, airQuoted, ntQuoted, sbQuoted, channelTab, policies, iibbEpoch, onlineByProvider, stockIssues]);

  function fmt(usd: number, digits = currency === "USD" ? 2 : 0) {
    if (currency === "USD") return formatUSD(usd);
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
    }).format(convert(usd).amount);
  }

  function buildWhatsAppText(scope: "all" | string = "all") {
    const tot = scope === "all" ? grand : providerTotals[scope];
    const date = new Date().toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
    const lines: string[] = [];
    lines.push(`*Cotización NODO*`);
    lines.push(date);
    if (currency === "ARS" && currentRate) {
      lines.push(`Dólar ${dollarLabel(dollarType)}: $${currentRate.venta.toLocaleString("es-AR")}`);
    }
    lines.push("");

    const providersToShow = scope === "all" ? sortedProviders : [scope];
    for (const prov of providersToShow) {
      const its = viewByProvider[prov];
      if (!its || its.length === 0) continue;
      const pt = providerTotals[prov];
      lines.push(`*${providerLabel(prov)}*`);
      for (const it of its) {
        const extra = extraFor(prov);
        const pricing = purchaseLinePricing(it, policies[it.provider], priceModeForCartItem(it), it.qty);
        const perc = cartPerception(it, its, extra);
        const pricedIibb = (taxByKind(pricing.lines, "iibb")?.unitAmount ?? 0) * it.qty;
        const quotedIibb = perc ? perc.unitAmount * it.qty : 0;
        const gross = pricing.gross - pricedIibb + quotedIibb;
        const unit = withIva ? gross / it.qty : pricing.unitNet;
        const subtotal = withIva ? gross : pricing.net;
        const nameTrim = it.name.length > 70 ? it.name.slice(0, 67) + "..." : it.name;
        const qtyBit = it.qty > 1 ? ` x${it.qty}` : "";
        lines.push(`• ${nameTrim}${qtyBit}`);
        const taxes = [
          ...pricing.lines.filter((l) => l.kind !== "iibb" && l.unitAmount > 0),
          ...(perc && perc.unitAmount > 0 ? [perc] : []),
        ]
          .map((l) => `${l.label} ${formatAlicuota(l.percent)} ${fmt(l.unitAmount * it.qty, 2)}`)
          .join(" · ");
        lines.push(`  ${fmt(unit, 2)} c/u  →  *${fmt(subtotal, 2)}*`);
        if (taxes) lines.push(`  ${taxes}`);
      }
      lines.push(`Subtotal ${providerLabel(prov)}: *${fmt(pt.totalUSD)}*`);
      lines.push("");
    }

    lines.push(`*TOTAL*`);
    lines.push(`Neto: ${fmt(tot.subtotalUSD)}`);
    if (tot.shippingUSD > 0.004) lines.push(`Envío: ${fmt(tot.shippingUSD, 2)}`);
    if (withIva) {
      if (tot.ivaUSD > 0) lines.push(`IVA: ${fmt(tot.ivaUSD, 2)}`);
      if (tot.internosUSD > 0) lines.push(`Imp. internos: ${fmt(tot.internosUSD, 2)}`);
      if (tot.iibbUSD > 0) {
        const percLabel = perceptionGroupLabel(tot.perceptionLines.length ? tot.perceptionLines : [{ label: "Percepciones", amount: tot.iibbUSD }]);
        lines.push(`${percLabel}: ${fmt(tot.iibbUSD, 2)}`);
      }
      if (tot.otherUSD > 0.004) lines.push(`Otros cargos: ${fmt(tot.otherUSD, 2)}`);
    }
    lines.push(`*TOTAL: ${fmt(tot.totalUSD)}*${withIva ? "" : " (sin impuestos)"}`);
    if (currency === "ARS") lines.push(`(${formatUSD(tot.totalUSD)} USD)`);
    return lines.join("\n");
  }

  function sellerMessageText(): string | null {
    const sellers: Record<string, string | null> = {};
    const providerLabels: Record<string, string> = {};
    for (const p of myProviders) {
      sellers[p.provider] = p.accountManager?.name ?? null;
      providerLabels[p.provider] = p.name;
    }
    const txt = buildSellerMessage({
      scopeProvider: activeTab === "all" ? undefined : activeTab,
      items: viewItems,
      policies,
      clientName: getTenant()?.name ?? null,
      sellers,
      providerLabels,
      quoteRate: currentRate?.venta ?? null,
    });
    return txt || null;
  }

  async function copySellerMessage() {
    const txt = sellerMessageText();
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setExportOpen(false);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* ignore */ }
  }

  async function confirmOfflineOrder() {
    const groups = offlineOrdersFromCart(viewItems, policies, currentRate?.venta);
    if (groups.length === 0) return;
    setConfirmingOffline(true);
    setNotice(null);
    try {
      const res = await ordersApi.createOffline(groups);
      const held = heldForApproval(res.data);
      if (!held) await copySellerMessage();
      if (activeTab === "all") clear("offline");
      else clearProvider(activeTab, "offline");
      setActiveTab("all");
      setNotice(held ? "Pedido guardado en Nodo, esperando la aprobación del dueño o un administrador. Cuando lo aprueben, lo ves en Pedidos y ahí copiás el mensaje para el vendedor." : "Pedido guardado en Nodo como aprobado. El mensaje quedó copiado para el vendedor. Si cambia algo, lo editás en Pedidos.");
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice(msg || "No se pudo guardar el pedido offline");
    } finally {
      setConfirmingOffline(false);
    }
  }

  /** Proveedor que cotiza por lista: se registra en Nodo con el modo de precio de cada línea y se copia el mensaje. */
  async function confirmListOrder(provider: string, opts: { retailCart?: boolean } = {}): Promise<boolean> {
    const groups = messageOrdersFromCart(viewItems, policies, provider, currentRate?.venta);
    if (groups.length === 0) return false;
    setConfirmingList(provider);
    setNotice(null);
    const store = myProviders.find((mp) => mp.provider === provider);
    const waSellers = sellersByProvider[provider] ?? [];
    // El mensaje se arma antes de vaciar el carrito.
    const waText =
      waSellers.length && !opts.retailCart && !store?.storefront
        ? buildArsSellerMessage({
            provider,
            providerLabel: store?.name ?? providerLabel(provider),
            items: viewItems,
            policy: policies[provider],
            clientName: getTenant()?.name ?? null,
            quoteRate: currentRate?.venta ?? null,
          }) ?? sellerMessageText()
        : null;
    try {
      const res = await ordersApi.createOffline(groups);
      const held = heldForApproval(res.data);
      clearProvider(provider, channelTab);
      setActiveTab("all");
      // Local con carrito por link: el pedido queda en NODO y la compra se termina en su web.
      if (opts.retailCart) {
        setNotice(
          held
            ? `Pedido guardado, esperando la aprobación del dueño o un administrador. Cuando lo aprueben, armás el carrito en ${store?.name ?? "el local"}.`
            : `Pedido guardado en Nodo. Se abrió ${store?.name ?? "el local"} con los productos cargados: terminá la compra ahí.`
        );
        return !held;
      }
      // Tienda de otro comercio: el pedido le llega por NODO y la tienda lo confirma.
      if (store?.storefront) {
        setNotice(
          held
            ? `Pedido guardado, esperando la aprobación del dueño o un administrador. Cuando lo aprueben, le llega a ${store.name}.`
            : `Le enviamos el pedido a ${store.name}. Te avisamos cuando lo confirme; lo seguís en Pedidos.`
        );
        return true;
      }
      if (waText) {
        const name = store?.name ?? providerLabel(provider);
        if (!held) setWaHandoff({ provider, name, text: waText, sellers: waSellers });
        setNotice(held ? "Pedido guardado en Nodo, esperando la aprobación del dueño o un administrador. Cuando lo aprueben, lo ves en Pedidos y ahí copiás el mensaje para el vendedor." : `Pedido guardado en Nodo. Elegí a qué vendedor de ${name} mandárselo por WhatsApp.`);
        return true;
      }
      if (!held) await copySellerMessage();
      setNotice(held ? "Pedido guardado en Nodo, esperando la aprobación del dueño o un administrador. Cuando lo aprueben, lo ves en Pedidos y ahí copiás el mensaje para el vendedor." : "Pedido guardado en Nodo. El mensaje quedó copiado para mandárselo al vendedor. Si cambia algo, lo editás en Pedidos.");
      return true;
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice(msg || "No se pudo guardar el pedido");
      return false;
    } finally {
      setConfirmingList(null);
    }
  }

  /**
   * Plan sin checkout directo: registra el pedido en Nodo (uno por distribuidor) y
   * copia el mensaje. Es el mismo pedido por mensaje de los proveedores por lista.
   */
  async function generateManualOrders(scope: "all" | string) {
    const providers = scope === "all" ? sortedProviders.filter((p) => (onlineByProvider[p]?.length ?? 0) > 0) : [scope];
    const groups = providers.flatMap((p) => messageOrdersFromCart(viewItems, policies, p, currentRate?.venta));
    if (groups.length === 0) return;
    setGenerating(scope);
    setNotice(null);
    try {
      const res = await ordersApi.createOffline(groups);
      const held = heldForApproval(res.data);
      if (!held) await copySellerMessage();
      if (scope === "all") clear("online");
      else clearProvider(scope, "online");
      setActiveTab("all");
      setNotice(
        held
          ? "Pedido guardado en Nodo, esperando la aprobación del dueño o un administrador. Cuando lo aprueben, lo ves en Pedidos y ahí copiás el mensaje para el vendedor."
          : groups.length === 1
          ? "Pedido generado en Nodo. El mensaje quedó copiado para mandárselo al vendedor (o compartilo por WhatsApp)."
          : `${groups.length} pedidos generados en Nodo, uno por distribuidor. El mensaje quedó copiado para los vendedores.`
      );
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice(msg || "No se pudo generar el pedido");
    } finally {
      setGenerating(null);
    }
  }

  async function copyForWhatsApp() {
    const txt = buildWhatsAppText(activeTab);
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setExportOpen(false);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const blob = new Blob([txt], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cotizacion-whatsapp.txt";
      a.click();
      URL.revokeObjectURL(url);
    }
  }

  function shareWhatsApp() {
    window.open(`https://wa.me/?text=${encodeURIComponent(buildWhatsAppText(activeTab))}`, "_blank");
    setExportOpen(false);
  }

  function exportCSV() {
    const rows = [
      ["Proveedor", "ID", "Producto", "Cantidad", "Neto USD", "IVA %", "IVA USD", "Internos %", "Internos USD", "Perc. %", "Perc. USD", "Final USD"],
      ...viewItems.map((it) => {
        const siblings = viewByProvider[it.provider] ?? [it];
        const extra = extraFor(it.provider);
        const pricing = purchaseLinePricing(it, policies[it.provider], priceModeForCartItem(it), it.qty);
        const taxLines = pricing.lines;
        const iva = taxByKind(taxLines, "iva");
        const internos = taxByKind(taxLines, "internos");
        const iibb = cartPerception(it, siblings, extra);
        const onProduct = (taxByKind(taxLines, "iibb")?.unitAmount ?? 0) > 0.0001;
        const gross = pricing.gross + (!onProduct && iibb ? iibb.unitAmount * it.qty : 0);
        return [
          csvText(it.provider), csvText(it.externalId), csvText(it.name),
          String(it.qty),
          pricing.net.toFixed(2),
          iva?.percent ?? "",
          ((iva?.unitAmount ?? 0) * it.qty).toFixed(2),
          internos?.percent ?? "",
          ((internos?.unitAmount ?? 0) * it.qty).toFixed(2),
          iibb?.percent ?? "",
          ((iibb?.unitAmount ?? 0) * it.qty).toFixed(2),
          gross.toFixed(2),
        ];
      }),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cotizacion-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportOpen(false);
  }

  function exportJSON() {
    const data = {
      generatedAt: new Date().toISOString(),
      currency,
      withIva,
      dollarRate: currentRate?.venta,
      dollarType,
      items: viewItems.map((it) => {
        const siblings = viewByProvider[it.provider] ?? [it];
        const extra = extraFor(it.provider);
        const pricing = purchaseLinePricing(it, policies[it.provider], priceModeForCartItem(it), it.qty);
        const perc = cartPerception(it, siblings, extra);
        const onProduct = (taxByKind(pricing.lines, "iibb")?.unitAmount ?? 0) > 0.0001;
        return {
          provider: it.provider,
          externalId: it.externalId,
          name: it.name,
          qty: it.qty,
          channel: it.channel,
          schemeId: it.schemeId,
          unitNetUSD: pricing.unitNet,
          taxes: pricing.lines,
          perception: perc,
          lineGrossUSD: pricing.gross + (!onProduct && perc ? perc.unitAmount * it.qty : 0),
        };
      }),
      totals: grand,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cotizacion-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportOpen(false);
  }

  const tabsToShow: Array<{ key: string; label: string; count: number }> = [
    { key: "all", label: "Todos", count: channelTab === "offline" ? offlineCount : onlineCount },
    ...sortedProviders.map((p) => ({
      key: p,
      label: providerLabel(p),
      count: viewByProvider[p].reduce((s, it) => s + it.qty, 0),
    })),
  ];

  const shownItems = activeTab === "all" ? viewItems : viewByProvider[activeTab] || [];
  const shownTotals = (activeTab === "all" ? grand : providerTotals[activeTab]) ?? EMPTY_TOTALS;

  return (
    <>
          <header className="flex-shrink-0 border-b border-surface-800 px-5 lg:px-8 py-3.5 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-lg font-semibold tracking-tight text-white">
                {channelTab === "offline" ? "Pedido offline" : "Cotización"}
              </h1>
              <p className="text-xs text-surface-500 mt-0.5 tabular-nums">
                {viewItems.length === 0
                  ? channelTab === "offline" ? "Sin productos offline" : "Sin productos"
                  : `${viewItems.length} ${viewItems.length === 1 ? "línea" : "líneas"} · ${shownTotals.itemCount} ${shownTotals.itemCount === 1 ? "unidad" : "unidades"} · ${sortedProviders.length} ${sortedProviders.length === 1 ? "proveedor" : "proveedores"}`}
              </p>
              {viewItems.length > 0 && (
                <p className="text-[11px] text-surface-500 mt-1">
                  Cada distribuidor vinculado ve solo sus propios productos de este carrito. Lo que armás con otros queda privado.
                </p>
              )}
              {showOfflineTab && (
                <div className="flex gap-1 mt-2">
                  <button
                    type="button"
                    onClick={() => { setChannelTab("online"); setActiveTab("all"); }}
                    className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border ${
                      channelTab === "online"
                        ? "border-brand-500 text-brand-300 bg-brand-500/10"
                        : "border-surface-700 text-surface-500 hover:text-surface-200"
                    }`}
                  >
                    <ShoppingCart className="w-3 h-3" />
                    Online
                    <span className="tabular-nums">{onlineCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setChannelTab("offline"); setActiveTab("all"); }}
                    className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border ${
                      channelTab === "offline"
                        ? "border-amber-500 text-amber-300 bg-amber-500/10"
                        : "border-surface-700 text-surface-500 hover:text-surface-200"
                    }`}
                  >
                    <StickyNote className="w-3 h-3" />
                    Offline
                    <span className="tabular-nums">{offlineCount}</span>
                  </button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 justify-end">
              <OrderPeopleFilter />
              <PurchaseHistoryButton />
              <PrefsPanel />
              <div className="relative" ref={pedidosRef}>
                <button
                  onClick={() => setPedidosOpen((v) => !v)}
                  className="flex items-center gap-1.5 text-sm text-surface-300 hover:text-white border border-surface-700 hover:border-surface-500 rounded-sm px-3 py-1.5 transition-colors"
                  aria-label="Pedidos"
                >
                  <History className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Pedidos</span>
                  <ChevronDown className="w-3 h-3 text-surface-500" />
                </button>
                {pedidosOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-64 bg-surface-950 border border-surface-800 shadow-xl z-30 py-1 max-h-80 overflow-y-auto">
                    <p className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-[0.16em] text-surface-500">Historial</p>
                    {myProviders.filter((mp) => mp.linked && mp.configured !== false && !mp.storefront && providerHasOrderHistory(mp.provider, pricesFromList(mp.provider))).map((mp) => mp.provider).map((p) => (
                      <Link
                        key={p}
                        href={providerOrdersHref(p, pricesFromList(p))}
                        onClick={() => setPedidosOpen(false)}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-surface-200 hover:bg-surface-900"
                      >
                        <ProviderBadge provider={p} variant="inline" size="sm" />
                        <span className="text-[11px] text-surface-500">Pedidos</span>
                      </Link>
                    ))}
                    <div className="h-px bg-surface-800 my-1" />
                    <p className="px-3 pt-1.5 pb-1 text-[10px] uppercase tracking-[0.16em] text-surface-500">Distribuidores</p>
                    {myProviders.filter((mp) => mp.linked && mp.configured !== false && !mp.storefront && !providerHasOrderHistory(mp.provider, pricesFromList(mp.provider))).map((mp) => mp.provider).map((p) => (
                      <Link
                        key={p}
                        href={providerOrdersHref(p)}
                        onClick={() => setPedidosOpen(false)}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-surface-300 hover:bg-surface-900"
                      >
                        <ProviderBadge provider={p} variant="inline" size="sm" />
                        <span className="text-[11px] text-surface-600">Cuenta</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              {viewItems.length > 0 && (
                <>
                  <div className="relative" ref={exportRef}>
                    <button
                      onClick={() => setExportOpen((v) => !v)}
                      className="flex items-center gap-1.5 text-sm text-surface-300 hover:text-white border border-surface-700 hover:border-surface-500 rounded-md px-3 py-1.5 transition-colors"
                      aria-label={copied ? "Copiado" : "Exportar"}
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Download className="w-3.5 h-3.5" />}
                      <span className="hidden sm:inline">{copied ? "Copiado" : "Exportar"}</span>
                      <ChevronDown className="w-3 h-3 text-surface-500" />
                    </button>
                    {exportOpen && (
                      <div className="absolute right-0 top-full mt-1.5 w-56 bg-surface-900 border border-surface-700 rounded-md shadow-xl z-30 py-1">
                        <button onClick={() => void copySellerMessage()} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-surface-200 hover:bg-surface-800">
                          <Copy className="w-3.5 h-3.5 text-surface-500" /> Mensaje para el vendedor
                        </button>
                        <button onClick={copyForWhatsApp} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-surface-200 hover:bg-surface-800">
                          <Copy className="w-3.5 h-3.5 text-surface-500" /> Copiar cotización
                        </button>
                        <button onClick={shareWhatsApp} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-surface-200 hover:bg-surface-800">
                          <MessageCircle className="w-3.5 h-3.5 text-surface-500" /> Abrir WhatsApp
                        </button>
                        <div className="h-px bg-surface-800 my-1" />
                        <button onClick={exportCSV} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-surface-200 hover:bg-surface-800">
                          <FileText className="w-3.5 h-3.5 text-surface-500" /> CSV
                        </button>
                        <button onClick={exportJSON} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-surface-200 hover:bg-surface-800">
                          <Download className="w-3.5 h-3.5 text-surface-500" /> JSON
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => setConfirmClear("all")}
                    className="flex items-center gap-1.5 text-sm text-surface-500 hover:text-red-400 border border-transparent hover:border-red-500/30 rounded-md px-3 py-1.5 transition-colors"
                    aria-label="Vaciar"
                  >
                    <Trash2 className="w-3.5 h-3.5 sm:hidden" />
                    <span className="hidden sm:inline">Vaciar</span>
                  </button>
                </>
              )}
            </div>
          </header>

          {waHandoff && (
            <WhatsAppSellerPicker
              provider={waHandoff.provider}
              providerName={waHandoff.name}
              text={waHandoff.text}
              sellers={waHandoff.sellers}
              onClose={() => setWaHandoff(null)}
            />
          )}
          {notice && (
            <div className={`flex-shrink-0 px-5 lg:px-8 py-2.5 text-sm border-b ${
              notice.startsWith("No se pudo")
                ? "text-red-300 bg-red-500/10 border-red-500/20"
                : "text-emerald-300 bg-emerald-500/10 border-emerald-500/20"
            }`}>
              {notice}
              {notice.includes("Pedidos") && (
                <>
                  {" "}
                  <Link href="/pedidos" className="underline underline-offset-2 text-white">Ir a Pedidos</Link>
                </>
              )}
            </div>
          )}

          <div className="flex-shrink-0 px-5 lg:px-8 pt-3 empty:hidden">
            <PendingOrdersBanner onCreated={onBackgroundOrderCreated} />
          </div>

          {filtering && items.length === 0 && allItems.length > 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
              <p className="text-base text-surface-200">Ninguna de estas personas tiene productos en el carrito</p>
              <p className="text-sm text-surface-500 mt-2 max-w-md">
                El resto del carrito sigue igual. Cambiá el filtro de «Productos» para armar el pedido con lo de otras personas.
              </p>
              <button
                type="button"
                onClick={() => setOrderFilter({ mode: "all" })}
                className="mt-5 text-sm font-medium text-brand-400 hover:text-brand-300 border-b border-brand-400/40 pb-0.5"
              >
                Ver lo de todos
              </button>
            </div>
          ) : items.length === 0 && channelTab === "online" ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
              <p className="text-base text-surface-200">No hay productos en esta cotización</p>
              <p className="text-sm text-surface-500 mt-2 max-w-md">
                Agregá ítems desde la búsqueda. Cada línea muestra neto, IVA, imp. internos y percepciones.
              </p>
              <Link href="/search" className="mt-5 text-sm font-medium text-brand-400 hover:text-brand-300 border-b border-brand-400/40 pb-0.5">
                Ir a buscar
              </Link>
            </div>
          ) : viewItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
              <p className="text-base text-surface-200">
                {channelTab === "offline" ? "No hay productos en el pedido offline" : "No hay productos en el carrito online"}
              </p>
              <p className="text-sm text-surface-500 mt-2 max-w-md">
                {channelTab === "offline"
                  ? anyOfflinePolicy
                    ? "El pedido offline no se carga en el portal: se copia un mensaje para el vendedor."
                    : "Todavía no activaste el pedido offline. Entrá a un distribuidor → Configuración, marcá “Acepta pedidos offline” y elegí el IVA."
                  : "Los ítems offline están en la otra pestaña."}
              </p>
              {channelTab === "offline" && !anyOfflinePolicy && (
                <Link href="/proveedores" className="mt-5 text-sm font-medium text-amber-300 hover:text-amber-200 border-b border-amber-400/40 pb-0.5">
                  Ir a Proveedores
                </Link>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden min-w-0">
              <div className="flex-shrink-0 border-b border-surface-800 px-5 lg:px-8 bg-surface-950" data-tour="cart-list">
                <div className="flex gap-0 overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:thin]">
                  {tabsToShow.map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`relative flex-shrink-0 whitespace-nowrap text-sm px-3.5 py-3 transition-colors ${
                        activeTab === tab.key
                          ? "text-white"
                          : "text-surface-500 hover:text-surface-200"
                      }`}
                    >
                      {tab.label}
                      <span className="ml-1.5 text-xs tabular-nums text-surface-500">{tab.count}</span>
                      {activeTab === tab.key && (
                        <span className="pointer-events-none absolute inset-x-3 bottom-0 h-0.5 bg-brand-500" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
              <div className="flex-1 min-h-0 min-w-0 overflow-y-auto px-4 sm:px-5 lg:px-8 py-5 lg:py-6 flex flex-col gap-5">
                  {activeTab === "all" ? (
                  sortedProviders.map((prov) => (
                    <ProviderSection
                      key={prov}
                      provider={prov}
                      channel={channelTab}
                      items={viewByProvider[prov]}
                      schemes={schemes.filter((s) => s.provider === prov)}
                      stockIssues={channelTab === "online" ? stockIssues[prov] : undefined}
                      totals={providerTotals[prov]}
                      extra={extraFor(prov)}
                      fmt={fmt}
                      withIva={withIva}
                      setQty={setQty}
                      remove={remove}
                      onClearProvider={() => setConfirmClear(prov)}
                    />
                  ))
                ) : (
                  <ProviderSection
                    provider={activeTab}
                    channel={channelTab}
                    items={shownItems}
                    schemes={schemes.filter((s) => s.provider === activeTab)}
                    stockIssues={channelTab === "online" ? stockIssues[activeTab] : undefined}
                    totals={shownTotals}
                    extra={extraFor(activeTab)}
                    fmt={fmt}
                    withIva={withIva}
                    setQty={setQty}
                    remove={remove}
                    onClearProvider={() => setConfirmClear(activeTab)}
                  />
                )}
                <div className="flex flex-col gap-4 has-[.cart-action]:border-t has-[.cart-action]:border-surface-800 has-[.cart-action]:pt-6">
                  {!directCheckout && channelTab === "online" && viewItems.length > 0 && !(activeTab !== "all" && pricesFromList(activeTab)) && (
                    <div className="cart-action flex flex-col gap-3">
                      <p className="text-xs text-surface-300">
                        {activeTab === "all"
                          ? "Se genera un pedido por distribuidor en Nodo y el mensaje queda copiado para mandárselo a cada vendedor."
                          : `El pedido de ${myProviders.find((mp) => mp.provider === activeTab)?.name ?? providerLabel(activeTab)} se guarda en Nodo y el mensaje queda copiado para el vendedor.`}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void generateManualOrders(activeTab)}
                          disabled={generating !== null}
                          className="self-start flex items-center gap-2 bg-brand-600 hover:bg-brand-500 disabled:opacity-40 text-white text-sm font-semibold rounded-lg px-3 py-2"
                        >
                          {generating === activeTab ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          {generating === activeTab ? "Generando…" : activeTab === "all" ? "Generar pedidos" : "Generar pedido"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copySellerMessage()}
                          className="self-start flex items-center gap-2 bg-surface-800 hover:bg-surface-700 border border-surface-700 text-surface-100 text-sm font-medium rounded-lg px-3 py-2"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copiar mensaje
                        </button>
                        <button
                          type="button"
                          onClick={shareWhatsApp}
                          className="self-start flex items-center gap-2 bg-surface-800 hover:bg-surface-700 border border-surface-700 text-surface-100 text-sm font-medium rounded-lg px-3 py-2"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </button>
                      </div>
                      <UpsellNotice capability="directCheckout" compact className="self-start" />
                    </div>
                  )}
                  {activeTab !== "all" && viewItems.length > 0 && myProviders.find((mp) => mp.provider === activeTab)?.storefront && (
                    <StorefrontCartAction
                      name={myProviders.find((mp) => mp.provider === activeTab)?.name ?? providerLabel(activeTab)}
                      sending={confirmingList === activeTab}
                      disabled={confirmingList !== null}
                      onSend={() => void confirmListOrder(activeTab)}
                    />
                  )}
                  {activeTab !== "all" && pricesFromList(activeTab) && viewItems.length > 0 && !myProviders.find((mp) => mp.provider === activeTab)?.storefront && (
                    <div className="cart-action flex flex-col gap-2">
                      <p className="text-xs text-sky-200/80">
                        {activeTab.startsWith("LIST_RETAIL_")
                          ? retailCartReady[activeTab]
                            ? `${myProviders.find((mp) => mp.provider === activeTab)?.name ?? activeTab} es un local: armás el carrito en su web y el pedido queda guardado en Nodo.`
                            : `${myProviders.find((mp) => mp.provider === activeTab)?.name ?? activeTab} es un local: el pedido se guarda en Nodo para que lleves la cuenta; la compra la hacés en su web.`
                          : sellersByProvider[activeTab]?.length
                            ? `${myProviders.find((mp) => mp.provider === activeTab)?.name ?? activeTab} toma los pedidos por WhatsApp: el pedido se guarda en Nodo y elegís a qué vendedor mandárselo.`
                            : `${myProviders.find((mp) => mp.provider === activeTab)?.name ?? activeTab} cotiza por lista: el pedido se guarda en Nodo y el mensaje queda copiado para el vendedor. No se carga en ningún portal.`}
                      </p>
                      <RetailCartLinkButton
                        provider={activeTab}
                        name={myProviders.find((mp) => mp.provider === activeTab)?.name ?? providerLabel(activeTab)}
                        items={viewItems.filter((it) => it.provider === activeTab).map((it) => ({ externalId: it.externalId, qty: it.qty }))}
                        onReady={(ready) => setRetailCartReady((prev) => (prev[activeTab] === ready ? prev : { ...prev, [activeTab]: ready }))}
                        onOrder={() => confirmListOrder(activeTab, { retailCart: true })}
                        disabled={confirmingList !== null}
                      />
                      {!retailCartReady[activeTab] && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void confirmListOrder(activeTab)}
                          disabled={confirmingList !== null}
                          className="self-start flex items-center gap-2 bg-brand-600 hover:bg-brand-500 disabled:opacity-40 text-white text-sm font-semibold rounded-lg px-3 py-2"
                        >
                          {confirmingList === activeTab ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          {confirmingList === activeTab ? "Guardando…" : sellersByProvider[activeTab]?.length ? "Confirmar y mandar por WhatsApp" : "Confirmar y copiar mensaje"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copySellerMessage()}
                          className="self-start flex items-center gap-2 bg-surface-800 hover:bg-surface-700 border border-surface-700 text-surface-100 text-sm font-medium rounded-lg px-3 py-2"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Solo copiar mensaje
                        </button>
                      </div>
                      )}
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.INVID?.length > 0 && (activeTab === "all" || activeTab === "INVID") && (
                    <div className={activeTab === "INVID" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "INVID"}>
                      <InvidDraftPanel
                        compact
                        items={onlineByProvider.INVID}
                        onCreated={(message) => {
                          setInvidPreview(null);
                          setNotice(message || "Borrador creado en Invid");
                          setActiveTab("all");
                          clearProvider("INVID", "online");
                        }}
                        onPreviewed={setInvidPreview}
                      />
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.NEW_BYTES?.length > 0 && (activeTab === "all" || activeTab === "NEW_BYTES") && (
                    <div className={activeTab === "NEW_BYTES" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "NEW_BYTES"}>
                      <NewBytesDraftPanel
                        compact
                        items={onlineByProvider.NEW_BYTES}
                        onCreated={(message) => {
                          setNbSnapshot(null);
                          setNotice(message || "Pedido creado en NewBytes");
                          setActiveTab("all");
                          clearProvider("NEW_BYTES", "online");
                        }}
                        onPreviewed={setNbSnapshot}
                        onShippingChange={setNbShippingArs}
                      />
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.ELIT?.length > 0 && (activeTab === "all" || activeTab === "ELIT") && (
                    <div className={activeTab === "ELIT" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "ELIT"}>
                      <ElitCheckoutPanel
                        items={onlineByProvider.ELIT}
                        onCreated={(message) => {
                          setElitPreview(null);
                          setNotice(message || "Pedido creado en Elit");
                          setActiveTab("all");
                          clearProvider("ELIT", "online");
                        }}
                        onPreviewed={setElitPreview}
                      />
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.NEW_TREE?.length > 0 && (activeTab === "all" || activeTab === "NEW_TREE") && (
                    <div className={activeTab === "NEW_TREE" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "NEW_TREE"}>
                      <NewTreeCheckoutPanel
                        items={onlineByProvider.NEW_TREE}
                        onCreated={(message) => {
                          setNotice(message || "Pedido creado en New Tree");
                          setActiveTab("all");
                          clearProvider("NEW_TREE", "online");
                        }}
                      />
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.SOLUTION_BOX?.length > 0 && (activeTab === "all" || activeTab === "SOLUTION_BOX") && (
                    <div className={activeTab === "SOLUTION_BOX" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "SOLUTION_BOX"}>
                      <SolutionBoxCheckoutPanel
                        items={onlineByProvider.SOLUTION_BOX}
                        onCreated={(message) => {
                          setNotice(message || "Pedido creado en Solution Box");
                          setActiveTab("all");
                          clearProvider("SOLUTION_BOX", "online");
                        }}
                      />
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.GRUPO_NUCLEO?.length > 0 && (activeTab === "all" || activeTab === "GRUPO_NUCLEO") && (
                    <div className={activeTab === "GRUPO_NUCLEO" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "GRUPO_NUCLEO"}>
                      <GrupoNucleoCheckoutPanel
                        items={onlineByProvider.GRUPO_NUCLEO}
                        onCreated={(message) => {
                          setNotice(message || "Pedido creado en Grupo Núcleo");
                          setActiveTab("all");
                          clearProvider("GRUPO_NUCLEO", "online");
                        }}
                      />
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.AIR?.length > 0 && (activeTab === "all" || activeTab === "AIR") && (
                    <div className={activeTab === "AIR" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "AIR"}>
                      <AirCheckoutPanel
                        items={onlineByProvider.AIR}
                        onCreated={(message) => {
                          setNotice(message || "Canasto enviado a Air");
                          setActiveTab("all");
                          clearProvider("AIR", "online");
                        }}
                      />
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.DISTECNA?.length > 0 && (activeTab === "all" || activeTab === "DISTECNA") && (
                    <div className={activeTab === "DISTECNA" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "DISTECNA"}>
                      <DistecnaCheckoutPanel
                        items={onlineByProvider.DISTECNA}
                        onCreated={(message) => {
                          setDistecnaPreview(null);
                          setNotice(message || "Pedido creado en Distecna");
                          setActiveTab("all");
                          clearProvider("DISTECNA", "online");
                        }}
                        onPreviewed={setDistecnaPreview}
                      />
                    </div>
                  )}

                  {directCheckout && channelTab === "online" && onlineByProvider.POLYTECH?.length > 0 && (activeTab === "all" || activeTab === "POLYTECH") && (
                    <div className={activeTab === "POLYTECH" ? "cart-action" : "hidden"} aria-hidden={activeTab !== "POLYTECH"}>
                      <PolytechCheckoutPanel
                        items={onlineByProvider.POLYTECH}
                        onCreated={(message) => {
                          setPolytechPreview(null);
                          setNotice(message || "Pedido creado en Polytech");
                          setActiveTab("all");
                          clearProvider("POLYTECH", "online");
                        }}
                        onPreviewed={setPolytechPreview}
                      />
                    </div>
                  )}
                  {channelTab === "offline" && viewItems.length > 0 && !(activeTab !== "all" && pricesFromList(activeTab)) && (
                    <div className="cart-action flex flex-col gap-2">
                      <p className="text-xs text-amber-200/80">
                        Se guarda en Nodo como pedido aprobado. No se carga en el portal: el mensaje es para el vendedor. Si después cambia, lo editás en Pedidos.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void confirmOfflineOrder()}
                          disabled={confirmingOffline}
                          className="self-start flex items-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-black text-sm font-semibold rounded-lg px-3 py-2"
                        >
                          {confirmingOffline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          {confirmingOffline ? "Guardando…" : directCheckout ? "Confirmar pedido" : "Generar pedido"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copySellerMessage()}
                          className="self-start flex items-center gap-2 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-100 text-sm font-medium rounded-lg px-3 py-2"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copiar mensaje
                        </button>
                      </div>
                    </div>
                  )}
                  {channelTab === "online" && viewItems.some((it) => it.schemeId) && (
                    <p className="cart-action text-xs text-violet-300/80">
                      El portal recibe los ítems sueltos, sin agrupar. El esquema es para el vendedor: usá “Mensaje para el vendedor”.
                    </p>
                  )}
                </div>
              </div>

              <footer className="shrink-0 border-t border-white/5 bg-surface-950 max-lg:max-h-[40dvh] max-lg:overflow-y-auto pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:w-[360px] lg:border-t-0 lg:border-l lg:border-surface-800 lg:overflow-y-auto">
                <div className="px-5 py-3 lg:px-6 lg:py-6 flex flex-col gap-3">
                  {channelTab === "online" && (
                    <StockIssuesNotice
                      issuesByProvider={stockIssues}
                      itemsByProvider={onlineByProvider}
                      providers={activeTab === "all" ? undefined : [activeTab]}
                      remove={remove}
                    />
                  )}
                  {channelTab === "online" && (
                    <RecentOrdersNotice items={items} providers={activeTab === "all" ? undefined : [activeTab]} />
                  )}
                  <PortalPendingBanner providers={activeTab === "all" ? undefined : [activeTab]} />

                  <SummaryBar
                    title={activeTab === "all" ? "Resumen" : providerLabel(activeTab)}
                    totals={shownTotals}
                    fmt={fmt}
                    withIva={withIva}
                    currency={currency}
                    showInvidNote={activeTab === "INVID"}
                    historyHref={activeTab !== "all" ? providerOrdersHref(activeTab, pricesFromList(activeTab)) : undefined}
                    historyLabel={activeTab !== "all" && providerHasOrderHistory(activeTab, pricesFromList(activeTab)) ? "Historial" : activeTab !== "all" ? "Cuenta" : undefined}
                  />

                  {activeTab !== "all" && (
                    <FreeShippingCartNote
                      provider={activeTab}
                      orderTotalUsd={shownTotals.subtotalUSD + shownTotals.ivaUSD + shownTotals.internosUSD}
                      arsPerUsd={currentRate?.venta ?? 0}
                      portalQuoted={Boolean(shownTotals.portalSources.envio?.length)}
                      fmt={(usd) => fmt(usd)}
                    />
                  )}

                  {currentRate && currency === "ARS" && (
                    <p className="text-[11px] text-surface-600 -mt-1">
                      Dólar {dollarLabel(dollarType)} (${currentRate.venta.toLocaleString("es-AR")})
                    </p>
                  )}
                  {activeTab === "all" && (
                    <div className="flex items-center gap-2 min-h-9 flex-nowrap overflow-x-auto overscroll-x-contain lg:flex-col lg:items-stretch lg:overflow-visible">
                      {sortedProviders.map((p) => {
                        const t = providerTotals[p];
                        const warming =
                          (onlineByProvider[p]?.length ?? 0) > 0 &&
                          (warmSnap[p]?.status === "loading" || warmSnap[p]?.status === "idle");
                        return (
                          <div key={p} className="inline-flex h-9 shrink-0 overflow-hidden border border-surface-700 rounded-lg">
                            <button
                              onClick={() => setActiveTab(p)}
                              className="h-9 px-2.5 inline-flex flex-1 items-center justify-between gap-2 text-sm hover:bg-surface-900 transition-colors"
                            >
                              <ProviderBadge provider={p} variant="inline" size="sm" />
                              <span className="tabular-nums text-surface-300">{fmt(t.totalUSD)}</span>
                              {warming && <Loader2 className="w-3.5 h-3.5 animate-spin text-surface-500" />}
                            </button>
                            <Link
                              href={providerOrdersHref(p, pricesFromList(p))}
                              title={providerHasOrderHistory(p, pricesFromList(p)) ? "Ver historial de pedidos" : "Ir a la cuenta del proveedor"}
                              className="h-9 px-2 inline-flex items-center border-l border-surface-700 text-surface-500 hover:text-white"
                            >
                              <History className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        );
                      })}
                      <span className="hidden lg:inline text-xs text-surface-500">
                        Cada pedido se confirma en la pestaña de su distribuidor.
                      </span>
                    </div>
                  )}
                </div>
              </footer>
              </div>
            </div>
          )}

      {confirmClear && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-surface-900 border border-surface-700 rounded-lg max-w-sm w-full p-5">
            <div className="flex items-start gap-3 mb-4">
              <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {confirmClear === "all" ? "Vaciar cotización" : `Quitar ${providerLabel(confirmClear)}`}
                </h3>
                <p className="text-xs text-surface-400 mt-1">
                  {confirmClear === "all"
                    ? channelTab === "offline"
                      ? "Se eliminan las líneas del pedido offline. El carrito online no se toca."
                      : "Se eliminan las líneas del carrito online. El pedido offline no se toca."
                    : `Se eliminan las líneas de ${providerLabel(confirmClear)} en este carrito.`}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setConfirmClear(null)} className="flex-1 border border-surface-700 text-surface-300 hover:text-white rounded-md py-2 text-sm">
                Cancelar
              </button>
              <button
                onClick={() => {
                  if (confirmClear === "all") clear(channelTab);
                  else clearProvider(confirmClear, channelTab);
                  setConfirmClear(null);
                  if (confirmClear !== "all") setActiveTab("all");
                }}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white rounded-md py-2 text-sm font-medium"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Renglón del resumen. Con asterisco cuando el número lo cotizó el portal, no NODO. */
function SummaryAmount({
  label, value, fmt, sources,
}: {
  label: string;
  value: number;
  fmt: (n: number, digits?: number) => string;
  sources?: string[];
}) {
  const title = sources?.length
    ? `Cotizado por el portal de ${[...new Set(sources)].map((p) => providerLabel(p)).join(", ")}`
    : undefined;
  return (
    <span className="text-surface-500" title={title}>
      {label}{title ? "*" : ""}{" "}
      <span className="tabular-nums text-surface-200">{fmt(value, 2)}</span>
    </span>
  );
}

function SummaryBar({
  title, totals, fmt, withIva, currency, showInvidNote, historyHref, historyLabel,
}: {
  title: string;
  totals: Totals;
  fmt: (n: number, digits?: number) => string;
  withIva: boolean;
  currency: string;
  showInvidNote: boolean;
  historyHref?: string;
  historyLabel?: string;
}) {
  const [detailOpen, setDetailOpen] = useState(false);
  function breakdown() {
    return (
    <>
      <span className="text-surface-500">
            Neto <span className="tabular-nums text-surface-200">{fmt(totals.subtotalUSD)}</span>
          </span>
          {(totals.quotedShipping || totals.shippingUSD > 0.004) && (
            <SummaryAmount sources={totals.portalSources.envio} fmt={fmt} label="Envío" value={totals.shippingUSD} />
          )}
          {withIva && (
            <>
              <SummaryAmount sources={totals.portalSources.iva} fmt={fmt} label="IVA" value={totals.ivaUSD} />
              {totals.internosUSD > 0.004 && <SummaryAmount sources={totals.portalSources.internos} fmt={fmt} label="Internos" value={totals.internosUSD} />}
              {totals.otherUSD > 0.004 && <SummaryAmount sources={totals.portalSources.otros} fmt={fmt} label="Otros cargos" value={totals.otherUSD} />}
              {totals.iibbUSD > 0.004 && (
                <SummaryAmount
                  sources={totals.portalSources.iibb}
                  fmt={fmt}
                  label={perceptionGroupLabel(totals.perceptionLines.length ? totals.perceptionLines : [{ label: "Percepciones", amount: totals.iibbUSD }])}
                  value={totals.iibbUSD}
                />
              )}
              {/* El desglose se agrupa por concepto. Antes se listaba una línea por
                  cada percepción de cada proveedor: en un carrito de cuatro
                  distribuidores eran ocho renglones diciendo "Percepciones", todos
                  parte del mismo total que ya figura arriba. */}
              {groupPerceptionLines(totals.perceptionLines).length > 1 &&
                groupPerceptionLines(totals.perceptionLines).map((line) => (
                  <span key={line.label} className="text-surface-500 text-xs">
                    {line.label} <span className="tabular-nums">{fmt(line.amount, 2)}</span>
                  </span>
                ))}
            </>
          )}
      {withIva && showInvidNote && !totals.quotedShipping && (
        <span className="text-xs text-surface-600">
          {totals.iibbUSD > 0.004 ? "Envío al validar" : "Perc./envío al validar"}
        </span>
      )}
    </>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 min-h-8 lg:flex-col lg:items-stretch">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold text-surface-500 uppercase tracking-wider">{title}</span>
          {historyHref && historyLabel && (
            <Link href={historyHref} className="text-[11px] text-surface-500 hover:text-white underline underline-offset-2 shrink-0">
              {historyLabel}
            </Link>
          )}
          <button
            type="button"
            className="lg:hidden text-[11px] text-surface-400 underline underline-offset-2 shrink-0"
            onClick={() => setDetailOpen((v) => !v)}
            aria-expanded={detailOpen}
          >
            {detailOpen ? "Ocultar" : "Desglose"}
          </button>
        </div>
        <div className="hidden lg:flex flex-col gap-2 text-sm min-w-0 [&>span]:flex [&>span]:justify-between [&>span]:gap-3">
          {breakdown()}
        </div>
        <div className="text-right flex-shrink-0 lg:text-left lg:border-t lg:border-surface-800 lg:pt-3">
          <p className="hidden lg:block text-[11px] text-surface-500 mb-1">Total{withIva ? "" : " sin impuestos"}</p>
          <p className="text-lg lg:text-3xl font-semibold text-white tabular-nums leading-none font-mono whitespace-nowrap">{fmt(totals.totalUSD)}</p>
          {currency === "ARS" && (
            <p className="text-[11px] text-surface-500 tabular-nums mt-0.5">{formatUSD(totals.totalUSD)}</p>
          )}
          {!withIva && <p className="text-[11px] text-surface-500 mt-0.5">sin impuestos</p>}
        </div>
      </div>
      {detailOpen && (
        <div className="lg:hidden flex flex-col gap-1 text-sm">
          {breakdown()}
        </div>
      )}
    </div>
  );
}

/** "Sin stock": lo que cada distribuidor no cotiza, con "Sacar todos". */
function StockIssuesNotice({
  issuesByProvider,
  itemsByProvider,
  providers,
  remove,
}: {
  issuesByProvider: Record<string, Map<string, StockIssue>>;
  itemsByProvider: Record<string, CartItem[]>;
  providers?: string[];
  remove: (ref: CartRef) => void;
}) {
  const rows = Object.entries(issuesByProvider)
    .filter(([p, m]) => m.size > 0 && (!providers || providers.includes(p)))
    .map(([p, m]) => ({
      provider: p,
      out: (itemsByProvider[p] ?? []).filter((it) => it.channel !== "offline" && m.get(it.externalId)?.kind === "out"),
      partial: [...m.values()].filter((i) => i.kind === "partial").length,
    }))
    .filter((row) => row.out.length > 0 || row.partial > 0);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {rows.map(({ provider, out, partial }) => (
        <div key={provider} role="alert" className="flex items-start gap-2.5 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-100">
          <PackageX className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-300" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-red-50">
              {out.length > 0
                ? `${out.length === 1 ? "1 producto" : `${out.length} productos`} sin stock en ${providerLabel(provider)}`
                : `${providerLabel(provider)} no tiene todas las unidades`}
            </p>
            <p className="mt-0.5 text-red-100/80">
              {out.length > 0 ? "No entran en el pedido ni en el total. Sacalos del carrito." : ""}
              {partial > 0 ? ` ${partial === 1 ? "Un producto tiene" : `${partial} productos tienen`} menos stock del que pediste: entra lo que hay.` : ""}
            </p>
          </div>
          {out.length > 0 && (
            <button
              type="button"
              onClick={() => out.forEach((it) => remove({ provider: it.provider, externalId: it.externalId, channel: it.channel, schemeId: it.schemeId }))}
              className="flex-shrink-0 rounded-md border border-red-400/40 px-2.5 py-1 font-medium text-red-50 hover:bg-red-400/10"
            >
              Sacar {out.length === 1 ? "" : "todos"}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Junta las percepciones que dicen lo mismo.
 *
 * Cada proveedor aporta su propia línea y varias se llaman igual
 * ("Percepciones"), así que el desglose del resumen terminaba repitiendo el
 * mismo rótulo media docena de veces. Se suman por rótulo y se ordena de mayor
 * a menor, que es el orden en el que se miran.
 */
function groupPerceptionLines(lines: PerceptionLine[]): PerceptionLine[] {
  const porRotulo = new Map<string, number>();
  for (const line of lines) {
    if (!(line.amount > 0.0005)) continue;
    porRotulo.set(line.label, (porRotulo.get(line.label) ?? 0) + line.amount);
  }
  return [...porRotulo.entries()]
    .map(([label, amount]) => ({ label, amount }))
    .sort((a, b) => b.amount - a.amount);
}

function ProviderSection({
  provider, channel, items, schemes, stockIssues, totals, extra, fmt, withIva, setQty, remove, onClearProvider,
}: {
  provider: string;
  channel: "online" | "offline";
  items: CartItem[];
  schemes: CartScheme[];
  stockIssues?: Map<string, StockIssue>;
  totals: Totals;
  extra?: TaxExtra;
  fmt: (n: number, digits?: number) => string;
  withIva: boolean;
  setQty: (ref: CartRef, qty: number) => void;
  remove: (ref: CartRef) => void;
  onClearProvider: () => void;
}) {
  const policy = usePurchasePolicy(provider);
  const [createOpen, setCreateOpen] = useState(false);
  if (!items || items.length === 0) return null;
  const canCreateScheme = channel === "online" && policy.acceptsScheme && providerHasIvaRate(provider);
  const loose = items.filter((it) => !it.schemeId);
  const schemeGroups = schemes
    .map((s) => ({ scheme: s, items: items.filter((it) => it.schemeId === s.id) }))
    .filter((g) => g.items.length > 0);
  const orphanSchemeItems = items.filter((it) => it.schemeId && !schemes.some((s) => s.id === it.schemeId));

  return (
    <section className="shrink-0 overflow-hidden rounded-2xl border border-surface-800 bg-surface-900/60">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-800 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <ProviderBadge provider={provider} variant="inline" size="md" />
          <span className="text-xs text-surface-500 tabular-nums">
            {totals.productCount} {totals.productCount === 1 ? "producto" : "productos"} · {totals.itemCount} {totals.itemCount === 1 ? "unidad" : "unidades"}
          </span>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          {canCreateScheme && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex items-center gap-1 text-xs font-medium text-violet-300 hover:text-white border border-violet-500/30 hover:border-violet-400/50 rounded-md px-2 py-1"
            >
              <Layers className="w-3 h-3" />
              Crear esquema
            </button>
          )}
          <button onClick={onClearProvider} className="text-surface-600 hover:text-red-400 transition-colors" title="Quitar proveedor" aria-label={`Quitar ${providerLabel(provider)} del carrito`}>
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="divide-y divide-surface-800/80">
        {loose.length > 0 && schemeGroups.length > 0 && (
          <p className="px-4 pt-3 pb-1 text-[11px] uppercase tracking-wider text-surface-500 sm:px-5">Sin esquema</p>
        )}
        {loose.map((it) => (
          <CartLine key={cartItemKey(it)} item={it} siblings={items} extra={extra} fmt={fmt} withIva={withIva} setQty={setQty} remove={remove} stockIssue={stockIssues?.get(it.externalId)} />
        ))}
        {schemeGroups.map(({ scheme, items: grouped }) => (
          <div key={scheme.id} className="pt-3">
            <div className="px-4 sm:px-5"><SchemeGroupHeader scheme={scheme} /></div>
            {grouped.map((it) => (
              <CartLine key={cartItemKey(it)} item={it} siblings={items} extra={extra} fmt={fmt} withIva={withIva} setQty={setQty} remove={remove} stockIssue={stockIssues?.get(it.externalId)} />
            ))}
          </div>
        ))}
        {orphanSchemeItems.map((it) => (
          <CartLine key={cartItemKey(it)} item={it} siblings={items} extra={extra} fmt={fmt} withIva={withIva} setQty={setQty} remove={remove} stockIssue={stockIssues?.get(it.externalId)} />
        ))}
      </div>

      <ProviderSubtotal provider={provider} totals={totals} fmt={fmt} withIva={withIva} />

      {channel === "online" && provider === "INVID" && items.every((it) => !cartPerception(it, items, extra)) && (
        <p className="border-t border-surface-800 px-4 py-2.5 text-xs text-surface-500 sm:px-5">
          Las percepciones de Invid aparecen al validar stock.
        </p>
      )}

      {createOpen && (
        <CreateSchemeFromCart provider={provider} items={items} onClose={() => setCreateOpen(false)} />
      )}
    </section>
  );
}

/** Subtotal del pedido a un distribuidor, con cada impuesto rotulado. */
function ProviderSubtotal({
  provider, totals, fmt, withIva,
}: {
  provider: string;
  totals: Totals;
  fmt: (n: number, digits?: number) => string;
  withIva: boolean;
}) {
  const cells: { label: string; value: number; quoted?: boolean }[] = [
    { label: "Neto", value: totals.subtotalUSD },
    ...(withIva
      ? [
          { label: "IVA", value: totals.ivaUSD, quoted: Boolean(totals.portalSources.iva?.length) },
          { label: "Internos", value: totals.internosUSD, quoted: Boolean(totals.portalSources.internos?.length) },
          { label: "Percepciones", value: totals.iibbUSD, quoted: Boolean(totals.portalSources.iibb?.length) },
          ...(totals.otherUSD > 0.004 ? [{ label: "Otros cargos", value: totals.otherUSD, quoted: Boolean(totals.portalSources.otros?.length) }] : []),
        ]
      : []),
    ...(totals.quotedShipping || totals.shippingUSD > 0.004
      ? [{ label: "Envío", value: totals.shippingUSD, quoted: Boolean(totals.portalSources.envio?.length) }]
      : []),
  ];
  // Lo que el portal cobra de más (o de menos) y sus renglones no explican: con nombre, no escondido.
  const portalDiff = totals.reconciliations.reduce((acc, r) => acc + r.diffUSD, 0);
  if (Math.abs(portalDiff) >= RECONCILE_TOLERANCE_USD) {
    cells.push({ label: "Diferencia del portal", value: portalDiff, quoted: true });
  }
  return (
    <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-surface-700 bg-surface-950/60 px-4 py-3.5 sm:flex sm:flex-wrap sm:items-end sm:gap-x-8 sm:px-5">
      {cells.map((c) => (
        <div key={c.label} className="min-w-0">
          <dt className="text-[11px] font-semibold uppercase tracking-wider text-surface-500" title={c.quoted ? "Lo cotizó el portal del distribuidor" : undefined}>
            {c.label}{c.quoted ? "*" : ""}
          </dt>
          <dd className="m-0 mt-1 whitespace-nowrap font-mono text-sm tabular-nums text-surface-100">{fmt(c.value, 2)}</dd>
        </div>
      ))}
      <div className="col-span-2 min-w-0 sm:col-span-1 sm:ml-auto sm:text-right">
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-surface-400">
          Total {providerLabel(provider)}{withIva ? "" : " sin impuestos"}
        </dt>
        <dd className="m-0 mt-1 whitespace-nowrap font-mono text-lg font-semibold tabular-nums text-white">{fmt(totals.totalUSD, 2)}</dd>
      </div>
    </dl>
  );
}

function SchemeGroupHeader({ scheme }: { scheme: CartScheme }) {
  const { renameScheme, deleteScheme } = useCart();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(scheme.name);

  function save() {
    renameScheme(scheme.id, name);
    setEditing(false);
  }

  return (
    <div className="flex items-center gap-2 mb-1">
      {editing ? (
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              setName(scheme.name);
              setEditing(false);
            }
          }}
          autoFocus
          className="bg-surface-800 border border-violet-500/40 rounded px-2 py-0.5 text-[11px] text-violet-100 uppercase tracking-wider focus:outline-none"
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-[11px] uppercase tracking-wider text-violet-300/80 hover:text-violet-100"
          title="Renombrar esquema"
        >
          {scheme.name}
        </button>
      )}
      <button
        type="button"
        onClick={() => deleteScheme(scheme.id)}
        className="text-surface-600 hover:text-red-400"
        title="Desarmar esquema (los productos quedan sueltos)"
      >
        <Trash2 className="w-3 h-3" />
      </button>
    </div>
  );
}

function CreateSchemeFromCart({
  provider, items, onClose,
}: {
  provider: string;
  items: CartItem[];
  onClose: () => void;
}) {
  const { createScheme, move } = useCart();
  const loose = items.filter((it) => !it.schemeId);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(loose.map((it) => cartItemKey(it))));

  function toggle(k: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }

  function submit() {
    const scheme = createScheme(provider, name.trim() || undefined);
    for (const it of items) {
      if (selected.has(cartItemKey(it))) {
        move(it, { channel: "online", schemeId: scheme.id });
      }
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={onClose}>
      <div
        className="bg-surface-900 border border-surface-700 rounded-xl max-w-md w-full p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-semibold text-white">Crear esquema</h3>
        <p className="text-xs text-surface-500 mt-1 mb-3">
          Agrupa ítems de este distribuidor. Al portal van sueltos; el vendedor ve el esquema en el mensaje.
        </p>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nombre del esquema"
          className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-2 text-sm text-white placeholder-surface-500 focus:outline-none focus:border-brand-500 mb-3"
        />
        {loose.length > 0 ? (
          <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto mb-4">
            {loose.map((it) => {
              const k = cartItemKey(it);
              return (
                <label key={k} className="flex items-start gap-2 text-sm text-surface-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selected.has(k)}
                    onChange={() => toggle(k)}
                    className="mt-0.5"
                  />
                  <span className="line-clamp-2">{it.name}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-surface-500 mb-4">No hay ítems sueltos. Creá el esquema y después mové productos con “A esquema”.</p>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 border border-surface-700 text-surface-300 rounded-md py-2 text-sm">
            Cancelar
          </button>
          <button type="button" onClick={submit} className="flex-1 bg-violet-600 hover:bg-violet-500 text-white rounded-md py-2 text-sm font-medium">
            Crear
          </button>
        </div>
      </div>
    </div>
  );
}

function CartLine({
  item, siblings, extra, fmt, withIva, setQty, remove, stockIssue,
}: {
  item: CartItem;
  siblings: CartItem[];
  extra?: TaxExtra;
  fmt: (n: number, digits?: number) => string;
  withIva: boolean;
  setQty: (ref: CartRef, qty: number) => void;
  remove: (ref: CartRef) => void;
  stockIssue?: StockIssue;
}) {
  const { move } = useCart();
  const policy = usePurchasePolicy(item.provider);
  const [pickOpen, setPickOpen] = useState(false);
  const pricing = purchaseLinePricing(item, policy, priceModeForCartItem(item), item.qty);
  const taxLines = pricing.lines;
  const iva = taxByKind(taxLines, "iva");
  const internos = taxByKind(taxLines, "internos");
  const iibb = cartPerception(item, siblings, extra);
  const others = taxLines.filter((l) => l.kind === "other" && l.unitAmount > 0);
  const pricedIibb = (taxByKind(taxLines, "iibb")?.unitAmount ?? 0) * item.qty;
  const quotedIibb = iibb ? iibb.unitAmount * item.qty : 0;
  const lineGross = pricing.gross - pricedIibb + quotedIibb;
  const href = `/product/${encodeURIComponent(item.provider)}/${encodeURIComponent(item.externalId)}`;
  const sku = item.sku || item.partNumber || item.externalId;
  const ref: CartRef = { provider: item.provider, externalId: item.externalId, channel: item.channel, schemeId: item.schemeId };
  const hasIva = providerHasIvaRate(item.provider);
  const canMoveOffline = item.channel !== "offline" && hasIva && policy.acceptsOffline;
  const canMoveOnline = item.channel === "offline";
  const canScheme = item.channel !== "offline" && hasIva && policy.acceptsScheme;

  const lineTotal = withIva ? lineGross : pricing.net;

  return (
    <div className="flex gap-3.5 px-4 py-4 sm:gap-4 sm:px-5">
        <Link href={href} className="relative h-14 w-14 flex-shrink-0 self-start overflow-hidden rounded-lg border border-surface-800 bg-white sm:h-auto sm:min-h-[96px] sm:w-[96px] sm:self-stretch">
          {item.imageUrl ? (
            <Image src={proxyImg(item.imageUrl)} alt="" fill className="object-contain p-1" unoptimized />
          ) : (
            <ImageOff className="w-4 h-4 text-surface-400 absolute inset-0 m-auto" />
          )}
        </Link>
      <div className="min-w-0 flex-1">
      <div className="grid grid-cols-1 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(130px,auto)_36px] sm:items-start sm:gap-x-3.5">
        <div className="min-w-0">
          <Link href={href} className="text-[15px] font-semibold text-white leading-snug line-clamp-2 hover:text-brand-200">
            {item.name}
          </Link>
          {/* Marca, código, quién lo sumó y a dónde moverlo: una sola fila. */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="max-w-full truncate font-mono text-xs text-surface-500">
              {item.brand ? `${item.brand} · ` : ""}#{sku}
            </span>
            <LineAuthors item={item} className="text-xs text-surface-400" />
            {canMoveOffline && (
              <button
                type="button"
                onClick={() => move(ref, { channel: "offline" })}
                className="inline-flex items-center gap-1 text-[11px] text-amber-200/90 hover:text-white border border-amber-500/30 hover:border-amber-400/50 rounded px-1.5 py-0.5"
              >
                <ArrowRightLeft className="w-3 h-3" />
                Pasar a offline
              </button>
            )}
            {canMoveOnline && (
              <button
                type="button"
                onClick={() => move(ref, { channel: "online", schemeId: null })}
                className="inline-flex items-center gap-1 text-[11px] text-brand-300 hover:text-white border border-brand-500/30 hover:border-brand-400/50 rounded px-1.5 py-0.5"
              >
                <ArrowRightLeft className="w-3 h-3" />
                Pasar a online
              </button>
            )}
            {canScheme && (
              <button
                type="button"
                onClick={() => setPickOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] text-violet-300 hover:text-white border border-violet-500/30 hover:border-violet-400/50 rounded px-1.5 py-0.5"
              >
                <Layers className="w-3 h-3" />
                {item.schemeId ? "Cambiar esquema" : "A esquema"}
              </button>
            )}
            {canScheme && item.schemeId && (
              <button
                type="button"
                onClick={() => move(ref, { channel: "online", schemeId: null })}
                className="text-[11px] text-surface-500 hover:text-white border border-surface-700 rounded px-1.5 py-0.5"
              >
                Sacar del esquema
              </button>
            )}
          </div>
          {stockIssue && (
            <p className="mt-1.5 inline-flex flex-wrap items-center gap-2 rounded-md bg-red-500/10 px-2 py-1 text-xs text-red-300">
              <PackageX className="w-3.5 h-3.5" />
              {stockIssue.kind === "out"
                ? `Sin stock en ${providerLabel(item.provider)}: no entra en el pedido`
                : `${providerLabel(item.provider)} tiene ${stockIssue.available} u.: el resto no entra en el pedido`}
              {stockIssue.kind === "out" ? (
                <button type="button" onClick={() => remove(ref)} className="font-semibold underline underline-offset-2 hover:text-white">
                  Sacar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setQty(ref, stockIssue.available)}
                  className="font-semibold underline underline-offset-2 hover:text-white"
                >
                  Dejar {stockIssue.available}
                </button>
              )}
            </p>
          )}
          {item.stockStatus?.toLowerCase().includes("bajo") && (
            <p className="text-xs text-amber-400/90 mt-0.5">Stock bajo</p>
          )}
          {pricing.missingIva && (
            <p className="text-xs text-amber-400/90 mt-0.5">Este producto no trajo alícuota de IVA</p>
          )}
          {others.length > 0 && (
            <p className="text-xs text-surface-500 mt-0.5">
              {others.map((o) => `${o.label} ${formatAlicuota(o.percent)} ${fmt(o.unitAmount * item.qty, 2)}`).join(" · ")}
            </p>
          )}
          {pickOpen && (
            <SchemePicker
              provider={item.provider}
              title="Mover a un esquema"
              hint="El descuento de esquema de este distribuidor se aplica a estos ítems. Al portal van sueltos."
              onPick={(s) => {
                move(ref, { channel: "online", schemeId: s.id });
                setPickOpen(false);
              }}
              onClose={() => setPickOpen(false)}
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 sm:contents">
          <div className="sm:pt-1">
            <QtyControl
              qty={item.qty}
              onDec={() => item.qty <= 1 ? remove(ref) : setQty(ref, item.qty - 1)}
              onInc={() => setQty(ref, item.qty + 1)}
              onSet={(q) => setQty(ref, q)}
            />
          </div>
          <div className="text-right sm:pt-0.5">
            <p className="text-[11px] text-surface-500">
              {withIva ? "Total" : "Total sin impuestos"}{item.qty > 1 ? ` · ${item.qty} u.` : ""}
            </p>
            <p className="whitespace-nowrap font-mono text-base font-semibold tabular-nums text-white">{fmt(lineTotal, 2)}</p>
          </div>
          <button onClick={() => remove(ref)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-surface-700 text-surface-500 hover:border-red-500/40 hover:text-red-400" title="Quitar" aria-label={`Quitar ${item.name}`}>
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Impuestos de la línea: siempre a la vista, en todas las pantallas. */}
      <dl className="-ml-[70px] mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-surface-950/70 px-3 py-2.5 text-xs sm:ml-0 sm:flex sm:flex-wrap sm:gap-x-6">
        <TaxItem label="Neto" value={fmt(pricing.net, 2)} hint={item.qty > 1 ? `${fmt(pricing.unitNet, 2)} c/u` : undefined} />
        <TaxItem label={iva ? `IVA ${formatAlicuota(iva.percent)}` : "IVA"} value={iva ? fmt(iva.unitAmount * item.qty, 2) : null} />
        <TaxItem label={internos ? `Internos ${formatAlicuota(internos.percent)}` : "Internos"} value={internos ? fmt(internos.unitAmount * item.qty, 2) : null} />
        <TaxItem
          label={iibb ? `${iibb.label || "Perc."}${iibb.percent ? ` ${formatAlicuota(iibb.percent)}` : ""}` : item.channel === "offline" ? "Percepción" : "Perc."}
          value={iibb ? fmt(iibb.unitAmount * item.qty, 2) : null}
        />
        {withIva && item.qty > 0 && <TaxItem label="Unitario final" value={fmt(lineGross / item.qty, 2)} strong />}
      </dl>
      </div>
    </div>
  );
}

function TaxItem({
  label, value, hint, strong,
}: {
  label: string;
  value: string | null;
  hint?: string;
  strong?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-2 sm:justify-start">
      <dt className="whitespace-nowrap text-surface-500">{label}</dt>
      <dd className={`m-0 whitespace-nowrap font-mono tabular-nums ${value == null ? "text-surface-600" : strong ? "font-semibold text-white" : "text-surface-200"}`}>
        {value ?? "—"}
        {hint && <span className="ml-1.5 font-sans text-[11px] text-surface-500">({hint})</span>}
      </dd>
    </div>
  );
}

function QtyControl({
  qty, onDec, onInc, onSet,
}: {
  qty: number;
  onDec: () => void;
  onInc: () => void;
  onSet: (q: number) => void;
}) {
  return (
    <div className="inline-flex items-center border border-surface-700 rounded-md h-9 sm:h-8">
      <button onClick={onDec} className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center text-surface-400 hover:text-white" aria-label="Restar">
        <Minus className="w-3.5 h-3.5" />
      </button>
      <input
        type="number"
        min={1}
        value={qty}
        onChange={(e) => onSet(Math.max(1, parseInt(e.target.value) || 1))}
        className="w-9 bg-transparent text-white text-sm font-medium text-center focus:outline-none tabular-nums"
      />
      <button onClick={onInc} className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center text-surface-400 hover:text-white" aria-label="Sumar">
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/** El pedido offline sigue la regla de aprobación: sin permiso de confirmar, queda esperando. */
function heldForApproval(orders: { approvalStatus: string }[] | undefined): boolean {
  return Boolean(orders?.some((o) => o.approvalStatus === "PENDING_APPROVAL"));
}
