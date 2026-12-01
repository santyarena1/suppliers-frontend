"use client";

import { friendlyErrorMessage } from "@/lib/friendlyError";
import { PROVIDER_LABELS } from "@/lib/api";
import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import PrefsPanel from "@/components/PrefsPanel";
import ProviderCatalogTab from "@/components/providers/ProviderCatalogTab";
import ProviderSummaryTab from "@/components/providers/ProviderSummaryTab";
import { providerPortal } from "@/lib/providerLinks";
import {
  IMPLEMENTED_PROVIDERS, Provider, ProviderStatus, ProviderConfig,
  MissingProductAction, ZeroStockAction, providersApi, canSyncProvider,
  invalidateMyProviders, loadMyProviders, storefrontApi,
  isLiveSyncRun, summarizeSyncRun, catalogSyncKickoff, isListProvider, isProviderKey,
} from "@/lib/api";
import ListImportsPanel from "@/components/list-import/ListImportsPanel";
import NodoOrdersPanel from "@/components/list-import/NodoOrdersPanel";
import ListDiscountsPanel from "@/components/providers/ListDiscountsPanel";
import { freshnessLabel, useListFreshness } from "@/lib/listFreshness";
import { isAdmin } from "@/lib/auth";
import { useCan } from "@/lib/permissions";
import { isRetailerSession } from "@/lib/purchase";
import ProviderPurchaseConfig from "@/components/ProviderPurchaseConfig";
import { invalidateShippingEstimates } from "@/lib/shipping";
import { AIR_WAREHOUSES, MIN_SYNC_MINUTES, SKU_PREFIX, SUSPENDS_ON_FREQUENT_SYNC } from "@/lib/providerMeta";
import ProviderBadge, { providerLabel } from "@/components/ProviderBadge";
import NodoSpinner from "@/components/NodoSpinner";
import SyncProgressBar from "@/components/SyncProgressBar";
import CatalogSyncHistory from "@/components/CatalogSyncHistory";
import NewBytesAccountPanel from "@/components/NewBytesAccountPanel";
import InvidAccountPanel from "@/components/InvidAccountPanel";
import ElitAccountPanel from "@/components/ElitAccountPanel";
import GrupoNucleoAccountPanel from "@/components/GrupoNucleoAccountPanel";
import AirAccountPanel from "@/components/AirAccountPanel";
import NewTreeAccountPanel from "@/components/NewTreeAccountPanel";
import SolutionBoxAccountPanel from "@/components/SolutionBoxAccountPanel";
import DistecnaAccountPanel from "@/components/DistecnaAccountPanel";
import PolytechAccountPanel from "@/components/PolytechAccountPanel";
import ProviderCredentialForm from "@/components/ProviderCredentialForm";
import DisconnectProviderCard from "@/components/DisconnectProviderCard";
import { DemoAccountPanel, DemoCredentialsCard, DemoListsPanel, DemoSyncPanel, isDemoProvider } from "@/components/onboarding/DemoProviderPanels";
import { useSearchParams } from "next/navigation";
import SyncHealthBanner, { type SyncHealth } from "@/components/SyncHealthBanner";
import PlanGate from "@/components/subscription/PlanGate";
import SaleMarginsPanel from "@/components/sale-margins/SaleMarginsPanel";
import StoreProviderDetail from "@/components/storefront/StoreProviderDetail";
import {
  AlertTriangle, ArrowLeft, Boxes, CalendarClock, CheckCircle2, KeyRound,
  ExternalLink, Loader2, MessageSquare, PackageCheck, RefreshCw, Save, Settings, Trash2, XCircle
} from "lucide-react";

/** Lo que el proveedor dejó de mandar nunca queda a la vista con el precio viejo. */
const MISSING_ACTION_LABELS: Partial<Record<MissingProductAction, string>> = {
  HIDE: "Dejar de mostrarlo (vuelve si lo manda de nuevo)",
  DELETE: "Borrarlo de nuestra base",
};
const shownMissingAction = (a: MissingProductAction): MissingProductAction => (a === "DELETE" ? "DELETE" : "HIDE");

const ZERO_STOCK_ACTION_LABELS: Record<ZeroStockAction, string> = {
  KEEP: "Mostrar igual",
  HIDE: "Ocultar del catálogo",
  DELETE: "Eliminar de nuestra base",
};

type ProviderTab = "resumen" | "lists" | "descuentos" | "orders" | "credentials" | "sync" | "catalog" | "config" | "margins" | "invid-account" | "nb-account" | "elit-account" | "gn-account" | "air-account" | "nt-account" | "sb-account" | "dt-account" | "pt-account" | "demo-account";

const VALID_PROVIDER_TABS: ProviderTab[] = [
  "resumen", "lists", "descuentos", "orders", "credentials", "sync", "config", "margins", "catalog", "invid-account", "nb-account", "elit-account", "gn-account", "air-account", "nt-account", "sb-account", "dt-account", "pt-account", "demo-account",
];

const INTERVAL_OPTIONS = [
  { minutes: 60, label: "Cada 1 hora" },
  { minutes: 120, label: "Cada 2 horas" },
  { minutes: 240, label: "Cada 4 horas" },
  { minutes: 360, label: "Cada 6 horas" },
  { minutes: 720, label: "Cada 12 horas" },
  { minutes: 1440, label: "Cada 24 horas" },
];

export default function ProviderDetailPage({ params }: { params: Promise<{ provider: string }> }) {
  const { provider: raw } = use(params);
  const provider = raw.toUpperCase() as Provider;
  const valid = isProviderKey(provider);
  const listBased = isListProvider(provider);
  // Local de venta que NODO lee de HardGamers / Compra Gamer: sus productos llegan solos,
  // sin listas, stock ni pedidos. Solo se le carga el descuento que te hace.
  const retailLocal = provider.startsWith("LIST_RETAIL_");
  // Distribuidor de ejemplo del recorrido: muestra todas las pestañas con contenido demo.
  const demo = isDemoProvider(provider);
  const hasAdapter = IMPLEMENTED_PROVIDERS.includes(provider);
  // Ashir, HDC, Gaming City: no hay API. El Excel del comercio es el canal.
  const spreadsheet = !listBased && !hasAdapter;

  const [tab, setTabRaw] = useState<ProviderTab>(retailLocal ? "descuentos" : listBased || spreadsheet ? "lists" : "resumen");
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);
  // "Mi cuenta" y "Márgenes" son secciones de Configuración: los links viejos (?tab=credentials) llevan ahí.
  const setTab = useCallback((next: ProviderTab) => {
    if (next === "credentials" || next === "margins") {
      setTabRaw("config");
      setPendingAnchor(next === "credentials" ? "cfg-cuenta" : "cfg-margenes");
      return;
    }
    setTabRaw(next);
  }, []);
  const [listRefresh, setListRefresh] = useState(0);
  const [status, setStatus] = useState<ProviderStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [chatLinkId, setChatLinkId] = useState<string | null>(null);
  const [chatSeller, setChatSeller] = useState<string | null>(null);
  const [platformHidden, setPlatformHidden] = useState(false);

  const [historyKey, setHistoryKey] = useState(0);
  const tabFromQuery = useRef(false);
  const autoTabDone = useRef(false);
  const pendingRunId = useRef<string | null>(null);

  const queryTab = useSearchParams().get("tab");
  // Un proveedor por lista puede ser la tienda de un local: tiene su propia ficha.
  const [storeKind, setStoreKind] = useState<"unknown" | "store" | "other">(listBased ? "unknown" : "other");
  useEffect(() => {
    if (!listBased) {
      setStoreKind("other");
      return;
    }
    let alive = true;
    setStoreKind("unknown");
    void Promise.all([loadMyProviders(), storefrontApi.offers().then((r) => r.data).catch(() => [])]).then(([mine, offers]) => {
      if (!alive) return;
      const store = mine.some((p) => p.provider === provider && p.storefront) || offers.some((o) => o.provider === provider);
      setStoreKind(store ? "store" : "other");
    });
    return () => {
      alive = false;
    };
  }, [provider, listBased]);
  useEffect(() => {
    tabFromQuery.current = false;
    autoTabDone.current = false;
    if (VALID_PROVIDER_TABS.includes(queryTab as ProviderTab)) {
      setTab(queryTab as ProviderTab);
      tabFromQuery.current = true;
    }
  }, [provider, queryTab, setTab]);

  useEffect(() => {
    void loadMyProviders().then((list) => {
      const row = list.find((item) => item.provider === provider && item.linked);
      setChatLinkId(row?.linkId ?? null);
      setChatSeller(row?.accountManager?.name ?? null);
      setPlatformHidden(Boolean(row?.platformHidden));
    });
  }, [provider]);

  const [config, setConfig] = useState<ProviderConfig | null>(null);
  // Cotiza por lista: proveedor sin API, o proveedor con API al que este comercio le carga su Excel.
  const listPriced = listBased || spreadsheet || config?.priceChannel === "LIST";
  // Usable si tiene adapter o si los precios entran por planilla (Ashir no se queda en el muro).
  const implemented = hasAdapter || listPriced;

  // Un proveedor con API al que este comercio le carga su Excel abre en Listas, salvo que la URL pida otra pestaña.
  useEffect(() => {
    if (!listBased && config?.priceChannel === "LIST" && !tabFromQuery.current && !autoTabDone.current) {
      autoTabDone.current = true;
      setTab("lists");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config?.priceChannel, listBased]);
  const listFreshness = useListFreshness(listPriced ? provider : null, listRefresh);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSaved, setConfigSaved] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  useEffect(() => {
    if (!pendingAnchor || tab !== "config" || loadingConfig) return;
    const id = pendingAnchor;
    const t = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setPendingAnchor(null);
    }, 120);
    return () => window.clearTimeout(t);
  }, [pendingAnchor, tab, loadingConfig]);

  const [clearingZeroStock, setClearingZeroStock] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [dangerResult, setDangerResult] = useState<{ ok: boolean; msg: string } | null>(null);
  // Vacía el catálogo de toda la organización, no solo el de quien lo pide.
  const purgeAllowed = useCan("catalog.purge");
  // `null` = todavía no se sabe: no se esconde nada; el servidor igual corta.
  const manageAllowed = useCan("providers.manage");
  const [superadmin, setSuperadmin] = useState(false);
  const canPurge = superadmin || purgeAllowed === true;
  const canManage = superadmin || manageAllowed !== false;
  const [isRetailer, setIsRetailer] = useState(() => isRetailerSession());

  useEffect(() => {
    setSuperadmin(isAdmin());
    setIsRetailer(isRetailerSession());
  }, []);

  // Formas de pago que había al abrir el formulario: las que aparezcan después
  // (aprendidas del carrito mientras tanto) no se pisan al guardar.
  const loadedPaymentIds = useRef<Set<string>>(new Set());

  async function loadConfig() {
    setLoadingConfig(true);
    try {
      const res = await providersApi.getConfig(provider);
      loadedPaymentIds.current = new Set((res.data.paymentOptions ?? []).map((o) => o.id));
      setConfig({
        ...res.data,
        acceptsOffline: Boolean(res.data.acceptsOffline),
        acceptsScheme: Boolean(res.data.acceptsScheme),
        offlineIvaAdjustment: res.data.offlineIvaAdjustment ?? null,
        schemeIvaAdjustment: res.data.schemeIvaAdjustment ?? null,
        schemeDiscountPercent: res.data.schemeDiscountPercent ?? null,
        hideUnsyncedCatalog: Boolean(res.data.hideUnsyncedCatalog),
      });
    } catch {
      setConfig(null);
    } finally {
      setLoadingConfig(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setSavingConfig(true);
    setConfigSaved(false);
    setConfigError(null);
    try {
      const fresh = await providersApi.getConfig(provider).catch(() => null);
      const learnedMeanwhile = (fresh?.data.paymentOptions ?? []).filter((o) => !loadedPaymentIds.current.has(o.id));
      const res = await providersApi.updateConfig(provider, {
        enabled: config.enabled,
        priceChannel: config.priceChannel,
        manualIibbPercent: config.manualIibbPercent == null ? null : Number(config.manualIibbPercent),
        manualPerceptionsPercent: config.manualPerceptionsPercent == null ? null : Number(config.manualPerceptionsPercent),
        // Lista completa: lo que se borró en pantalla se borra de verdad. Una fila
        // sin nombre es una que se agregó y no se llenó, no se guarda.
        paymentOptions: [...(config.paymentOptions ?? []).filter((o) => o.label.trim()), ...learnedMeanwhile],
        shippingMethods: (config.shippingMethods ?? []).filter((m) => m.label.trim()),
        freeShippingFrom: config.freeShippingFrom ? Number(config.freeShippingFrom) : null,
        freeShippingCurrency: config.freeShippingFrom ? (config.freeShippingCurrency ?? "ARS") : null,
        syncIntervalMinutes: config.syncIntervalMinutes,
        missingProductAction: config.missingProductAction,
        zeroStockAction: config.zeroStockAction,
        hideUnsyncedCatalog: Boolean(config.hideUnsyncedCatalog),
        ...(provider === "AIR" ? { stockWarehouses: config.stockWarehouses ?? [] } : {}),
        priceMarkupPercent: Number(config.priceMarkupPercent) || 0,
        minStockThreshold: Number(config.minStockThreshold) || 0,
        acceptsOffline: Boolean(config.acceptsOffline),
        acceptsScheme: Boolean(config.acceptsScheme),
        offlineIvaAdjustment: config.offlineIvaAdjustment,
        schemeIvaAdjustment: config.schemeIvaAdjustment,
        schemeDiscountPercent:
          config.schemeDiscountPercent == null || config.schemeDiscountPercent === ""
            ? null
            : Number(config.schemeDiscountPercent),
      });
      setConfig(res.data);
      loadedPaymentIds.current = new Set((res.data.paymentOptions ?? []).map((o) => o.id));
      invalidateMyProviders();
      invalidateShippingEstimates();
      setConfigSaved(true);
      setTimeout(() => setConfigSaved(false), 3000);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setConfigError(msg || "No se pudo guardar la configuración");
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleClearZeroStock() {
    if (!window.confirm(`¿Borrar ya mismo todos los productos de ${providerLabel(provider)} con stock 0? Esta acción no se puede deshacer.`)) return;
    setClearingZeroStock(true);
    setDangerResult(null);
    try {
      const res = await providersApi.clearZeroStock(provider);
      setDangerResult({ ok: true, msg: `${res.data.deleted.toLocaleString("es-AR")} productos sin stock eliminados` });
      await loadStatus();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setDangerResult({ ok: false, msg: msg || "Error al limpiar sin stock" });
    } finally {
      setClearingZeroStock(false);
    }
  }

  async function handleDeleteAllProducts() {
    if (!window.confirm(`¿Eliminar TODOS los productos de ${providerLabel(provider)} de nuestra base? Esta acción no se puede deshacer. Vas a tener que sincronizar de nuevo para recuperarlos.`)) return;
    setDeletingAll(true);
    setDangerResult(null);
    try {
      const res = await providersApi.deleteAllProducts(provider);
      setDangerResult({ ok: true, msg: `${res.data.deleted.toLocaleString("es-AR")} productos eliminados del catálogo` });
      await loadStatus();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setDangerResult({ ok: false, msg: msg || "Error al eliminar productos" });
    } finally {
      setDeletingAll(false);
    }
  }

  async function loadStatus(opts?: { silent?: boolean }) {
    if (!opts?.silent) setLoadingStatus(true);
    try {
      const res = await providersApi.status(provider);
      setStatus(res.data);
      return res.data;
    } catch {
      if (!opts?.silent) setStatus(null);
      return null;
    } finally {
      if (!opts?.silent) setLoadingStatus(false);
    }
  }

  useEffect(() => { loadStatus(); loadConfig(); }, [provider]); // eslint-disable-line react-hooks/exhaustive-deps

  const liveSync = isLiveSyncRun(status?.currentRun) || syncing;
  // El mínimo depende de la cuenta (Solution Box por API oficial: 1 h). Sin status, el de siempre.
  const minSync = status?.minSyncMinutes ?? MIN_SYNC_MINUTES[provider] ?? 0;

  const retailPreparing = retailLocal && !loadingStatus && !(status?.total && status.total > 0);
  useEffect(() => {
    if (!retailPreparing) return;
    const id = setInterval(() => void loadStatus({ silent: true }), 15_000);
    return () => clearInterval(id);
  }, [retailPreparing, provider]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!liveSync) return;
    const id = setInterval(() => void loadStatus({ silent: true }), 1200);
    return () => clearInterval(id);
  }, [liveSync, provider]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = pendingRunId.current;
    const run = status?.currentRun;
    if (!id || !run || run.id !== id || run.status === "RUNNING") return;
    pendingRunId.current = null;
    if (run.status === "OK") {
      setSyncResult({
        ok: true,
        msg: `Sincronización completa: ${summarizeSyncRun(run)}`,
      });
      setHistoryKey((n) => n + 1);
    } else {
      setSyncResult({ ok: false, msg: friendlyErrorMessage(run.errorMessage, { provider: PROVIDER_LABELS[provider], fallback: "Error al sincronizar" }) });
    }
    setSyncing(false);
  }, [status?.currentRun]);

  useEffect(() => {
    if (autoTabDone.current || loadingStatus || !status) return;
    if (status.provider !== provider) return;
    autoTabDone.current = true;
    if (tabFromQuery.current) return;
    // Por lista (o local de venta) no hay cuenta que cargar: no se manda a Configuración.
    if (!listPriced && !canSyncProvider(status)) setTab("credentials");
  }, [loadingStatus, status, provider, setTab, listPriced]);

  async function handleSync() {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await providersApi.sync(provider);
      const d = res.data;
      if (d.runId) pendingRunId.current = d.runId;
      const live = await loadStatus({ silent: true });
      const liveRun = live?.currentRun;
      if (!pendingRunId.current && isLiveSyncRun(liveRun) && liveRun) {
        pendingRunId.current = liveRun.id;
      }
      if (catalogSyncKickoff(d) || isLiveSyncRun(liveRun)) {
        setHistoryKey((n) => n + 1);
        return;
      }
      pendingRunId.current = null;
      setSyncResult({
        ok: true,
        msg: `Sincronización completa: ${summarizeSyncRun({
          processed: d.synced,
          created: d.created ?? 0,
          updated: d.updated ?? 0,
          unchanged: d.unchanged ?? 0,
        })}`,
      });
      await loadStatus({ silent: true });
      setHistoryKey((n) => n + 1);
      setSyncing(false);
    } catch (err: unknown) {
      const live = await loadStatus({ silent: true });
      const liveRun = live?.currentRun;
      if (isLiveSyncRun(liveRun) && liveRun) {
        pendingRunId.current = liveRun.id;
        setHistoryKey((n) => n + 1);
        return;
      }
      pendingRunId.current = null;
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setSyncResult({ ok: false, msg: msg || "Error al sincronizar" });
      setSyncing(false);
    }
  }

  if (!valid) {
    return <div className="flex-1 flex items-center justify-center text-surface-500 text-sm">Proveedor inválido.</div>;
  }
  if (storeKind === "unknown") {
    return (
      <div className="flex-1 flex items-center justify-center">
        <NodoSpinner />
      </div>
    );
  }
  if (storeKind === "store") return <StoreProviderDetail provider={provider} initialTab={queryTab} />;

  return (
    <>
          <header className="flex-shrink-0 border-b border-surface-800 bg-surface-950 px-4 sm:px-6 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <Link href="/proveedores" className="text-surface-500 hover:text-white transition-colors flex-shrink-0 lg:hidden">
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div className="min-w-0">
                <ProviderBadge provider={provider} variant="inline" size="lg" className="mb-0.5" />
                <p className="flex flex-wrap items-center gap-2 text-xs text-surface-400">
                  {(() => {
                    const health = (status as { health?: SyncHealth | null } | null)?.health;
                    // «Al día» solo si de verdad lo está: con la última prueba fallida o precios viejos, se dice.
                    const old = !status?.lastSyncedAt || Date.now() - new Date(status.lastSyncedAt).getTime() > 2 * 86_400_000;
                    const pill = listPriced
                      ? [retailLocal ? "Local de venta" : "Por lista", "bg-sky-500/15 text-sky-300"]
                      : !status
                        ? ["…", "bg-surface-800 text-surface-400"]
                        : health?.paused
                          ? ["Pausado", "bg-amber-500/15 text-amber-300"]
                          : !status.hasCredentials && !status.publicCatalog
                            ? ["Falta la cuenta", "bg-red-500/15 text-red-300"]
                            : health?.failing
                              ? ["Con error", "bg-red-500/15 text-red-300"]
                              : old || health?.stalePrices
                                ? ["Desactualizado", "bg-amber-500/15 text-amber-300"]
                                : ["Al día", "bg-emerald-500/15 text-emerald-300"];
                    return <span className={`rounded-full px-2 py-0.5 font-semibold ${pill[1]}`}>{pill[0]}</span>;
                  })()}
                  <span className="hidden sm:inline">
                    {listPriced
                      ? retailLocal
                        ? "Precios que publica en su web, con IVA · se actualizan solos"
                        : "Precios de la lista que subís"
                      : status?.lastSyncedAt
                        ? `Precios del ${new Date(status.lastSyncedAt).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}${config?.enabled ? ` · se actualizan cada ${Math.round(config.syncIntervalMinutes / 60)} h` : ""}`
                        : "Todavía sin actualizar"}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {chatLinkId && (
                <Link
                  href={`/mensajes?linkId=${chatLinkId}`}
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium border border-brand-500/40 hover:border-brand-400 text-brand-200 hover:text-white rounded-lg px-2.5 py-1.5 max-w-[14rem] truncate"
                  title={chatSeller ? `Hablar con ${chatSeller}` : "Hablar"}
                >
                  <MessageSquare className="w-3.5 h-3.5 flex-shrink-0" />
                  {chatSeller ? `Hablar con ${chatSeller}` : "Hablar"}
                </Link>
              )}
              {providerPortal(provider) && (
                <a href={providerPortal(provider)!.url} target="_blank" rel="noreferrer" className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium border border-surface-700 hover:border-surface-500 text-surface-200 hover:text-white rounded-lg px-2.5 py-1.5">
                  <ExternalLink className="w-3.5 h-3.5" /> Abrir el portal
                </a>
              )}
              {!listPriced && implemented && canManage && (
                <button
                  type="button"
                  onClick={() => { setTab("sync"); void handleSync(); }}
                  disabled={syncing || isLiveSyncRun(status?.currentRun) || !canSyncProvider(status)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-600 hover:bg-brand-500 disabled:opacity-40 text-white rounded-lg px-2.5 py-1.5"
                  title={!canSyncProvider(status) ? "Cargá la cuenta primero" : undefined}
                >
                  {syncing || isLiveSyncRun(status?.currentRun) ? <NodoSpinner className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">Actualizar precios ahora</span>
                </button>
              )}
              <PrefsPanel />
            </div>
          </header>

          {!implemented ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
              <Boxes className="w-8 h-8 text-surface-700" />
              <p className="text-sm text-surface-400 max-w-sm">
                {providerLabel(provider)} todavía no tiene integración real construida. Va a
                sumarse más adelante, uno por uno, con datos reales.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5">
                {!listPriced && (
                  <SyncHealthBanner
                    health={(status as { health?: SyncHealth | null } | null)?.health}
                    providerName={providerLabel(provider)}
                    syncing={syncing}
                    canManage={canManage}
                    onSync={() => void handleSync()}
                    onOpenAccount={() => setTab("credentials")}
                    onOpenSyncSettings={() => setTab("sync")}
                  />
                )}

                {retailPreparing && (
                  <div role="status" className="flex gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3">
                    <Loader2 className="mt-0.5 h-4 w-4 flex-shrink-0 animate-spin text-sky-300" />
                    <div className="text-sm">
                      <p className="font-semibold text-white">Estamos trayendo los productos de {providerLabel(provider)}</p>
                      <p className="mt-1 text-surface-300">
                        La primera vez tarda unos minutos. No hace falta que hagas nada: cuando terminen aparecen solos en la
                        búsqueda y en el comparador, y esta pantalla se actualiza sola.
                      </p>
                    </div>
                  </div>
                )}

                {/* Stats */}
                {retailLocal ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="Productos" value={status?.total} icon={Boxes} loading={loadingStatus} />
                  <div className="bg-surface-900 border border-surface-800 rounded-xl p-4 flex flex-col justify-between">
                    <span className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider">Precios</span>
                    <span className="text-sm font-semibold text-white mt-1">Los de su web, con IVA</span>
                  </div>
                  <div className="bg-surface-900 border border-surface-800 rounded-xl p-4 flex flex-col justify-between">
                    <span className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider">De dónde salen</span>
                    <span className="text-sm font-semibold text-white mt-1">Se actualizan solos</span>
                  </div>
                  <div className="bg-surface-900 border border-surface-800 rounded-xl p-4 flex flex-col justify-between">
                    <span className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider">Última actualización</span>
                    <span className="text-sm font-semibold text-white mt-1">
                      {status?.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                    </span>
                  </div>
                </div>
                ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="En catálogo" value={status?.total} icon={Boxes} loading={loadingStatus} />
                  <StatCard label="Con stock" value={status?.withStock} icon={PackageCheck} loading={loadingStatus} accent="emerald" />
                  {listPriced ? (
                    <div className="bg-surface-900 border border-surface-800 rounded-xl p-4 flex flex-col justify-between">
                      <span className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider">Lista de precios</span>
                      <button onClick={() => setTab("lists")} className={`flex items-center gap-1.5 text-sm font-semibold mt-1 text-left ${
                        listFreshness ? FRESHNESS_TONE[freshnessLabel(listFreshness).tone] : "text-surface-400"
                      }`}>
                        <CalendarClock className="w-4 h-4 flex-shrink-0" />
                        {listFreshness ? freshnessLabel(listFreshness).text : "Cargando…"}
                      </button>
                    </div>
                  ) : (
                  <div className="bg-surface-900 border border-surface-800 rounded-xl p-4 flex flex-col justify-between">
                    <span className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider">Tu cuenta</span>
                    {loadingStatus ? (
                      <Loader2 className="w-4 h-4 animate-spin text-surface-600 mt-2" />
                    ) : status?.hasCredentials ? (
                      <button onClick={() => setTab("credentials")} className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400 mt-1 hover:text-emerald-300 transition-colors">
                        <CheckCircle2 className="w-4 h-4" /> Configurada
                      </button>
                    ) : status?.publicCatalog ? (
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-sky-400 mt-1">
                        <CheckCircle2 className="w-4 h-4" /> Catálogo público
                      </span>
                    ) : (
                      <button onClick={() => setTab("credentials")} className="flex items-center gap-1.5 text-sm font-semibold text-surface-400 hover:text-white mt-1 transition-colors">
                        <KeyRound className="w-4 h-4" /> Cargar cuenta
                      </button>
                    )}
                  </div>
                  )}
                  <div className="bg-surface-900 border border-surface-800 rounded-xl p-4 flex flex-col justify-between">
                    <span className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider">{listPriced ? "Última lista" : "Última sync"}</span>
                    <span className="text-sm font-semibold text-white mt-1">
                      {listPriced
                        ? listFreshness?.lastImportAt ? new Date(listFreshness.lastImportAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—"
                        : status?.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                    </span>
                  </div>
                </div>
                )}

                {/* Tabs */}
                <div className="flex border-b border-surface-800 overflow-x-auto scrollbar-none" data-tour="provider-tabs">
                  {[
                    ...(demo || retailLocal ? [] : [{ key: "resumen" as const, label: "Resumen" }]),
                    ...(listPriced && !retailLocal ? [{ key: "lists" as const, label: "Listas", shortLabel: "Listas" }] : []),
                    ...(listBased && isRetailer && !demo
                      ? [{ key: "descuentos" as const, label: retailLocal ? "Tu descuento" : "Descuentos", shortLabel: "Desc." }]
                      : []),
                    ...((listBased || spreadsheet) && !demo
                      ? []
                      : [{ key: "sync" as const, label: "Actualizaciones", shortLabel: "Sync" }]),
                    { key: "catalog" as const, label: "Catálogo" },
                    ...(listPriced && !retailLocal ? [{ key: "orders" as const, label: "Pedidos", shortLabel: "Pedidos" }] : []),
                    ...(provider === "INVID" ? [{ key: "invid-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(provider === "NEW_BYTES" ? [{ key: "nb-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(provider === "ELIT" ? [{ key: "elit-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(provider === "GRUPO_NUCLEO" ? [{ key: "gn-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(provider === "AIR" ? [{ key: "air-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(provider === "NEW_TREE" ? [{ key: "nt-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(provider === "SOLUTION_BOX" ? [{ key: "sb-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(provider === "DISTECNA" ? [{ key: "dt-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(provider === "POLYTECH" ? [{ key: "pt-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    ...(demo ? [{ key: "demo-account" as const, label: "Pedidos y cuenta", shortLabel: "Cuenta" }] : []),
                    { key: "config" as const, label: "Configuración", shortLabel: "Config" },
                  ].map(({ key, label, shortLabel }) => (
                    <button
                      key={key}
                      onClick={() => setTab(key)}
                      className={`text-sm font-medium px-4 py-2.5 border-b-2 -mb-px transition-all whitespace-nowrap flex-shrink-0 ${
                        tab === key ? "border-brand-500 text-brand-700 dark:text-brand-400" : "border-transparent text-surface-500 hover:text-surface-300"
                      }`}
                    >
                      {shortLabel ? (
                        <>
                          <span className="sm:hidden">{shortLabel}</span>
                          <span className="hidden sm:inline">{label}</span>
                        </>
                      ) : (
                        label
                      )}
                    </button>
                  ))}
                </div>

                {platformHidden && (
                  <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
                    El administrador de la plataforma ocultó este proveedor: lo que cargues o sincronices queda guardado,
                    pero no aparece en el buscador ni en el catálogo hasta que vuelva a estar visible.
                  </div>
                )}

                {tab === "orders" && listPriced && <NodoOrdersPanel provider={provider} />}
                {tab === "descuentos" && listBased && isRetailer && !demo && <ListDiscountsPanel provider={provider} providerName={providerLabel(provider)} />}

                {demo && tab === "lists" && <DemoListsPanel providerName={providerLabel(provider)} />}
                {tab === "lists" && listPriced && !demo && (
                  <ListImportsPanel
                    provider={provider}
                    uploadsAsBase={listBased && (isAdmin() || !isRetailer)}
                    onApplied={() => {
                      void loadStatus();
                      setListRefresh((k) => k + 1);
                    }}
                  />
                )}

                {demo && tab === "sync" && <DemoSyncPanel providerName={providerLabel(provider)} />}
                {demo && tab === "demo-account" && <DemoAccountPanel provider={provider} providerName={providerLabel(provider)} />}


                {tab === "sync" && !demo && (
                  <div className="max-w-3xl flex flex-col gap-4">
                    <div className="border border-surface-800 rounded-xl p-5 flex flex-col gap-4">
                      <p className="text-sm text-surface-400">
                        Trae el catálogo completo de {providerLabel(provider)} y lo guarda en nuestra base.
                        Las búsquedas de los usuarios consultan esta base, no la API del proveedor en vivo.
                      </p>
                      {loadingStatus ? (
                        <div className="flex items-center gap-2 text-xs text-surface-500 py-1">
                          <NodoSpinner className="w-3.5 h-3.5" />
                          Verificando cuenta…
                        </div>
                      ) : !canSyncProvider(status) ? (
                        <div className="flex items-start gap-2.5 bg-amber-500/8 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs rounded-lg px-3.5 py-2.5">
                          <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                          Necesitás <button type="button" onClick={() => setTab("credentials")} className="underline font-medium">cargar tu cuenta</button> antes de sincronizar.
                        </div>
                      ) : null}
                      {status?.publicCatalog && !status.hasCredentials && (
                        <p className="text-xs text-surface-500">
                          Este catálogo es público: se sincroniza sin login. Los precios son los que publica el sitio (lista, no necesariamente mayorista).
                        </p>
                      )}
                      <button
                        onClick={handleSync}
                        disabled={!canManage || syncing || isLiveSyncRun(status?.currentRun) || loadingStatus || !canSyncProvider(status)}
                        title={canManage ? undefined : "Necesitás el permiso “Configurar proveedores”"}
                        className="flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-500 disabled:opacity-40 text-white text-sm font-semibold rounded-lg py-2.5 transition-all"
                      >
                        {syncing || isLiveSyncRun(status?.currentRun) ? <NodoSpinner className="w-4 h-4" /> : <RefreshCw className="w-4 h-4" />}
                        {syncing || isLiveSyncRun(status?.currentRun) ? "Sincronizando..." : "Sincronizar ahora"}
                      </button>
                      {(syncing || isLiveSyncRun(status?.currentRun)) && (
                        <SyncProgressBar run={status?.currentRun} />
                      )}
                      {syncResult && (
                        <div className={`flex items-center gap-2 text-xs rounded-lg px-3.5 py-2.5 ${
                          syncResult.ok
                            ? "bg-emerald-500/8 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
                            : "bg-red-500/8 border border-red-500/20 text-red-400"
                        }`}>
                          {syncResult.ok ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <XCircle className="w-4 h-4 flex-shrink-0" />}
                          {syncResult.msg}
                        </div>
                      )}
                    </div>

                    <CatalogSyncHistory provider={provider} refreshKey={historyKey} live={liveSync} />
                  </div>
                )}

                {tab === "config" && (
                  <div className="grid gap-5 lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start" data-tour="provider-tab-content">
                    <nav aria-label="Secciones de la configuración" className="flex gap-1 overflow-x-auto rounded-xl border border-surface-800 bg-surface-900/60 p-1.5 lg:sticky lg:top-4 lg:flex-col lg:overflow-visible">
                      {[
                        ...(!listBased || demo ? [["cfg-cuenta", "Cuenta y conexión"]] : []),
                        ...(isRetailer ? [["cfg-compra", "Impuestos, pago y envío"]] : []),
                        ...(!listBased ? [["cfg-actualizacion", "Actualización automática"]] : []),
                        ["cfg-stock", "Stock y catálogo"],
                        ...(isRetailer && !demo ? [["cfg-margenes", "Márgenes de venta"]] : []),
                        ...(canPurge || (isRetailer && canManage) ? [["cfg-peligro", "Zona de peligro"]] : []),
                      ].map(([id, label]) => (
                        <a
                          key={id}
                          href={`#${id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                          }}
                          className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-surface-400 transition-colors hover:bg-surface-800 hover:text-white"
                        >
                          {label}
                        </a>
                      ))}
                    </nav>
                    <div className="flex min-w-0 max-w-3xl flex-col gap-5">
                    {(!listBased || demo) && (
                      <section id="cfg-cuenta" className="scroll-mt-4 flex flex-col gap-3">
                        <h2 className="text-base font-semibold text-white">Cuenta y conexión</h2>
                        {demo ? (
                          <DemoCredentialsCard providerName={providerLabel(provider)} />
                        ) : canManage ? (
                          <ProviderCredentialForm provider={provider} onChanged={loadStatus} />
                        ) : (
                          <NoPermissionNote text="Las credenciales de proveedores las carga quien tiene el permiso “Configurar proveedores”." />
                        )}
                      </section>
                    )}
                    {loadingConfig ? (
                      <div className="flex items-center justify-center py-16">
                        <Loader2 className="w-5 h-5 animate-spin text-brand-500" />
                      </div>
                    ) : !config ? (
                      <p className="text-sm text-surface-400 py-8">
                        No se pudo cargar la configuración. Recargá la página o avisá si sigue fallando.
                      </p>
                    ) : (
                      <form onSubmit={handleSaveConfig} className="flex flex-col gap-5">
                        {isRetailer && (
                          <section id="cfg-compra" className="scroll-mt-4 flex flex-col gap-3">
                            <h2 className="text-base font-semibold text-white">Impuestos, pago, envío, offline y esquema</h2>
                            <ProviderPurchaseConfig provider={provider} config={config} onChange={setConfig} />
                          </section>
                        )}

                        {!listBased && (
                        <div id="cfg-actualizacion" className="scroll-mt-4 border border-surface-800 rounded-xl p-5 flex flex-col gap-4">
                          <div className="flex items-center gap-2 text-sm font-semibold text-white">
                            <Settings className="w-4 h-4 text-brand-700 dark:text-brand-400" />
                            Sincronización automática
                          </div>

                          <div className="flex items-center justify-between bg-surface-800 rounded-lg px-3.5 py-3">
                            <div>
                              <p className="text-sm text-surface-200">Sincronización activa</p>
                              <p className="text-xs text-surface-500">Se sincroniza solo, según el intervalo, sin que apretés el botón.</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setConfig({ ...config, enabled: !config.enabled })}
                              className={`w-10 rounded-full relative transition-colors flex-shrink-0 ${config.enabled ? "bg-brand-600" : "bg-surface-600"}`}
                              style={{ height: 22 }}
                            >
                              <span className={`absolute top-0.5 bg-white rounded-full transition-all ${config.enabled ? "left-[22px]" : "left-0.5"}`} style={{ width: 18, height: 18 }} />
                            </button>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-surface-400 mb-1.5">Intervalo de sincronización</label>
                            <select
                              value={Math.max(config.syncIntervalMinutes, minSync)}
                              onChange={(e) => setConfig({ ...config, syncIntervalMinutes: Number(e.target.value) })}
                              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition-all"
                            >
                              {INTERVAL_OPTIONS.filter((o) => o.minutes >= minSync).map((o) => (
                                <option key={o.minutes} value={o.minutes}>{o.label}</option>
                              ))}
                            </select>
                            {minSync > 0 && status?.officialApi && (
                              <p className="text-[11px] text-amber-400/90 mt-1.5 leading-relaxed">
                                Por la API de {providerLabel(provider)} el listado admite 2 consultas por hora: se sincroniza como mucho cada hora y
                                “Sincronizar ahora” espera 60 minutos entre intentos.
                              </p>
                            )}
                            {minSync > 0 && !status?.officialApi && (
                              <p className="text-[11px] text-amber-400/90 mt-1.5 leading-relaxed">
                                {SUSPENDS_ON_FREQUENT_SYNC.includes(provider)
                                  ? `${providerLabel(provider)} suspende la cuenta si se consulta seguido`
                                  : `Para no saturar a ${providerLabel(provider)}`}
                                : se sincroniza como mucho cada {minSync / 60} horas y “Sincronizar ahora” espera{" "}
                                {SUSPENDS_ON_FREQUENT_SYNC.includes(provider) ? 60 : 30} minutos entre intentos.
                              </p>
                            )}
                            <p className="text-[11px] text-surface-500 mt-1.5 leading-relaxed">
                              La sincronización automática corre entre las 6:00 y las 23:00 (hora Argentina) y se revisa cada
                              30 minutos. De noche no se sincroniza sola; si necesitás precios al momento, usá “Sincronizar ahora”.
                            </p>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-surface-400 mb-1.5">Prefijo de SKU</label>
                            <input
                              disabled
                              value={SKU_PREFIX[provider] ?? "—"}
                              className="w-full bg-surface-800/50 border border-surface-800 rounded-lg px-3.5 py-2.5 text-sm text-surface-500 font-mono cursor-not-allowed"
                            />
                            <p className="text-[11px] text-surface-500 mt-1">Fijo del proveedor, no editable.</p>
                          </div>
                        </div>
                        )}

                        {/* El viejo "markup sobre el precio del proveedor" ya no toca el costo:
                            el precio de venta se arma en la pestaña Márgenes de venta. */}
                        <div id="cfg-stock" className="scroll-mt-4 border border-surface-800 rounded-xl p-5 flex flex-col gap-4">
                          <div className="text-sm font-semibold text-white">Manejo de stock y catálogo</div>
                          <div className="flex items-center justify-between gap-3 bg-surface-800 rounded-lg px-3.5 py-3">
                            <div>
                              <p className="text-sm text-surface-200">Ocultar productos sin precio</p>
                              <p className="text-xs text-surface-500">
                                No lista la ficha si todavía no sincronizaste esta cuenta, ni los productos que el distribuidor mandó sin precio o sin stock.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setConfig({ ...config, hideUnsyncedCatalog: !config.hideUnsyncedCatalog })}
                              className={`w-10 rounded-full relative transition-colors flex-shrink-0 ${config.hideUnsyncedCatalog ? "bg-brand-600" : "bg-surface-600"}`}
                              style={{ height: 22 }}
                              aria-pressed={Boolean(config.hideUnsyncedCatalog)}
                              aria-label="Ocultar productos sin precio"
                            >
                              <span className={`absolute top-0.5 bg-white rounded-full transition-all ${config.hideUnsyncedCatalog ? "left-[22px]" : "left-0.5"}`} style={{ width: 18, height: 18 }} />
                            </button>
                          </div>
                          {provider === "AIR" && (
                            <div>
                              <p className="block text-xs font-medium text-surface-400 mb-1.5">Depósitos de Air que ves</p>
                              <div className="flex flex-wrap gap-2">
                                {AIR_WAREHOUSES.map((w) => {
                                  const chosen = config.stockWarehouses ?? [];
                                  const on = chosen.includes(w.id);
                                  return (
                                    <button
                                      key={w.id}
                                      type="button"
                                      aria-pressed={on}
                                      onClick={() =>
                                        setConfig({
                                          ...config,
                                          stockWarehouses: on ? chosen.filter((id) => id !== w.id) : [...chosen, w.id],
                                        })
                                      }
                                      className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${on ? "border-brand-500 bg-brand-600/20 text-white" : "border-surface-700 bg-surface-800 text-surface-300 hover:border-surface-500"}`}
                                    >
                                      {w.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <p className="text-[11px] text-surface-500 mt-1.5 leading-relaxed">
                                {(config.stockWarehouses ?? []).length === 0
                                  ? "Sin elegir, el stock suma todos los depósitos. Elegí desde cuál comprás para ver solo ese stock."
                                  : "El stock es el de estos depósitos, ya descontado lo reservado."}{" "}
                                Al guardar se actualiza enseguida, sin esperar la próxima sincronización.
                              </p>
                            </div>
                          )}
                          <div>
                            <label className="block text-xs font-medium text-surface-400 mb-1.5">Stock mínimo del proveedor</label>
                            <input
                              type="number"
                              min={0}
                              step="1"
                              value={config.minStockThreshold}
                              onChange={(e) => setConfig({ ...config, minStockThreshold: Number(e.target.value) })}
                              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition-all"
                            />
                            <p className="text-[11px] text-surface-500 mt-1">
                              Si el proveedor informa esta cantidad o menos, lo tratamos como sin stock (stock 0). Ej: 0 = usar el stock tal cual lo informa.
                            </p>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-surface-400 mb-1.5">Producto con stock 0 en la última sync</label>
                            <select
                              value={config.zeroStockAction}
                              onChange={(e) => setConfig({ ...config, zeroStockAction: e.target.value as ZeroStockAction })}
                              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition-all"
                            >
                              {(Object.keys(ZERO_STOCK_ACTION_LABELS) as ZeroStockAction[]).map((k) => (
                                <option key={k} value={k}>{ZERO_STOCK_ACTION_LABELS[k]}</option>
                              ))}
                            </select>
                            <p className="text-[11px] text-surface-500 mt-1">
                              «Mostrar igual»: siguen en el catálogo. «Ocultar»: no se listan en búsqueda, salvo que actives «Incluir sin stock». «Eliminar»: se borran en la sync.
                            </p>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-surface-400 mb-1.5">Producto que dejó de venir en la última sync</label>
                            <select
                              value={shownMissingAction(config.missingProductAction)}
                              onChange={(e) => setConfig({ ...config, missingProductAction: e.target.value as MissingProductAction })}
                              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500 transition-all"
                            >
                              {(["HIDE", "DELETE"] as MissingProductAction[]).map((k) => (
                                <option key={k} value={k}>{MISSING_ACTION_LABELS[k]}</option>
                              ))}
                            </select>
                            <p className="text-[11px] text-surface-500 mt-1">
                              Si este distribuidor deja de mandar un producto, no se sigue mostrando con un precio viejo.
                            </p>
                          </div>
                        </div>

                        {config.lastSyncError && (
                          <div className="flex items-start gap-2.5 bg-red-500/8 border border-red-500/20 text-red-400 text-xs rounded-lg px-3.5 py-2.5">
                            <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                            Último error de sincronización: {friendlyErrorMessage(config.lastSyncError, { provider: PROVIDER_LABELS[provider] })}
                          </div>
                        )}

                        <div className="sticky bottom-0 z-10 -mx-1 border-t border-surface-800 bg-surface-950/95 px-1 py-3 backdrop-blur">
                        <button
                          type="submit"
                          disabled={savingConfig || !canManage}
                          title={canManage ? undefined : "Necesitás el permiso “Configurar proveedores”"}
                          className="flex w-full items-center justify-center gap-2 bg-brand-600 hover:bg-brand-500 disabled:opacity-40 text-white text-sm font-semibold rounded-lg py-2.5 transition-all"
                        >
                          {savingConfig ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                          {savingConfig ? "Guardando..." : "Guardar configuración"}
                        </button>
                        <p className="mt-1.5 text-center text-[11px] text-surface-500">Guarda impuestos, pago, envío, actualización y stock. La cuenta y los márgenes se guardan en su sección.</p>
                        </div>
                        {configSaved && (
                          <div className="flex items-center gap-2 text-xs rounded-lg px-3.5 py-2.5 bg-emerald-500/8 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> Configuración guardada
                          </div>
                        )}
                        {configError && (
                          <div className="flex items-center gap-2 text-xs rounded-lg px-3.5 py-2.5 bg-red-500/8 border border-red-500/20 text-red-400">
                            <XCircle className="w-4 h-4 flex-shrink-0" /> {configError}
                          </div>
                        )}
                      </form>
                    )}

                    {isRetailer && !demo && (
                      <section id="cfg-margenes" className="scroll-mt-4 flex flex-col gap-3">
                        <h2 className="text-base font-semibold text-white">Márgenes de venta</h2>
                        <SaleMarginsPanel provider={provider} providerName={providerLabel(provider)} />
                      </section>
                    )}

                    <div id="cfg-peligro" className="scroll-mt-4 flex flex-col gap-5">
                    {!loadingConfig && config && canPurge && (
                      <div className="border border-red-500/20 rounded-xl p-5 flex flex-col gap-4">
                        <div className="flex items-center gap-2 text-sm font-semibold text-red-400">
                          <AlertTriangle className="w-4 h-4" />
                          Zona de peligro
                        </div>
                        <p className="text-xs text-surface-500">
                          Estas acciones vacían el catálogo de {providerLabel(provider)} para toda tu organización y no se pueden deshacer. Hay que volver a sincronizar para recuperarlo.
                        </p>

                        <div className="flex items-center justify-between gap-3 bg-surface-800 rounded-lg px-3.5 py-3">
                          <div>
                            <p className="text-sm text-surface-200">Limpiar sin stock</p>
                            <p className="text-xs text-surface-500">Borra ya los productos con stock 0 de {providerLabel(provider)}.</p>
                          </div>
                          <button
                            type="button"
                            onClick={handleClearZeroStock}
                            disabled={clearingZeroStock}
                            className="flex items-center gap-1.5 flex-shrink-0 bg-surface-700 hover:bg-red-500/20 hover:text-red-400 disabled:opacity-40 text-surface-200 text-xs font-semibold rounded-lg px-3 py-2 transition-all"
                          >
                            {clearingZeroStock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                            Limpiar
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3 bg-surface-800 rounded-lg px-3.5 py-3">
                          <div>
                            <p className="text-sm text-surface-200">Eliminar todo el catálogo</p>
                            <p className="text-xs text-surface-500">Borra los {(status?.total ?? 0).toLocaleString("es-AR")} productos de {providerLabel(provider)} de nuestra base.</p>
                          </div>
                          <button
                            type="button"
                            onClick={handleDeleteAllProducts}
                            disabled={deletingAll}
                            className="flex items-center gap-1.5 flex-shrink-0 bg-red-500/10 hover:bg-red-500/25 text-red-400 disabled:opacity-40 text-xs font-semibold rounded-lg px-3 py-2 transition-all"
                          >
                            {deletingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                            Eliminar todo
                          </button>
                        </div>

                        {dangerResult && (
                          <div className={`flex items-center gap-2 text-xs rounded-lg px-3.5 py-2.5 ${
                            dangerResult.ok
                              ? "bg-emerald-500/8 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
                              : "bg-red-500/8 border border-red-500/20 text-red-400"
                          }`}>
                            {dangerResult.ok ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <XCircle className="w-4 h-4 flex-shrink-0" />}
                            {dangerResult.msg}
                          </div>
                        )}
                      </div>
                    )}

                    {isRetailer && canManage && !provider.startsWith("LIST_DEMO_") && (
                      <DisconnectProviderCard provider={provider} />
                    )}
                    </div>
                    </div>
                  </div>
                )}

                {tab === "resumen" && !demo && (
                  <ProviderSummaryTab provider={provider} status={status} config={config} listPriced={listPriced} onGo={(t) => setTab(t)} />
                )}
                {tab === "catalog" && <ProviderCatalogTab provider={provider} />}

                {tab.endsWith("-account") && (
                  <PlanGate capability="providerAccountAccess">
                  {tab === "invid-account" && <InvidAccountPanel />}
                  {tab === "nb-account" && <NewBytesAccountPanel />}
                  {tab === "elit-account" && <ElitAccountPanel />}
                  {tab === "gn-account" && <GrupoNucleoAccountPanel />}
                  {tab === "air-account" && <AirAccountPanel />}
                  {tab === "nt-account" && <NewTreeAccountPanel />}
                  {tab === "sb-account" && <SolutionBoxAccountPanel />}
                  {tab === "dt-account" && <DistecnaAccountPanel />}
                  {tab === "pt-account" && <PolytechAccountPanel />}
                  </PlanGate>
                )}
              </div>
            </div>
          )}
    </>
  );
}

const FRESHNESS_TONE = {
  ok: "text-emerald-700 dark:text-emerald-400",
  warn: "text-amber-400",
  bad: "text-red-400",
  muted: "text-surface-400",
};

function StatCard({ label, value, icon: Icon, loading, accent }: {
  label: string; value: number | undefined; icon: React.ElementType; loading: boolean; accent?: "emerald";
}) {
  return (
    <div className="bg-surface-900 border border-surface-800 rounded-xl p-4">
      <div className="flex items-center gap-2 mb-1.5">
        <Icon className={`w-3.5 h-3.5 ${accent === "emerald" ? "text-emerald-700 dark:text-emerald-400" : "text-surface-500"}`} />
        <span className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider">{label}</span>
      </div>
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin text-surface-600" />
      ) : (
        <span className="text-xl font-bold text-white tabular-nums">{(value ?? 0).toLocaleString("es-AR")}</span>
      )}
    </div>
  );
}

function NoPermissionNote({ text }: { text: string }) {
  return (
    <p className="max-w-xl text-xs text-surface-400 border border-surface-800 rounded-lg px-3 py-2.5">
      {text} Pedíselo al dueño de tu organización.
    </p>
  );
}
