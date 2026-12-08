import axios from "axios";
import { friendlyErrorMessage } from "./friendlyError";
import { SESSION_EVENT, clearSession, getImpersonator, getToken, isTokenExpired, sessionHeaders, stopImpersonation } from "./auth";
import type { PaymentOption } from "./payment-options";
import type { ShippingMethod } from "./shipping";
import { HUMAN_ROUTES, resetHumanCheck, takeHumanToken } from "./turnstile";
import { isCatalogUrl, normalizeCatalogPayload, payloadNeedsFx, waitArsPerUsd } from "./fx";
import type {
  ApiClientConfig,
  ApiClientView,
  CatalogApiAddonState,
  CatalogApiOverview,
  CatalogApiScope,
  ApiWebhookEvent,
  DeliveryView,
  WebhookView,
} from "./catalog-api";
import type {
  AdminSubscriptionDetail,
  AdminSubscriptionFilter,
  AdminSubscriptionRow,
  MySubscription,
  SearchUsage,
  SetupFeeStatus,
  SubscriptionPaymentProvider,
  TenantPlan,
} from "./plans";
import type {
  ProductSale,
  ProviderSaleMargins,
  SaleMarginBase,
  SaleMarginHistoryEntry,
  SaleMarginProduct,
  SaleMarginProductsPage,
} from "./sale-margins";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

// La sesión va en la cookie HttpOnly de la API (ver lib/auth.ts): withCredentials la manda.
const api = axios.create({ baseURL: BASE_URL, withCredentials: true });

/**
 * Páginas que se ven sin sesión. Un 401 acá no significa que la sesión murió:
 * significa que alguien anónimo tocó un endpoint con auth. Nunca redirigimos
 * desde estas rutas.
 */
const PUBLIC_PAGES = new Set(["/login", "/register", "/verify-email", "/forgot-password", "/landing", "/preview", "/onboarding", "/developers"]);

api.interceptors.request.use(async (config) => {
  if (typeof window !== "undefined") {
    for (const [k, v] of Object.entries(sessionHeaders())) config.headers[k] = v;
    // Login, registro y código: van con la verificación de Cloudflare.
    if (HUMAN_ROUTES.some((route) => config.url === route)) {
      const human = await takeHumanToken();
      if (human) config.headers["x-turnstile-token"] = human;
    }
  }
  return config;
});

// El backend envuelve toda respuesta exitosa en { success: true, data }.
// Se desenvuelve acá una sola vez para que el resto del código siga
// trabajando con el payload plano (arrays, objetos) como antes.
api.interceptors.response.use(
  (response) => {
    const body = response.data as unknown;
    if (body && typeof body === "object" && "success" in (body as Record<string, unknown>)) {
      response.data = (body as { data: unknown }).data;
    }
    // Productos cotizados en pesos: se pasan a USD como el resto (ver lib/fx.ts).
    if (typeof window !== "undefined" && isCatalogUrl(response.config?.url) && payloadNeedsFx(response.data)) {
      return waitArsPerUsd().then((rate) => {
        response.data = normalizeCatalogPayload(response.data, rate);
        return response;
      });
    }
    return response;
  },
  (error) => {
    // Cloudflare no confirmó: el widget pide un token nuevo para el próximo intento.
    if (error?.response?.status === 403 && error?.response?.data?.code === "HUMAN_CHECK_REQUIRED") {
      resetHumanCheck();
    }
    // Modo vendedor: lo de compras (carrito, pedidos, cuentas) no es para el
    // vendedor. Se avisa con un texto claro en vez de un error genérico.
    if (error?.response?.status === 403 && error?.response?.data?.code === "COST_HIDDEN") {
      const data = error.response.data as { message?: string };
      if (!data.message || /^forbidden$/i.test(data.message)) {
        data.message = "Esta sección es de compras: como vendedor ves solo los precios de venta del comercio.";
      }
    }
    // Le regeneraron la contraseña: hasta completar la cuenta, todo lo demás
    // responde ACCOUNT_SETUP_REQUIRED y se lo lleva a completarla.
    if (
      typeof window !== "undefined" &&
      error?.response?.status === 403 &&
      error?.response?.data?.code === "ACCOUNT_SETUP_REQUIRED" &&
      window.location.pathname !== "/completar-cuenta"
    ) {
      window.location.assign("/completar-cuenta");
      return Promise.reject(error);
    }
    // Un 401 no siempre es "tu sesión de NODO murió". El carrito calienta
    // checkout de varios portales: si alguno contesta 401 y el JWT nuestro
    // sigue vivo, echar al usuario parece un cierre de sesión al tocar el
    // carrito. Solo limpiamos cuando el token falta o ya venció.
    if (typeof window !== "undefined" && error?.response?.status === 401 && !PUBLIC_PAGES.has(window.location.pathname)) {
      const url = String(error?.config?.url ?? "");
      if (/\/auth\/(login|register|verify-email|resend-verification|google)\b/.test(url)) {
        return Promise.reject(error);
      }
      // Sin token nunca hubo sesión que vencer: es una visita anónima que pegó
      // contra un endpoint con auth. Echarla al login diciendo que "venció la
      // sesión" es mentira y además rompe la landing.
      const token = getToken();
      if (!token) {
        return Promise.reject(error);
      }
      if (!isTokenExpired(token, 0)) {
        return Promise.reject(error);
      }
      if (getImpersonator()) {
        void stopImpersonation().then((back) => {
          if (back) {
            window.location.href = "/adminnodo?impersonacion=vencida";
          } else {
            clearSession();
            window.location.href = "/login?expired=1";
          }
        });
        return Promise.reject(error);
      }
      clearSession();
      window.location.href = "/login?expired=1";
    }
    explainError(error);
    return Promise.reject(error);
  }
);

/**
 * Errores técnicos pasados a texto para el comercio, en el mismo lugar donde las
 * pantallas los leen (`response.data.message` o `error.message`). La API ya los
 * traduce; esto cubre lo que no llega a la API (sin internet, NODO que no responde).
 */
function explainError(error: unknown) {
  const e = error as {
    message?: string;
    code?: string;
    response?: { data?: { message?: unknown } };
  } | null;
  if (!e || typeof e !== "object") return;
  const data = e.response?.data;
  if (data && typeof data === "object" && typeof data.message === "string") {
    data.message = friendlyErrorMessage(data.message);
    return;
  }
  if (e.response) return;
  if (e.code === "ECONNABORTED" || e.code === "ETIMEDOUT" || /timeout of \d+ ?ms exceeded/i.test(e.message ?? "")) {
    e.message = "NODO tardó demasiado en responder. Puede ser tu conexión o que un proveedor esté lento: probá de nuevo en un momento.";
  } else if (e.code === "ERR_NETWORK" || /Network Error/i.test(e.message ?? "")) {
    e.message = "No hay conexión con NODO. Revisá tu internet y probá de nuevo.";
  }
}

export async function downloadAuthedFile(pathWithQuery: string, filename: string) {
  const path = pathWithQuery.startsWith("/") ? pathWithQuery : `/${pathWithQuery}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: sessionHeaders(),
    credentials: "include",
  });
  const ct = res.headers.get("content-type") || "";
  if (!res.ok || ct.includes("application/json")) {
    let message = `No se pudo descargar (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Abre un PDF protegido en otra pestaña (la pestaña se abre antes para que el navegador no la bloquee). */
export async function openAuthedFile(path: string) {
  const tab = typeof window !== "undefined" ? window.open("", "_blank") : null;
  try {
      const res = await fetch(`${BASE_URL}${path.startsWith("/") ? path : `/${path}`}`, {
      headers: sessionHeaders(),
    credentials: "include",
    });
    const ct = res.headers.get("content-type") || "";
    if (!res.ok || ct.includes("application/json")) {
      let message = `No se pudo abrir (${res.status})`;
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        /* ignore */
      }
      throw new Error(message);
    }
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

export async function uploadAuthedFile(path: string, file: File, extra?: Record<string, string>) {
  const form = new FormData();
  form.append("file", file);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) form.append(k, v);
  }
  const res = await fetch(`${BASE_URL}${path.startsWith("/") ? path : `/${path}`}`, {
    method: "POST",
    headers: sessionHeaders(),
    credentials: "include",
    body: form,
  });
  const body = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; data?: unknown };
  if (!res.ok || body.success === false) {
    throw new Error(body.message || `No se pudo subir (${res.status})`);
  }
  return body.data ?? body;
}

export async function uploadAuthedFiles(
  path: string,
  files: { field: string; file: File }[],
  extra?: Record<string, string>
) {
  const form = new FormData();
  for (const { field, file } of files) form.append(field, file, file.name);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) form.append(k, v);
  }
  const res = await fetch(`${BASE_URL}${path.startsWith("/") ? path : `/${path}`}`, {
    method: "POST",
    headers: sessionHeaders(),
    credentials: "include",
    body: form,
  });
  const body = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; data?: unknown };
  if (!res.ok || body.success === false) {
    throw new Error(body.message || `No se pudo subir (${res.status})`);
  }
  return body.data ?? body;
}

export const assetsApi = {
  upload: (file: File) =>
    uploadAuthedFile("/assets/upload", file) as Promise<{ url: string }>,
  uploadFile: (file: File) =>
    uploadAuthedFile("/assets/upload-file", file) as Promise<{
      url: string;
      filename: string;
      mimeType: string;
      byteSize: number;
      kind: "IMAGE" | "FILE";
    }>,
};

// --- Types ---
/**
 * Clave de proveedor. Los 14 con integración están en ALL_PROVIDERS; los
 * proveedores por lista (creados desde el panel) usan claves `LIST_<SLUG>`.
 */
export type Provider = string;

export const LIST_PROVIDER_PREFIX = "LIST_";

export function isListProvider(provider: string | null | undefined): boolean {
  return typeof provider === "string" && provider.startsWith(LIST_PROVIDER_PREFIX);
}

export function isProviderKey(value: string | null | undefined): boolean {
  if (!value) return false;
  return ALL_PROVIDERS.includes(value) || /^LIST_[A-Z0-9]+(?:_[A-Z0-9]+)*$/.test(value);
}

export const ALL_PROVIDERS: Provider[] = [
  "NEW_BYTES", "ELIT", "GRUPO_NUCLEO", "AIR", "NEW_TREE",
  "INVID", "GC", "POLYTECH", "ASHIR", "HDC",
  "SOLUTION_BOX", "DISTECNA", "CEVEN", "DIAPSTORE",
  "MASNET", "MICROGLOBAL", "PC_ARTS",
];

/** Nombre comercial normalizado de cada proveedor. Es lo único que se muestra en pantalla. */
export const PROVIDER_LABELS: Record<string, string> = {
  NEW_BYTES: "New Bytes",
  ELIT: "Elit",
  GRUPO_NUCLEO: "Grupo Núcleo",
  AIR: "Air",
  NEW_TREE: "New Tree",
  INVID: "Invid",
  GC: "GC",
  POLYTECH: "Polytech",
  ASHIR: "Ashir",
  HDC: "HDC",
  SOLUTION_BOX: "Solution Box",
  DISTECNA: "Distecna",
  CEVEN: "Ceven",
  DIAPSTORE: "Diapstore",
  MASNET: "Masnet",
  MICROGLOBAL: "Microglobal",
  PC_ARTS: "PC Arts",
};

/** Proveedores con integración real implementada (sincronizan catálogo propio). */
export const IMPLEMENTED_PROVIDERS: Provider[] = [
  "ELIT", "NEW_BYTES", "GRUPO_NUCLEO", "AIR", "INVID", "CEVEN", "DIAPSTORE", "NEW_TREE", "SOLUTION_BOX", "DISTECNA", "POLYTECH",
  "MASNET", "MICROGLOBAL", "PC_ARTS",
];

/** Contenido enriquecido de plataforma (AcuStock): fotos, descripción y especificaciones. */
export interface PlatformProductContent {
  source: string;
  images: { url: string; alt: string | null }[];
  shortDescription: string | null;
  descriptionHtml: string | null;
  specs: { group: string | null; name: string; value: string }[];
  warrantyMonths: number | null;
}

/** Otra ficha del mismo producto: con su precio si el comercio ve ese distribuidor; si no, `locked`. */
export interface SameProductEntry {
  provider: string;
  externalId: string;
  locked: boolean;
  product: ProductDTO | null;
}

export interface ProductDTO {
  id?: string;
  provider: string;
  name: string;
  price: string | number | null;
  finalPrice?: string | number | null;
  currency?: string | null;
  /** El proveedor lo cotizó en pesos; `price`/`finalPrice` ya están en USD (ver lib/fx.ts). */
  sourceCurrency?: "ARS" | null;
  /** Pesos por dólar con que se pasó a USD. */
  fxRate?: number | null;
  /** En pesos y sin cotización disponible: se muestra sin precio. */
  fxPending?: boolean;
  ivaPercent?: string | number | null;
  taxes?: {
    kind: "iva" | "internos" | "iibb" | "other";
    label: string;
    percent: number | null;
    unitAmount: number;
  }[];
  /** Payload crudo del proveedor. No persistir en el carrito. */
  raw?: unknown;
  imageUrl: string | null;
  /** True cuando la foto actual vino de Serper / Primera foto (no del proveedor). */
  imageAiSelected?: boolean;
  /** Solo en la ficha individual. */
  platformContent?: PlatformProductContent | null;
  /** El usuario llegó al tope diario de fichas completas: se ve la del distribuidor. */
  platformContentLimited?: boolean;
  /** El mismo producto en otros distribuidores (agrupado en la ficha enriquecida). Solo en la ficha individual. */
  sameProduct?: SameProductEntry[];
  productUrl?: string | null;
  externalId: string;
  sku?: string | null;
  partNumber?: string | null;
  ean?: string | null;
  brand?: string | null;
  category?: string | null;
  subcategory?: string | null;
  description?: string | null;
  longDescription?: string | null;
  stock?: number | null;
  stockStatus?: string | null;
  locationAir?: string | null;
  warranty?: string | null;
  weight?: string | number | null;
  weightUnit?: string | null;
  height?: string | number | null;
  width?: string | number | null;
  length?: string | number | null;
  dimensionsUnit?: string | null;
  volume?: string | number | null;
  tags?: string | null;
  syncedAt?: string;
  /** Presente en destacados cuando el precio del distribuidor bajó vs la sync anterior. */
  previousPrice?: number | null;
  previousFinalPrice?: number | null;
  priceDropPercent?: number | null;
  /** Día de la baja (YYYY-MM-DD, Argentina). */
  priceDroppedOn?: string | null;
  /** Marca/categoría unificada (superadmin). Si falta, usar brand/category crudos. */
  displayBrand?: string | null;
  displayCategory?: string | null;
  displaySubcategory?: string | null;
  /** Categoría del árbol de NODO (la que ve el comercio). La del distribuidor sigue en category. */
  treeCode?: string | null;
  /**
   * Modo vendedor: precio de venta (costo + margen). Lo manda el backend en
   * Pro/Custom. Ver docs/PLAN_MODO_VENDEDOR.md.
   */
  sale?: ProductSale | null;
  /**
   * `"seller"`: quien mira no ve costos. `price`/`finalPrice` ya vienen con la
   * venta y no hay impuestos de costo ni datos crudos.
   */
  viewerMode?: "seller" | null;
}

export interface CredentialResponse {
  providerName: Provider;
  /** `null` si la sesión no tiene "Configurar proveedores": solo se sabe que existe. */
  credentialsJson: string | null;
}

export interface RegisterResponse {
  id: string;
  username: string;
  email: string;
  needsVerification: boolean;
}

export type ApiFailure = {
  message?: string;
  code?: string;
  details?: Record<string, unknown>;
  status?: number;
};

export function apiFailure(err: unknown): ApiFailure {
  const e = err as {
    response?: { status?: number; data?: { message?: string | string[]; code?: string; details?: Record<string, unknown> } };
    message?: string;
  };
  const data = e.response?.data;
  const message = Array.isArray(data?.message) ? data.message.join(". ") : data?.message ?? e.message;
  return { message, code: data?.code, details: data?.details, status: e.response?.status };
}

// --- Auth ---
export const authApi = {
  login: (username: string, password: string) =>
    api.post<{ token: string; mustSetupAccount?: boolean }>("/auth/login", { username, password }),
  register: (username: string, email: string, password: string) =>
    api.post<RegisterResponse>("/auth/register", { username, email, password }),
  verifyEmail: (email: string, code: string) =>
    api.post<{ token: string }>("/auth/verify-email", { email, code }),
  resendVerification: (email: string) =>
    api.post<{ sent: boolean }>("/auth/resend-verification", { email }),
  google: (idToken: string) => api.post<{ token: string }>("/auth/google", { idToken }),
  /** Cambiar la propia contraseña (Configuración). Sin `currentPassword` solo si entra con Google. */
  changePassword: (currentPassword: string | undefined, newPassword: string) =>
    api.post<{ token: string }>("/auth/change-password", { currentPassword, newPassword }),
  /** Manda un código para elegir contraseña nueva. Responde igual exista o no la cuenta. */
  forgotPassword: (email: string) => api.post<{ sent: boolean }>("/auth/forgot-password", { email }),
  /** Código + contraseña nueva: cambia la clave y devuelve sesión. */
  resetPassword: (email: string, code: string, password: string) =>
    api.post<{ token: string }>("/auth/reset-password", { email, code, password }),
  refresh: () => api.post<{ token: string }>("/auth/refresh", {}),
};

/** Completar la cuenta después de una contraseña regenerada (ver /completar-cuenta). */
export const accountSetupApi = {
  status: () => api.get<{ username: string; email: string; mustSetupAccount: boolean }>("/auth/account-setup"),
  sendEmailCode: (email: string) => api.post<{ sent: boolean }>("/auth/account-setup/email", { email }),
  verifyEmail: (email: string, code: string) =>
    api.post<{ verified: boolean; email: string }>("/auth/account-setup/email/verify", { email, code }),
  setPassword: (password: string) => api.post<{ token: string }>("/auth/account-setup/password", { password }),
  google: (idToken: string) => api.post<{ token: string }>("/auth/account-setup/google", { idToken }),
};

export type { TenantPlan } from "./plans";

export type OnboardingStepId =
  | "org"
  | "welcome"
  | "search"
  | "filters"
  | "price-drops"
  | "local-prices"
  | "compare"
  | "add-to-cart"
  | "cart"
  | "orders"
  | "order-online"
  | "invoice"
  | "orders-stats"
  | "providers"
  | "provider-lists"
  | "provider-account"
  | "provider-sync"
  | "provider-config"
  | "provider-catalog"
  | "providers-stats"
  | "sale-margins"
  | "seller-view"
  | "quotes"
  | "team"
  | "plan-payment"
  | "done";

export type OnboardingStepKind = "setup" | "tour" | "finish";

export interface OnboardingStep {
  id: OnboardingStepId;
  kind: OnboardingStepKind;
  title: string;
  body: string;
  href: string | null;
  spotlight: string | null;
  ctaLabel: string;
  /** La app da el paso por hecho sola cuando detecta esto. */
  completeWhen?: "cart-has-items";
  roles?: TenantRole[];
  requiresTenant: boolean;
  skipIfExisting: boolean;
}

export interface OnboardingStatus {
  needsOnboarding: boolean;
  completed: boolean;
  completedAt: string | null;
  hasTenant: boolean;
  mode: "fresh" | "existing" | "preview";
  preview: boolean;
  tenant: {
    id: string;
    name: string;
    type: TenantType;
    role: TenantRole;
    plan: TenantPlan;
    planLabel: string;
    planDescription: string;
  } | null;
  roleLabel: string | null;
  steps: OnboardingStep[];
  /** Paso en el que quedó (guardado en el servidor). */
  currentStep: OnboardingStepId | null;
  demo: {
    seeded: boolean;
    distributors: { name: string; providerKey: string }[];
    productCount: number;
    searchHints: string[];
  } | null;
  canBootstrap: boolean;
  canStartTour: boolean;
}

export const onboardingApi = {
  status: () => api.get<OnboardingStatus>("/onboarding/status"),
  bootstrap: (data: {
    name: string;
    contactEmail?: string | null;
    contactPhone?: string | null;
    trialPlan?: "BASE" | "PRO";
  }) =>
    api.post<{
      token: string;
      org: { id: string; name: string; type: TenantType; plan: TenantPlan; planLabel: string };
      onboarding: OnboardingStatus;
    }>("/onboarding/bootstrap", data),
  startTour: () => api.post<OnboardingStatus>("/onboarding/start-tour", {}),
  preview: () => api.post<{ token: string; onboarding: OnboardingStatus }>("/onboarding/preview", {}),
  exitPreview: () => api.post<{ token: string; onboarding: OnboardingStatus }>("/onboarding/preview/exit", {}),
  complete: () => api.post<{ token?: string; onboarding?: OnboardingStatus } & OnboardingStatus>("/onboarding/complete", {}),
  reopen: () => api.post<OnboardingStatus>("/onboarding/reopen", {}),
  setStep: (step: OnboardingStepId) => api.post<{ currentStep: OnboardingStepId }>("/onboarding/step", { step }),
  reseedDemo: () => api.post<OnboardingStatus>("/onboarding/reseed-demo", {}),
};

// --- Search ---
export interface SearchAllOptions {
  providers?: Provider[];
  includeOutOfStock?: boolean;
  brand?: string;
  onProviderResult?: (provider: Provider, products: ProductDTO[]) => void;
  onProviderError?: (provider: Provider, error: unknown) => void;
}

function searchParams(name: string, opts: { includeOutOfStock?: boolean; brand?: string } = {}) {
  const params: Record<string, string | boolean> = {};
  if (name) params.name = name;
  if (opts.brand) params.brand = opts.brand;
  if (opts.includeOutOfStock) params.includeOutOfStock = true;
  return params;
}

export const searchApi = {
  all: async (name: string, opts: SearchAllOptions = {}) => {
    // Buscar en un proveedor que no está vinculado no devolvería nada igual; sin la
    // lista, serían catorce pedidos al pedo en cada búsqueda.
    const providers = opts.providers ?? (await loadSearchableProviders());
    const results = await Promise.allSettled(
      providers.map(async (p) => {
        try {
          const r = await api.get<ProductDTO[]>(`/search/provider/${p}`, {
            params: searchParams(name, { includeOutOfStock: opts.includeOutOfStock, brand: opts.brand }),
          });
          const data = Array.isArray(r.data) ? r.data : [];
          opts.onProviderResult?.(p, data);
          return { provider: p, data };
        } catch (err) {
          opts.onProviderError?.(p, err);
          throw err;
        }
      })
    );
    const merged: ProductDTO[] = [];
    for (const r of results) {
      if (r.status === "fulfilled") merged.push(...r.value.data);
    }
    return { data: merged };
  },
  /** Catálogo paginado de un distribuidor (sin texto lista todo) con el total. */
  catalog: (
    provider: Provider,
    opts: { q?: string; skip?: number; take?: number; includeOutOfStock?: boolean; brand?: string; category?: string; sort?: "name" | "price" | "price-desc" | "stock" } = {}
  ) =>
    api.get<{ total: number; items: ProductDTO[] }>(`/providers/${provider}/catalog`, {
      params: {
        ...(opts.q?.trim() ? { q: opts.q.trim() } : {}),
        ...(opts.brand ? { brand: opts.brand } : {}),
        ...(opts.category ? { category: opts.category } : {}),
        ...(opts.sort && opts.sort !== "name" ? { sort: opts.sort } : {}),
        ...(opts.skip ? { skip: opts.skip } : {}),
        ...(opts.take ? { take: opts.take } : {}),
        ...(opts.includeOutOfStock ? { includeOutOfStock: true } : {}),
      },
    }),
  byProvider: (provider: Provider, name: string, opts: { includeOutOfStock?: boolean } = {}) =>
    api.get<ProductDTO[]>(`/search/provider/${provider}`, {
      params: searchParams(name, opts),
    }),
  filtered: async (name: string, filters: Record<string, boolean>, opts: SearchAllOptions = {}) => {
    const providers = (await loadSearchableProviders()).filter((p) => filters[p]);
    return searchApi.all(name, { ...opts, providers });
  },
};

// --- Mi organización ---
export type IvaAdjustment = "REMOVE" | "HALF" | "FLAT_10_5";

/** Un proveedor tal como lo ve un comercio, y por qué lo ve. */
export interface VisibleProvider {
  provider: Provider;
  name: string;
  /** Hay vínculo: se le puede cargar la cuenta y traer catálogo. */
  linked: boolean;
  /** Aparece solo porque el distribuidor pagó publicidad. */
  advertised: boolean;
  /** El comercio se conectó solo cargando su lista: sin vendedor ni chat hasta que el proveedor lo reconozca. */
  selfConnected?: boolean;
  /** El administrador lo ocultó en toda la plataforma: no hay catálogo que buscar. */
  platformHidden?: boolean;
  /** Participa del buscador (NODO Base: hasta 5 a la vez). Conectado igual aunque esté en `false`. */
  inSearch?: boolean;
  /** Tiene precios del comercio (cuenta sincronizada o lista aplicada). Sin esto no se muestra ni busca. */
  configured?: boolean;
  /** Auto-sync pausado por errores seguidos: sale de la búsqueda hasta reactivarlo. */
  syncPaused?: boolean;
  /** Lo que eligió el comercio en "Incluir en búsqueda". `null` = nunca lo tocó. */
  includeInSearch?: boolean | null;
  /**
   * Tienda de otro comercio (Vender en NODO): se le pide a confirmar, no ocupa lugar
   * del plan y no aparece en Proveedores. `name` es el nombre del comercio.
   */
  storefront?: boolean;
  /** Tienda de otro comercio: cómo contactarla. */
  storefrontContact?: { phone: string | null; note: string | null } | null;
  accountManager: { name: string; email: string } | null;
  discountPercent: number | null;
  /** Vínculo comercial, para abrir el chat. Ausente si solo hay publicidad. */
  linkId?: string | null;
  /** Pedido offline / esquema que configuró este comercio para el distribuidor. */
  purchase?: {
    /** API o LIST: con LIST los precios salen de una planilla y el carrito arma un mensaje. */
    priceChannel?: "API" | "LIST";
    manualIibbPercent?: number | null;
    manualPerceptionsPercent?: number | null;
    /** Última percepción (%) que cotizó el portal, recordada por el servidor. */
    learnedIibbPercent?: number | null;
    learnedIibbAt?: string | null;
    /** Formas de pago con descuento o recargo. Solo informativas. */
    paymentOptions?: PaymentOption[];
    acceptsOffline: boolean;
    acceptsScheme: boolean;
    offlineIvaAdjustment: IvaAdjustment | null;
    schemeIvaAdjustment: IvaAdjustment | null;
    schemeDiscountPercent: number | null;
  };
}

/** Fila del directorio de proveedores para conectarse por lista. */
export interface SupplierSearchRow {
  id: string;
  name: string;
  type: TenantType;
  providerKey: Provider | null;
  hasApi: boolean;
  managedByPlatform: boolean;
  linkStatus: TenantLinkStatus | null;
}

export const suppliersApi = {
  search: (q: string, type?: "DISTRIBUTOR" | "BRAND") =>
    api.get<SupplierSearchRow[]>("/my/suppliers/search", { params: { q: q || undefined, type } }),
  connectByList: (tenantId: string) =>
    api.post<{ linkId: string; status: TenantLinkStatus; provider: Provider; tenantName: string; tenantType: TenantType }>(
      `/my/suppliers/${tenantId}/connect-by-list`
    ),
  /** "Cargar mi lista" desde el directorio, por la clave del proveedor. */
  connectListByProvider: (provider: string) =>
    api.post<{ linkId: string; status: TenantLinkStatus; provider: Provider; tenantName: string; tenantType: TenantType }>(
      `/my/providers/${encodeURIComponent(provider)}/connect-list`
    ),
};

/** Local de venta que NODO lee (HardGamers, Compra Gamer...) y se puede sumar como proveedor. */
export interface RetailStoreOption {
  id: string;
  name: string;
  logoUrl: string | null;
  products: number;
  connected: boolean;
  provider: Provider | null;
  discountPercent: number | null;
}

export type ListDiscountKind = "CATEGORY" | "BRAND";

export interface ListDiscounts {
  provider: Provider;
  general: number | null;
  rules: { kind: ListDiscountKind; label: string; percent: number }[];
  categories: { label: string; products: number }[];
  brands: { label: string; products: number }[];
}

export const retailSuppliersApi = {
  list: (q?: string) => api.get<RetailStoreOption[]>("/my/retail-suppliers", { params: { q: q || undefined } }),
  connect: (storeId: string) => api.post<{ provider: Provider; name: string; preparing: boolean }>(`/my/retail-suppliers/${storeId}`),
  disconnect: (storeId: string) => api.delete<{ ok: true }>(`/my/retail-suppliers/${storeId}`),
  /** Carrito del local con estos productos (solo Compra Gamer). `url: null` = ese local no lo permite. */
  cartLink: (provider: string, items: { externalId: string; qty: number }[]) =>
    api.post<{ url: string | null; missing: string[] }>(`/my/retail-suppliers/cart-link/${encodeURIComponent(provider)}`, { items }),
  discounts: (provider: string) => api.get<ListDiscounts>(`/my/list-discounts/${encodeURIComponent(provider)}`),
  setDiscounts: (provider: string, body: { general: number | null; rules: ListDiscounts["rules"] }) =>
    api.put<ListDiscounts>(`/my/list-discounts/${encodeURIComponent(provider)}`, body),
};

export interface ProviderMergeCandidate {
  id: string;
  name: string;
  type: TenantType;
  providerKey: Provider;
  managedByPlatform: boolean;
  clients: number;
  similar: { id: string; name: string; providerKey: Provider; type: TenantType }[];
}

export const providerMergeApi = {
  candidates: () => api.get<ProviderMergeCandidate[]>("/admin/providers/merge-candidates"),
  merge: (from: Provider, into: Provider) =>
    api.post<{ from: Provider; into: Provider; moved: Record<string, number>; dropped: Record<string, number>; deletedTenantId: string | null }>(
      "/admin/providers/merge",
      { from, into }
    ),
};

export interface RedeemedCode {
  linkId: string;
  tenantName: string;
  tenantType: TenantType;
  provider: Provider | null;
}

export const myApi = {
  providers: () => api.get<VisibleProvider[]>("/my/providers"),
  /** Incluir en búsqueda ON/OFF. Con NODO Base, prender un 6º responde 409 PLAN_SEARCH_LIMIT. */
  /** Desconectarse: borra la cuenta, deja de mostrar sus precios y revoca el vínculo. */
  disconnectProvider: (provider: Provider) => api.delete<{ provider: Provider; disconnected: true }>(`/my/providers/${provider}`),
  setIncludeInSearch: (provider: Provider, enabled: boolean) =>
    api.put<SearchUsage & { provider: Provider; inSearch: boolean }>(`/my/providers/${provider}/search`, { enabled }),
  /** Avisa qué formas de pago informó el portal. No pisan las cargadas a mano. */
  recordObservedPaymentOptions: (provider: Provider, options: PaymentOption[]) =>
    api.post(`/my/providers/${provider}/observed-payment-options`, { options }),
  /** Avisa qué percepción cotizó el portal, para recordarla entre consultas. */
  recordObservedIibb: (provider: Provider, percent: number) =>
    api.post(`/my/providers/${provider}/observed-iibb`, { percent }),
  redeemCode: (code: string) => api.post<RedeemedCode>("/my/redeem-code", { code }),
  /** Vendedores a los que un distribuidor por lista recibe pedidos por WhatsApp (vacío si no tiene). */
  providerSellers: (provider: Provider) =>
    api.get<{ sellers: { name: string; phone: string }[]; siteUrl?: string }>(`/my/provider-sellers/${encodeURIComponent(provider)}`),
  org: () => api.get<OwnOrg>("/my/org"),
  updateOrg: (data: Partial<{ contactEmail: string | null; contactPhone: string | null }>) =>
    api.put<OwnOrg>("/my/org", data),
  team: () => api.get<OwnTeam>("/my/team"),
  /** Permisos efectivos de la sesión en su organización. */
  permissions: () => api.get<{ role: TenantRole; permissions: PermissionKey[] }>("/my/permissions"),
  teamPermissions: () => api.get<PermissionMatrix>("/my/team/permissions"),
  setRolePermissions: (role: TenantRole, changes: PermissionChanges) =>
    api.put<PermissionMatrix>(`/my/team/roles/${role}/permissions`, { changes }),
  setMemberPermissions: (membershipId: string, changes: PermissionChanges) =>
    api.put<PermissionMatrix>(`/my/team/members/${membershipId}/permissions`, { changes }),
  addMember: (data: { username: string; email: string; password?: string; role: TenantRole; title?: string }) =>
    api.post<TenantMember & { generatedPassword?: string }>("/my/team", data),
  updateMember: (membershipId: string, data: Partial<{ role: TenantRole; title: string | null; active: boolean }>) =>
    api.put<TenantMember>(`/my/team/${membershipId}`, data),
  removeMember: (membershipId: string) => api.delete(`/my/team/${membershipId}`),
  resetMemberPassword: (membershipId: string, requireSetup = true) =>
    api.post<{ membershipId: string; generatedPassword: string }>(`/my/team/${membershipId}/password`, { requireSetup }),
  setManagedBrands: (membershipId: string, brandNames: string[]) =>
    api.put(`/my/team/${membershipId}/managed-brands`, { brandNames }),
  accessCodes: () => api.get<{ canManage: boolean; codes: TenantAccessCode[] }>("/my/access-codes"),
  createAccessCode: (data: { label?: string; maxUses?: number; expiresInDays?: number }) =>
    api.post<TenantAccessCode>("/my/access-codes", data),
  revokeAccessCode: (codeId: string) => api.delete(`/my/access-codes/${codeId}`),
  clients: () => api.get<OwnPortfolio>("/my/clients"),
  client: (linkId: string) => api.get<OwnClientDetail>(`/my/clients/${linkId}`),
  updateClient: (
    linkId: string,
    data: Partial<{ accountManagerId: string | null; status: TenantLinkStatus; discountPercent: number | null; notes: string | null }>
  ) => api.put<OwnClient>(`/my/clients/${linkId}`, data),
  clientOrders: (linkId?: string, scope?: "brands" | "all") => {
    const q = new URLSearchParams();
    if (linkId) q.set("linkId", linkId);
    if (scope) q.set("scope", scope);
    const qs = q.toString();
    return api.get<OwnClientOrder[]>(qs ? `/my/clients/orders?${qs}` : "/my/clients/orders");
  },
};

export type ChatKind = "TEXT" | "IMAGE" | "FILE" | "ORDER" | "PRODUCT" | "SYSTEM";

export interface ChatThreadSummary {
  threadId: string | null;
  linkId: string;
  status: TenantLinkStatus;
  peer: {
    userId: string;
    username: string;
    name: string;
    role: TenantRole | null;
    roleLabel: string;
    orgName: string;
    type: TenantType;
    contactEmail: string | null;
    contactPhone: string | null;
    isAccountManager: boolean;
  };
  accountManager: { id: string; username: string; email: string } | null;
  lastMessage: { kind: ChatKind; text: string; author: string | null } | null;
  lastMessageAt: string | null;
  unreadCount: number;
  peerOnline?: boolean;
  peerHref?: string | null;
}

export interface ChatReaction {
  emoji: string;
  users: { id: string; username: string }[];
}

export interface ChatMessage {
  id: string;
  threadId: string;
  kind: ChatKind;
  body: string;
  payload: Record<string, unknown> | null;
  author: { id: string; username: string } | null;
  replyTo: { id: string; body: string; kind: ChatKind; author: string | null } | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  reactions?: ChatReaction[];
  peerName?: string;
  pending?: boolean;
  failed?: boolean;
}

export interface ChatThreadDetail {
  threadId: string;
  linkId: string;
  status: TenantLinkStatus;
  canWrite: boolean;
  peer: ChatThreadSummary["peer"];
  accountManager: ChatThreadSummary["accountManager"];
  lastReadAt: string | null;
  peerLastReadAt?: string | null;
  peerReads?: { userId: string; username: string; lastReadAt: string }[];
  peerOnline?: boolean;
  peerHref?: string | null;
  pins: ChatMessage[];
}

export const CHAT_REACTION_EMOJIS = ["👍", "✅", "👀", "❓", "🔥", "❤️"] as const;

export const chatApi = {
  threads: () => api.get<{ canWrite: boolean; unreadTotal: number; threads: ChatThreadSummary[] }>("/my/chat/threads"),
  unread: () => api.get<{ unreadTotal: number }>("/my/chat/unread"),
  search: (q: string) => api.get<{ messages: ChatMessage[] }>(`/my/chat/search?q=${encodeURIComponent(q)}`),
  open: (linkId: string, peerUserId?: string) =>
    api.post<ChatThreadDetail>("/my/chat/open", { linkId, peerUserId }),
  peers: (linkId: string) =>
    api.get<{
      linkId: string;
      peers: {
        userId: string;
        username: string;
        role: TenantRole;
        roleLabel: string;
        isAccountManager: boolean;
        isDefault: boolean;
        hasThread: boolean;
      }[];
    }>(`/my/chat/peers?linkId=${encodeURIComponent(linkId)}`),
  thread: (threadId: string) => api.get<ChatThreadDetail>(`/my/chat/threads/${threadId}`),
  messages: (threadId: string, before?: string) =>
    api.get<{ hasMore: boolean; messages: ChatMessage[] }>(
      `/my/chat/threads/${threadId}/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`
    ),
  send: (threadId: string, data: { body?: string; kind?: ChatKind; payload?: Record<string, unknown>; replyToId?: string }) =>
    api.post<ChatMessage>(`/my/chat/threads/${threadId}/messages`, data),
  read: (threadId: string) => api.post(`/my/chat/threads/${threadId}/read`),
  typing: (threadId: string) => api.post(`/my/chat/threads/${threadId}/typing`),
  pin: (threadId: string, messageId: string) => api.post<ChatThreadDetail>(`/my/chat/threads/${threadId}/pins`, { messageId }),
  unpin: (threadId: string, messageId: string) => api.delete<ChatThreadDetail>(`/my/chat/threads/${threadId}/pins/${messageId}`),
  edit: (messageId: string, body: string) => api.patch<ChatMessage>(`/my/chat/messages/${messageId}`, { body }),
  remove: (messageId: string) => api.delete<ChatMessage>(`/my/chat/messages/${messageId}`),
  react: (messageId: string, emoji: string) => api.post<ChatMessage>(`/my/chat/messages/${messageId}/reactions`, { emoji }),
  shareOrder: (orderId: string, threadId?: string) => api.post<ChatMessage>("/my/chat/share-order", { orderId, threadId }),
  upload: (file: File) =>
    uploadAuthedFile("/my/chat/upload", file) as Promise<{
      url: string;
      filename: string;
      mimeType: string;
      byteSize: number;
      kind: "IMAGE" | "FILE";
    }>,
};

export interface OrgCartSnapshot {
  tenantId: string;
  items: unknown[];
  schemes: unknown[];
  updatedByUserId: string | null;
  updatedAt: string | null;
  /** Nombre de cada integrante del comercio (para el autor de cada línea). */
  people?: Record<string, string>;
}

/** Modo vendedor: márgenes de venta (docs/PLAN_MODO_VENDEDOR.md §4). */
type PricePair = { price: number | null; finalPrice: number | null };

/**
 * La API manda costo y venta con neto y final; la pantalla compara en final
 * (con impuestos), igual que el resto de los precios de NODO.
 */
function flattenMarginProduct(row: SaleMarginProduct): SaleMarginProduct {
  const pick = (v: unknown): number | null => {
    if (typeof v === "number" || v === null) return v;
    if (v && typeof v === "object") {
      const pair = v as PricePair;
      return pair.finalPrice ?? pair.price ?? null;
    }
    return null;
  };
  return { ...row, cost: pick(row.cost), sale: pick(row.sale) };
}

export const saleMarginsApi = {
  settings: () => api.get<{ storePercent: number | null }>("/my/sale-margins/settings"),
  saveSettings: (storePercent: number | null) =>
    api.put<{ storePercent: number | null }>("/my/sale-margins/settings", { storePercent }),
  provider: (provider: string) =>
    api.get<ProviderSaleMargins>(`/providers/${encodeURIComponent(provider)}/sale-margins`),
  saveProvider: (provider: string, data: { base?: SaleMarginBase; providerPercent?: number | null }) =>
    api.put<ProviderSaleMargins>(`/providers/${encodeURIComponent(provider)}/sale-margins`, data),
  setCategories: (provider: string, keys: string[], percent: number | null) =>
    api.put<ProviderSaleMargins>(`/providers/${encodeURIComponent(provider)}/sale-margins/categories`, { keys, percent }),
  /** Tiendas de comercios: margen por estado (nuevo, caja abierta, reacondicionado, usado). */
  setConditions: (provider: string, conditions: string[], percent: number | null) =>
    api.put<ProviderSaleMargins>(`/providers/${encodeURIComponent(provider)}/sale-margins/conditions`, { conditions, percent }),
  products: (provider: string, params: { category?: string; q?: string; cursor?: string | null; limit?: number }) =>
    api
      .get<SaleMarginProductsPage>(`/providers/${encodeURIComponent(provider)}/sale-margins/products`, {
        params: {
          ...(params.category ? { category: params.category } : {}),
          ...(params.q ? { q: params.q } : {}),
          ...(params.cursor ? { cursor: params.cursor } : {}),
          limit: params.limit ?? 50,
        },
      })
      .then((res) => ({ ...res, data: { ...res.data, items: res.data.items.map(flattenMarginProduct) } })),
  setProducts: (provider: string, externalIds: string[], percent: number | null) =>
    api.put<{ items?: SaleMarginProduct[] }>(`/providers/${encodeURIComponent(provider)}/sale-margins/products`, {
      externalIds,
      percent,
    }),
  history: (params: { provider?: string; limit?: number } = {}) =>
    api.get<{ items: SaleMarginHistoryEntry[] }>("/my/sale-margins/history", { params }),
};

/** Avisos de novedades que cada persona ve una sola vez. */
export const announcementsApi = {
  /** Claves ya vistas. */
  seen: () => api.get<{ seen: string[] }>("/me/announcements"),
  markSeen: (key: string) => api.post<{ seen: string[] }>(`/me/announcements/${encodeURIComponent(key)}/seen`, {}),
};

/** Pedido de las últimas horas, para avisar en el carrito antes de pedir dos veces. */
export interface RecentProviderOrder {
  id: string;
  provider: string;
  status: "PENDING" | "CREATED";
  createdAt: string;
  orderNumber: string | null;
  byUsername: string | null;
  items: { code: string; qty: number }[];
}

export const orgCartApi = {
  get: () => api.get<OrgCartSnapshot>("/cart/org"),
  recentOrders: (hours = 6) => api.get<RecentProviderOrder[]>("/cart/org/recent-orders", { params: { hours } }),
  /** `baseUpdatedAt`: versión sobre la que se hizo el cambio; si ya hay otra, 409 CART_CONFLICT con la actual. */
  save: (data: { items: unknown[]; schemes: unknown[]; baseUpdatedAt?: string | null; clientId?: string }) =>
    api.put<OrgCartSnapshot>("/cart/org", data),
  client: (linkId: string) => api.get<OrgCartSnapshot>(`/cart/clients/${linkId}`),
};

export interface AdSlot {
  id: string;
  key: string;
  name: string;
  description: string;
  placement: string;
  monthlyPriceUsd: number;
  maxConcurrent: number;
  enabled: boolean;
}

export interface AdCampaign {
  id: string;
  tenantId: string;
  advertiser?: string;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ENDED";
  title: string;
  subtitle: string;
  imageUrl: string | null;
  linkUrl: string | null;
  articleId?: string | null;
  startsAt: string;
  endsAt: string | null;
  slot: { id: string; key: string; name: string; placement: string; monthlyPriceUsd: number };
  stats?: { impressions: number; clicks: number };
}

export interface AdCreative {
  campaignId: string;
  slot: string;
  placement: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
  linkUrl: string | null;
  advertiser: string;
  provider: string | null;
}

export const adsApi = {
  mine: () =>
    api.get<{ allowed: boolean; monthlyDue: number; slots: AdSlot[]; campaigns: AdCampaign[] }>("/my/ads"),
  createCampaign: (data: {
    slotId: string;
    title: string;
    subtitle?: string;
    imageUrl?: string;
    linkUrl?: string;
    articleId?: string | null;
    status?: AdCampaign["status"];
  }) => api.post<AdCampaign>("/my/ads/campaigns", data),
  updateCampaign: (
    id: string,
    data: {
      slotId: string;
      title: string;
      subtitle?: string;
      imageUrl?: string;
      linkUrl?: string;
      articleId?: string | null;
      status?: AdCampaign["status"];
    }
  ) => api.put<AdCampaign>(`/my/ads/campaigns/${id}`, data),
  creatives: (placement?: string) =>
    api.get<AdCreative[]>(placement ? `/ads/creatives?placement=${encodeURIComponent(placement)}` : "/ads/creatives"),
  track: (campaignId: string, kind: "impression" | "click", path?: string) =>
    api.post(`/ads/campaigns/${campaignId}/track`, { kind, path }),
};

export const adminAdsApi = {
  list: () => api.get<{ slots: AdSlot[]; campaigns: AdCampaign[] }>("/admin/ads"),
  updateSlot: (slotId: string, data: Partial<Pick<AdSlot, "enabled" | "monthlyPriceUsd" | "maxConcurrent" | "name" | "description">>) =>
    api.put<AdSlot>(`/admin/ads/slots/${slotId}`, data),
};

export interface OwnOrg {
  id: string;
  name: string;
  type: TenantType;
  contactEmail: string | null;
  contactPhone: string | null;
  advertisingEnabled: boolean;
  providerKey: Provider | null;
  plan?: TenantPlan;
  demoSeededAt?: string | null;
  tenantRole: TenantRole;
  canManageTeam: boolean;
  canManagePortfolio: boolean;
}

export interface OwnTeam {
  canManage: boolean;
  members: TenantMember[];
}

export interface OwnClient {
  linkId: string;
  status: TenantLinkStatus;
  discountPercent: number | null;
  notes: string | null;
  accountManager: { id: string; username: string; email: string } | null;
  client: { id: string; name: string; type: TenantType; contactEmail?: string | null; contactPhone?: string | null };
  ordersCount?: number;
  lastOrderAt?: string | null;
  lastOrderTotal?: number | null;
  inactive?: boolean;
  inBrandScope?: boolean;
  canEditTerms?: boolean;
  canAssignSeller?: boolean;
}

export interface OwnPortfolio {
  canManage: boolean;
  canAssignSeller: boolean;
  canEditTerms: boolean;
  isProductManager?: boolean;
  managedBrands?: string[];
  sellers: { userId: string; username: string; email: string; tenantRole: TenantRole; title: string | null }[];
  clients: OwnClient[];
}

export interface OwnClientOrder {
  id: string;
  provider: Provider;
  providerName: string;
  status: string;
  approvalStatus: OrderApprovalStatus;
  total: number | null;
  createdBy: string | null;
  approvedBy: string | null;
  createdAt: string;
  clientName?: string | null;
  linkId?: string | null;
  linkStatus?: TenantLinkStatus | null;
  inBrandScope?: boolean;
}

export interface OwnClientDetail extends OwnClient {
  orders: OwnClientOrder[];
}

export type OrderApprovalStatus = "NOT_REQUIRED" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";

export type OrderChannel = "ONLINE" | "OFFLINE";

/** Pedido de la organización, con la aprobación interna del comercio. */
export interface TenantOrder {
  id: string;
  provider: Provider;
  providerName: string;
  status: string;
  approvalStatus: OrderApprovalStatus;
  channel?: OrderChannel;
  editable?: boolean;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  notes: string | null;
  total: number | null;
  quoteRate?: number | null;
  errorMessage: string | null;
  rejectionReason: string | null;
  items: {
    name?: string;
    qty?: number;
    code?: string;
    externalId?: string;
    sku?: string;
    /** Neto unitario (offline). */
    unitPrice?: number;
    /** Neto unitario (checkouts online). */
    price?: number;
    priceUsd?: number;
    unitPriceUsd?: number;
    lineTotal?: number;
    subtotal?: number;
    total?: number;
    internosAmount?: number;
    ivaPercent?: number;
    iva?: number;
    internosPercent?: number;
    finalLineUsd?: number | null;
    finalPrice?: number | null;
    pricingMode?: "list" | "scheme" | "offline" | null;
    listUnitPrice?: number | null;
    edited?: boolean;
    editedAt?: string | null;
    originalUnitPrice?: number | null;
    originalFinalLineUsd?: number | null;
    editNote?: string | null;
  }[];
  createdBy: string | null;
  approvedBy: string | null;
  approvalDecidedAt: string | null;
  createdAt: string;
  /** Pedido a la tienda de otro comercio: lo confirma o lo rechaza la tienda. */
  storefrontStatus?: StorefrontOrderStatus | null;
  storefrontNote?: string | null;
  storefrontRespondedAt?: string | null;
  /** Seguimiento en el portal del distribuidor (NODO lo mira cada 15 min). */
  tracking?: OrderTracking;
  /** Facturas, notas y remitos que NODO guardó del portal (con PDF). */
  documents?: OrderDocument[];
}

export interface OrderDocument {
  id: string;
  kind: "FACTURA" | "NOTA_CREDITO" | "NOTA_DEBITO" | "REMITO" | string;
  number: string | null;
  /** AAAA-MM-DD */
  date: string | null;
  total: number | null;
  currency: string | null;
  cae: string | null;
  generated: boolean;
}

/** Etapas del seguimiento: Enviado → Confirmado → Facturado → Despachado → Entregado (o Anulado). */
export type TrackingStage = "SENT" | "CONFIRMED" | "INVOICED" | "SHIPPED" | "DELIVERED" | "CANCELLED";

export interface OrderTracking {
  /** El distribuidor publica el estado de sus pedidos y NODO sabe leerlo. */
  supported: boolean;
  stage: TrackingStage | null;
  /** Estado tal como lo escribe el portal. */
  status: string | null;
  invoice: string | null;
  trackingNumber: string | null;
  carrier: string | null;
  history: { stage: TrackingStage; at: string }[];
  checkedAt: string | null;
  changedAt: string | null;
}

export interface OrderTrackingUpdate {
  id: string;
  provider: string;
  stage: TrackingStage;
  at: string;
  title: string;
  body: string;
}

export type PurchaseChannel = "ONLINE" | "OFFLINE";

export interface PurchaseRankRow {
  key: string;
  label: string;
  spendUsd: number;
  units: number;
  orders: number;
  share: number;
  lastBoughtAt: string | null;
  extraUsd?: number;
  extraArs?: number;
  groupId?: string | null;
  unified?: boolean;
  variants?: { key: string; label: string; orders: number }[];
  avgTicketUsd?: number;
  avgUnitsPerOrder?: number;
  uniqueSkus?: number;
  uniqueBrands?: number;
  uniqueCategories?: number;
  uniqueProviders?: number;
  repeatSkuShare?: number;
  firstBoughtAt?: string | null;
  previousSpendUsd?: number | null;
  spendDeltaPercent?: number | null;
  onlineSpendUsd?: number;
  offlineSpendUsd?: number;
  byMonth?: {
    month: string;
    label: string;
    spendUsd: number;
    orders: number;
    units: number;
    online?: number;
    offline?: number;
  }[];
  byWeekday?: { weekday: number; label: string; spendUsd: number; orders: number }[];
}

export type OpsAliasKind = "ADDRESS" | "PAYMENT" | "DELIVERY" | "WAREHOUSE";

export interface PurchaseProductRow {
  sku: string;
  name: string;
  brand: string;
  category: string;
  subcategory: string;
  provider: string;
  providerName: string;
  qty: number;
  spendUsd: number;
  orders: number;
  lastPaidUsd: number;
  currentUsd: number | null;
  deltaPercent: number | null;
  stock: number | null;
  imageUrl: string | null;
  lastBoughtAt: string;
}

export interface PurchaseInsights {
  tenantName: string;
  periodDays: number;
  generatedAt: string;
  truncated: boolean;
  kpis: {
    spendUsd: number;
    orderTotalUsd: number;
    orders: number;
    units: number;
    avgTicketUsd: number;
    uniqueSkus: number;
    uniqueBrands: number;
    uniqueCategories: number;
    providersUsed: number;
    repeatSkuShare: number;
    avgUnitsPerOrder: number;
    catalogSkus: number;
    catalogInStock: number;
    lastSyncAt: string | null;
    previousSpendUsd: number | null;
    spendDeltaPercent: number | null;
    shippingUsd?: number;
    shippingArs?: number;
    shippingOrders?: number;
    pickupOrders?: number;
    avgShippingUsd?: number;
    avgShippingArs?: number;
    taxesUsd?: number;
    perceptionsUsd?: number;
    uniqueAddresses?: number;
    uniquePayments?: number;
  };
  ops?: {
    kpis: {
      shippingUsd: number;
      shippingArs: number;
      shippingOrders: number;
      pickupOrders: number;
      unknownFulfillment: number;
      avgShippingUsd: number;
      avgShippingArs: number;
      taxesUsd: number;
      perceptionsUsd: number;
      subtotalUsd: number;
      uniqueAddresses: number;
      uniquePayments: number;
      dropShippingOrders: number;
      customerSaleOrders: number;
      withNotes: number;
      uniqueBuyers: number;
      shippingKnownOrders: number;
    };
    fulfillmentMix: { key: string; label: string; orders: number; spendUsd: number; share: number }[];
    byPayment: PurchaseRankRow[];
    byDelivery: PurchaseRankRow[];
    byAddress: PurchaseRankRow[];
    byWarehouse: PurchaseRankRow[];
    byBuyer: PurchaseRankRow[];
    byHour: { hour: number; label: string; orders: number; spendUsd: number }[];
    shippingByMonth: { month: string; label: string; shippingUsd: number; shippingArs: number; shippedOrders: number; pickupOrders: number }[];
    shippingByProvider: { provider: string; label: string; shippingUsd: number; shippingArs: number; orders: number; spendUsd: number }[];
    suggestions?: { kind: OpsAliasKind; keys: string[]; labels: string[]; reason: string }[];
  };
  concentration: {
    providers: { top1: number; top5: number; top10: number };
    brands: { top1: number; top5: number; top10: number };
  };
  channelMix: { channel: PurchaseChannel; spendUsd: number; orders: number; share: number }[];
  byMonth: {
    month: string;
    label: string;
    spendUsd: number;
    orders: number;
    units: number;
    online: number;
    offline: number;
  }[];
  byMonthDay?: { day: number; label: string; spendUsd: number; orders: number; units: number }[];
  byWeekday: { weekday: number; label: string; spendUsd: number; orders: number }[];
  byProvider: (PurchaseRankRow & { provider: string; catalogSkus: number; catalogInStock: number })[];
  byBrand: PurchaseRankRow[];
  byCategory: PurchaseRankRow[];
  bySubcategory: PurchaseRankRow[];
  brandProviders: { brand: string; provider: string; spendUsd: number; units: number }[];
  topProducts: PurchaseProductRow[];
  recentOrders: {
    id: string;
    provider: string;
    providerName: string;
    channel: PurchaseChannel;
    createdAt: string;
    spendUsd: number;
    units: number;
    skus: number;
  }[];
}

export interface PendingApprovals {
  /** Quien mira puede firmar los pedidos que armaron otros. */
  canApprove: boolean;
  /** Lo que arme esta persona va a quedar esperando una firma. */
  needsApproval: boolean;
  orders: TenantOrder[];
}

/** «¿Cuándo lo compré?»: compras del comercio que coinciden con una búsqueda. */
export interface PurchaseHistoryResult {
  query: string;
  lines: {
    orderId: string;
    provider: string;
    providerName: string;
    channel: "ONLINE" | "OFFLINE";
    createdAt: string;
    sku: string;
    name: string;
    qty: number;
    unitUsd: number;
  }[];
  total: number;
  lastByProvider: { provider: string; providerName: string; createdAt: string; name: string; qty: number }[];
}

export interface LastPurchase {
  at: string;
  qty: number;
  provider: string;
  name: string;
}

/** Última compra de cada producto: por `PROVEEDOR::código` y por nombre normalizado. */
export interface LastPurchaseIndex {
  bySku: Record<string, LastPurchase>;
  byName: Record<string, LastPurchase>;
}

export const ordersApi = {
  list: () => api.get<TenantOrder[]>("/orders"),
  pending: () => api.get<PendingApprovals>("/orders/pending-approval"),
  trackingUpdates: (since?: string | null) =>
    api.get<{ now: string; updates: OrderTrackingUpdate[] }>("/orders/tracking/updates", { params: since ? { since } : {} }),
  refreshTracking: () => api.post<{ checked: number; changed: number; skipped?: boolean }>("/orders/tracking/refresh"),
  insights: (days = 90) => api.get<PurchaseInsights>("/orders/insights", { params: { days } }),
  purchaseHistory: (q: string) => api.get<PurchaseHistoryResult>("/orders/purchase-history", { params: { q } }),
  lastPurchases: () => api.get<LastPurchaseIndex>("/orders/last-purchases"),
  unifyAlias: (body: { kind: OpsAliasKind; keys: string[]; label: string }) =>
    api.put<{ groupId: string; kind: OpsAliasKind; label: string; keys: string[] }>("/orders/insights/aliases", body),
  renameAlias: (groupId: string, label: string) =>
    api.patch<{ groupId: string; label: string }>(`/orders/insights/aliases/${groupId}`, { label }),
  splitAlias: (groupId: string, keys: string[]) =>
    api.post<{ groupId: string }>(`/orders/insights/aliases/${groupId}/split`, { keys }),
  deleteAlias: (groupId: string) =>
    api.delete<{ groupId: string; deleted: number }>(`/orders/insights/aliases/${groupId}`),
  createOffline: (orders: {
    provider: Provider | string;
    notes?: string;
    quoteRate?: number;
    items: {
      externalId: string;
      sku?: string;
      name: string;
      qty: number;
      unitPrice: number;
      internosAmount?: number;
      ivaPercent?: number;
      internosPercent?: number;
    }[];
  }[]) => api.post<TenantOrder[]>("/orders/offline", { orders }),
  updateOffline: (id: string, body: {
    notes?: string;
    items?: {
      externalId: string;
      sku?: string;
      name: string;
      qty: number;
      unitPrice: number;
      internosAmount?: number;
      ivaPercent?: number;
      internosPercent?: number;
      finalLineUsd?: number;
      pricingMode?: "list" | "scheme" | "offline";
      listUnitPrice?: number;
      edited?: boolean;
      editedAt?: string;
      originalUnitPrice?: number;
      originalFinalLineUsd?: number;
      editNote?: string;
    }[];
  }) => api.patch<TenantOrder>(`/orders/${id}`, body),
  approve: (id: string) => api.post<{ id: string; status: string; message: string }>(`/orders/${id}/approve`, {}),
  /** Precio de hoy del proveedor para un pedido retenido (no lo envía). */
  approvalQuote: (id: string) => api.post<ApprovalQuote>(`/orders/${id}/approval-quote`, {}),
  reject: (id: string, reason?: string) => api.post<TenantOrder>(`/orders/${id}/reject`, { reason }),
};

/**
 * Los proveedores que existen para esta organización, cacheados: la lista cambia poco
 * y la piden varias pantallas al mismo tiempo.
 */
let visibleProviders: { list: VisibleProvider[]; at: number } | null = null;
let visibleProvidersInflight: Promise<VisibleProvider[]> | null = null;
/**
 * La última lista que respondió el servidor, aunque el cache se haya
 * invalidado. Si un pedido falla (429, red), se sigue mostrando esta: nunca se
 * reemplaza por una lista vacía que dice "no tenés proveedores".
 */
let lastKnownProviders: VisibleProvider[] | null = null;
const VISIBLE_PROVIDERS_TTL_MS = 60_000;

export const MY_PROVIDERS_UPDATED = "nodo:my-providers-updated";

export async function loadMyProviders(force = false): Promise<VisibleProvider[]> {
  if (!force && visibleProviders && Date.now() - visibleProviders.at < VISIBLE_PROVIDERS_TTL_MS) {
    return visibleProviders.list;
  }
  if (!force && visibleProvidersInflight) return visibleProvidersInflight;

  visibleProvidersInflight = myApi
    .providers()
    .then((r) => {
      visibleProviders = { list: r.data, at: Date.now() };
      lastKnownProviders = r.data;
      return r.data;
    })
    .catch(() => visibleProviders?.list ?? lastKnownProviders ?? [])
    .finally(() => {
      visibleProvidersInflight = null;
    });

  return visibleProvidersInflight;
}

export function invalidateMyProviders() {
  visibleProviders = null;
  visibleProvidersInflight = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(MY_PROVIDERS_UPDATED));
  }
}

// Los proveedores visibles son de la sesión: al cambiarla (login, logout,
// "Entrar como") no puede quedar la lista de la anterior.
if (typeof window !== "undefined") {
  window.addEventListener(SESSION_EVENT, () => {
    // Otra sesión: la lista de respaldo era de otra persona.
    lastKnownProviders = null;
    invalidateMyProviders();
  });
}

/** Solo los vinculados: de los publicitados todavía no hay catálogo que traer. */
export async function loadLinkedProviders(): Promise<Provider[]> {
  return (await loadMyProviders()).filter((p) => p.linked && !p.storefront).map((p) => p.provider);
}

/**
 * Vinculados cuyo catálogo se puede buscar: el oculto por la plataforma responde
 * vacío, y con NODO Base solo participan los activos en búsqueda.
 */
export async function loadSearchableProviders(): Promise<Provider[]> {
  return (await loadMyProviders()).filter(isSearchable).map((p) => p.provider);
}

export function isSearchable(p: VisibleProvider): boolean {
  return p.linked && !p.platformHidden && p.inSearch !== false;
}

export function cachedMyProviders(): VisibleProvider[] | null {
  return visibleProviders?.list ?? null;
}

/**
 * Actualiza en el cache lo que ya guardó el servidor, sin volver a pedir la
 * lista. Se usa al aprender una percepción en el carrito: la búsqueda tiene que
 * mostrarla en el mismo momento, no en la próxima recarga.
 */
export function patchCachedPurchase(
  provider: Provider,
  cambios: Partial<NonNullable<VisibleProvider["purchase"]>>
): void {
  if (!visibleProviders) return;
  visibleProviders = {
    at: visibleProviders.at,
    list: visibleProviders.list.map((p) =>
      p.provider === provider && p.purchase ? { ...p, purchase: { ...p.purchase, ...cambios } } : p
    ),
  };
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MY_PROVIDERS_UPDATED));
}

// --- Credentials ---
export const credentialsApi = {
  mine: () => api.get<CredentialResponse[]>("/credentials/me"),
  getByProvider: (providerName: Provider) =>
    api.get<CredentialResponse>(`/credentials/${providerName}`),
  save: (providerName: Provider, credentials: Record<string, string>) =>
    api.post<CredentialResponse>("/credentials", { providerName, credentials }),
  delete: (providerName: Provider) =>
    api.delete(`/credentials/${providerName}`),
};

// --- Proveedores: sincronización de catálogo completo ---
export interface ProviderSyncResult {
  provider: Provider;
  synced: number;
  created?: number;
  updated?: number;
  unchanged?: number;
  missingAffected?: number;
  zeroStockAffected?: number;
  runId?: string;
  /** El POST volvió al toque: la corrida sigue y hay que pollear `status`. */
  accepted?: boolean;
  status?: string;
}

export type CatalogSyncSource = "manual" | "cron" | "import";

export interface CatalogSyncRun {
  id: string;
  provider: string;
  status: "RUNNING" | "OK" | "ERROR" | string;
  source: CatalogSyncSource | string;
  processed: number;
  created: number;
  updated: number;
  unchanged: number;
  missingAffected: number;
  zeroStockAffected: number;
  expectedTotal: number;
  changesStored: number;
  changesTruncated: boolean;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
  heartbeatAt: string;
}

export interface CatalogSyncChange {
  id: string;
  externalId: string;
  name: string;
  action: "created" | "updated" | string;
  changedFields: string[];
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface CatalogSyncRunDetail extends CatalogSyncRun {
  changes: CatalogSyncChange[];
}

export function isLiveSyncRun(run?: CatalogSyncRun | null): boolean {
  return run?.status === "RUNNING";
}

export function summarizeSyncRun(run: Pick<CatalogSyncRun, "processed" | "created" | "updated" | "unchanged">): string {
  const parts = [`${run.processed.toLocaleString("es-AR")} productos`];
  parts.push(`${run.created.toLocaleString("es-AR")} nuevos`);
  parts.push(`${run.updated.toLocaleString("es-AR")} actualizados`);
  if (run.unchanged > 0) parts.push(`${run.unchanged.toLocaleString("es-AR")} sin cambios`);
  return parts.join(" · ");
}

export function catalogSyncKickoff(result: ProviderSyncResult): boolean {
  return Boolean(result.accepted || result.status === "RUNNING" || result.runId);
}

export interface ProviderStatus {
  provider: Provider;
  implemented: boolean;
  publicCatalog?: boolean;
  hasCredentials: boolean;
  total: number;
  withStock: number;
  lastSyncedAt: string | null;
  currentRun?: CatalogSyncRun | null;
  /** Mínimo entre syncs automáticas con la cuenta cargada (0 = sin mínimo). */
  minSyncMinutes?: number;
  /** Solution Box: el catálogo sale de la API oficial. */
  officialApi?: boolean;
}

export function canSyncProvider(status?: ProviderStatus | null): boolean {
  return Boolean(status?.hasCredentials || status?.publicCatalog);
}

export type MissingProductAction = "KEEP" | "OUT_OF_STOCK" | "HIDE" | "DELETE";
export type ZeroStockAction = "KEEP" | "HIDE" | "DELETE";

export type PriceChannel = "API" | "LIST";

export interface ProviderConfig {
  provider: Provider;
  enabled: boolean;
  /** API (credenciales + cron) o LIST (planillas que sube el comercio). */
  priceChannel: PriceChannel;
  manualIibbPercent: number | null;
  manualPerceptionsPercent: number | null;
  /** Formas de pago con descuento o recargo, tal como las ve este comercio. */
  paymentOptions: PaymentOption[];
  /** Formas de envío con su valor por pedido, para estimar el envío. */
  shippingMethods?: ShippingMethod[];
  /** Envío gratis desde este total del pedido (con IVA). `null` = sin envío gratis. */
  freeShippingFrom?: number | null;
  freeShippingCurrency?: "ARS" | "USD" | null;
  syncIntervalMinutes: number;
  missingProductAction: MissingProductAction;
  zeroStockAction: ZeroStockAction;
  /** No listar fichas de este distribuidor que este local todavía no sincronizó. */
  hideUnsyncedCatalog: boolean;
  /** Air: depósitos cuyo stock ve el comercio (LUG, ROS, CBA, MZA). Vacío = todos. */
  stockWarehouses?: string[];
  priceMarkupPercent: number | string;
  minStockThreshold: number;
  acceptsOffline: boolean;
  acceptsScheme: boolean;
  offlineIvaAdjustment: IvaAdjustment | null;
  schemeIvaAdjustment: IvaAdjustment | null;
  schemeDiscountPercent: number | string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  lastSyncCreated: number;
  lastSyncUpdated: number;
}

/** Formas de envío que expone el portal del distribuidor (solo lectura). */
export interface PortalShippingOptions {
  provider: string;
  status: "live" | "names-only" | "at-checkout" | "no-account" | "error";
  options: {
    id: string;
    label: string;
    amount: number | null;
    currency: "ARS" | "USD" | null;
    plazo: string | null;
    group: string | null;
  }[];
  note: string;
}

export const providersApi = {
  shippingOptions: (providerName: Provider) =>
    api.get<PortalShippingOptions>(`/providers/${providerName}/shipping-options`),
  sync: (providerName: Provider) =>
    api.post<ProviderSyncResult>(`/providers/${providerName}/sync`),
  status: (providerName: Provider) =>
    api.get<ProviderStatus>(`/providers/${providerName}/status`),
  currentSync: (providerName: Provider) =>
    api.get<CatalogSyncRun | null>(`/providers/${providerName}/sync/current`),
  syncRunsPage: (providerName: Provider, opts: { skip?: number; take?: number; only?: "new" | "error" } = {}) =>
    api.get<{ total: number; items: CatalogSyncRun[] }>(`/providers/${providerName}/sync/runs/page`, { params: opts }),
  catalogFacets: (providerName: Provider) =>
    api.get<{ brands: { value: string; count: number }[]; categories: { value: string; count: number }[] }>(`/providers/${providerName}/catalog/facets`),
  syncRuns: (providerName: Provider, take = 20) =>
    api.get<CatalogSyncRun[]>(`/providers/${providerName}/sync/runs`, { params: { take } }),
  syncRun: (providerName: Provider, runId: string) =>
    api.get<CatalogSyncRunDetail>(`/providers/${providerName}/sync/runs/${runId}`),
  getConfig: (providerName: Provider) =>
    api.get<ProviderConfig>(`/providers/${providerName}/config`),
  updateConfig: (providerName: Provider, config: Partial<ProviderConfig>) =>
    api.put<ProviderConfig>(`/providers/${providerName}/config`, config),
  clearZeroStock: (providerName: Provider) =>
    api.post<{ provider: Provider; deleted: number }>(`/providers/${providerName}/clear-zero-stock`),
  deleteAllProducts: (providerName: Provider) =>
    api.delete<{ provider: Provider; deleted: number }>(`/providers/${providerName}/products`),
};

// --- Proveedores por lista: importación de planillas ---
export type ListImportLevel = "BASE" | "TENANT";
export type ListImportStatus = "PROCESSING" | "NEEDS_REVIEW" | "APPLIED" | "DISCARDED" | "REVERTED" | "FAILED";
export type ImportNumberFormat = "DOT" | "COMMA";
export type ImportDividerMeaning = "BRAND" | "CATEGORY" | "IGNORE";
export type FreshnessStatus = "NONE" | "NO_CADENCE" | "OK" | "DUE_SOON" | "OVERDUE";

export interface ListImportSummary {
  created: number;
  priceChanged: number;
  unchanged: number;
  missing: number;
  withoutPrice: number;
  issues: number;
  normalized: number;
  profileMatch: "EXACT" | "PARTIAL" | "PROPOSED" | "MANUAL";
}

export interface ListImportRecord {
  id: string;
  provider: Provider;
  level: ListImportLevel;
  status: ListImportStatus;
  tenantId: string;
  tenantName: string | null;
  uploadedByUserId: string;
  originalFileName: string;
  profileId: string | null;
  rowsTotal: number;
  rowsData: number;
  summary: ListImportSummary | null;
  error: string | null;
  /** Qué hoja del archivo se leyó y cuáles más tiene. `null` mientras se procesa por primera vez. */
  sheet: ListImportSheetInfo | null;
  createdAt: string;
  appliedAt: string | null;
  revertedAt: string | null;
}

export interface ListImportSheetInfo {
  count: number;
  index: number;
  name: string;
  dataRows: number;
  sheets: { index: number; name: string; dataRows: number }[];
}

export interface ListImportDiffItem {
  externalId: string;
  name: string;
  price: number | null;
}

export interface ListImportPriceChange {
  externalId: string;
  name: string;
  before: number | null;
  after: number | null;
  percent: number | null;
}

export interface ListImportPreview {
  sheetCount: number;
  sheets: { index: number; name: string; dataRows: number; headerRow: number | null }[];
  sheetIndex: number;
  headerRow: number | null;
  headers: string[];
  rows: (string | number | boolean | null)[][];
  dividers: string[];
}

export interface ListImportDetail extends ListImportRecord {
  diff: {
    counts: { created: number; priceChanged: number; unchanged: number; missing: number; withoutPrice: number };
    samples: { created: ListImportDiffItem[]; priceChanged: ListImportPriceChange[]; missing: ListImportDiffItem[] };
    missingIds: string[];
  } | null;
  reviewReasons: string[] | null;
  preview: ListImportPreview | null;
  issues: { id: string; row: number; column: string | null; message: string }[];
}

export interface ImportProfileView {
  id: string;
  provider: Provider;
  version: number;
  status: "PROPOSED" | "ACTIVE" | "ARCHIVED";
  fingerprint: string;
  sheetIndex: number;
  sheetName: string | null;
  headerRow: number;
  columnMap: Record<string, string | null>;
  currency: string | null;
  priceIncludesIva: boolean;
  ivaPercent: number | null;
  numberFormat: ImportNumberFormat;
  dividerMeaning: ImportDividerMeaning;
  sampleRows: { headers: string[]; rows: (string | number | boolean | null)[][] } | null;
  proposedByAi: boolean;
  aiReasoning: string | null;
  createdAt: string;
}

export interface ImportProfileSpecInput {
  sheetIndex?: number;
  headerRow?: number;
  columnMap: Record<string, string | null>;
  currency?: string | null;
  priceIncludesIva?: boolean;
  ivaPercent?: number | null;
  numberFormat?: ImportNumberFormat;
  dividerMeaning?: ImportDividerMeaning;
  reprocessImportId?: string;
}

export interface ImportProfileBundle {
  fields: string[];
  active: ImportProfileView | null;
  proposed: ImportProfileView | null;
  latestImport: { id: string; status: ListImportStatus; preview: ListImportPreview | null; originalFileName: string; createdAt: string } | null;
}

export interface ListFreshness {
  provider: Provider;
  listUpdateDays: number | null;
  lastImportAt: string | null;
  lastImportLevel: ListImportLevel | null;
  expectedAt: string | null;
  status: FreshnessStatus;
}

export interface CreatedListProvider {
  id: string;
  name: string;
  type: TenantType;
  providerKey: Provider;
  listUpdateDays: number | null;
}

export const listImportsApi = {
  createProvider: (data: {
    name: string;
    type: "DISTRIBUTOR" | "BRAND";
    listUpdateDays?: number | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    notes?: string | null;
    config?: Partial<ProviderConfig>;
  }) => api.post<CreatedListProvider>("/providers", data),
  enableOwnList: (data: { listUpdateDays?: number | null }) =>
    api.post<CreatedListProvider>("/providers/enable-own-list", data),
  upload: (provider: Provider, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post<ListImportRecord>(`/providers/${provider}/imports`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  list: (provider: Provider) => api.get<ListImportRecord[]>(`/providers/${provider}/imports`),
  reprocessLatest: (provider: Provider) => api.post<ListImportRecord>(`/providers/${provider}/imports/reprocess-latest`),
  /** Vuelve a leer la carga con otra hoja del mismo archivo (y el perfil la recuerda). */
  chooseSheet: (provider: Provider, id: string, sheetIndex: number) =>
    api.post<ListImportRecord>(`/providers/${provider}/imports/${id}/sheet`, { sheetIndex }),
  get: (provider: Provider, id: string) => api.get<ListImportDetail>(`/providers/${provider}/imports/${id}`),
  apply: (provider: Provider, id: string) => api.post<ListImportDetail>(`/providers/${provider}/imports/${id}/apply`),
  discard: (provider: Provider, id: string) => api.post<ListImportDetail>(`/providers/${provider}/imports/${id}/discard`),
  revert: (provider: Provider, id: string) => api.post<ListImportDetail>(`/providers/${provider}/imports/${id}/revert`),
  profile: (provider: Provider) => api.get<ImportProfileBundle>(`/providers/${provider}/import-profile`),
  saveProfile: (provider: Provider, spec: ImportProfileSpecInput) =>
    api.put<ImportProfileView>(`/providers/${provider}/import-profile`, spec),
  suggestProfile: (provider: Provider, sheetIndex?: number) =>
    api.post<{ spec: Required<Omit<ImportProfileSpecInput, "reprocessImportId">>; fromAi: boolean; reasoning: string; headers: string[] }>(
      `/providers/${provider}/import-profile/suggest${sheetIndex === undefined ? "" : `?sheet=${sheetIndex}`}`
    ),
  freshness: (provider: Provider) => api.get<ListFreshness>(`/providers/${provider}/freshness`),
};

// --- Invid: pedidos y cuenta corriente (solo lectura, datos reales de su portal) ---
export interface InvidOrderItem {
  code?: string;
  name: string;
  price?: string;
  qty?: string;
  total?: string;
}
export interface InvidOrderTotals {
  net?: number;
  iva?: number;
  iva105?: number;
  iva21?: number;
  internos?: number;
  percepciones?: number;
  shipping?: number;
  taxes?: number;
  total?: number;
}
export interface InvidOrder {
  orderNumber: string;
  webOrderNumber: string;
  status: string;
  date: string;
  amount: string;
  invoice: string;
  invoiceHrefs?: string[];
  delivery?: string;
  payment?: string;
  items?: InvidOrderItem[];
  links?: { href: string; label: string }[];
  totals?: InvidOrderTotals;
  exchangeRate?: number;
  exchangeRateSource?: "order" | "current";
  amountArs?: number;
  canAttachPayment?: boolean;
  paymentHref?: string;
  paymentOrderId?: string;
  /** Cuándo se cargó el comprobante desde NODO. */
  paymentSentAt?: string;
}
export interface InvidPaymentBank {
  value: string;
  label: string;
}
export interface InvidPaymentForm {
  action: string;
  method: string;
  fields: Record<string, string>;
  banks: InvidPaymentBank[];
  bankField: string;
  notesField: string;
  fileFields: string[];
  notice?: string;
  orderField?: string;
}
export interface InvidFileForm {
  action: string;
  method: string;
  fileField: string;
  fields: Record<string, string>;
}
export interface InvidAccountMovement {
  date: string;
  docType: string;
  docNumber: string;
  internalNumber: string;
  currency: string;
  total: string;
  hrefs?: string[];
}
export const invidAccountApi = {
  orders: (opts?: { refresh?: boolean }) =>
    api.get<{
      orders: InvidOrder[];
      currentExchangeRate?: number;
      paymentForm?: InvidPaymentForm;
      paymentUploads?: InvidFileForm[];
      note?: string;
    }>(
      "/providers/INVID/orders",
      { params: opts?.refresh ? { refresh: 1 } : undefined }
    ),
  accountStatement: (opts?: { refresh?: boolean }) =>
    api.get<{ balance: number | null; movements: InvidAccountMovement[] }>(
      "/providers/INVID/account-statement",
      { params: opts?.refresh ? { refresh: 1 } : undefined }
    ),
};

export interface InvidAddress {
  id: string;
  label: string;
  addressLine: string;
  isDefault: boolean;
}
export interface InvidPaymentOption {
  value: string;
  label: string;
}
export interface InvidCheckoutItem {
  code: string;
  qty: number;
  name: string;
  price: number;
  subtotal: number;
  iva?: number;
  internos?: number;
  percepciones?: number;
}
/**
 * Cambios hechos en el carrito del portal del distribuidor desde la última
 * verificación. El carrito es uno solo: NODO tiene que reflejarlos.
 */
export interface PortalCartSync {
  removedInPortal: string[];
  /** Solo en el carrito del distribuidor. Sigue allá hasta que el comercio lo deje o lo saque. */
  addedInPortal: { code: string; qty: number; name?: string }[];
  qtyChangedInPortal: { code: string; qty: number; name?: string }[];
  /** Ya no se usa (los carritos no se suman). */
  summedInBoth?: { code: string; qty: number; name?: string; baseQty?: number }[];
  /** El portal tenía otra cantidad: se cargó la de NODO (`qty`); `portalQty` es la que había allá. */
  keptNodoQty?: { code: string; qty: number; name?: string; portalQty?: number }[];
  /** El portal había perdido estos productos del carrito de NODO: se volvieron a cargar. */
  restoredInPortal?: { code: string; qty: number; name?: string }[];
}

export interface InvidCheckoutPreview {
  items: InvidCheckoutItem[];
  sync?: PortalCartSync;
  address: Record<string, string>;
  paymentOption: string;
  paymentLabel: string;
  payments: InvidPaymentOption[];
  deliveries: InvidPaymentOption[];
  expresoCompanies?: InvidPaymentOption[];
  suggestedDelivery?: InvidPaymentOption;
  stockOk: boolean;
  stockMessage?: string;
  subtotal: number;
  iva?: number;
  impuestos: number;
  percepcionPercent?: number;
  percepciones: number;
  shippingCost?: number;
  taxLines?: { nroItem: string; internos: number; subtotal: number; total: number }[];
  itemErrors?: { code: string; name?: string; message: string }[];
  total: number;
  note: string;
}
export interface InvidDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  items: InvidCheckoutItem[];
  total: number | null;
  message: string;
}
export interface InvidNodoDraft {
  id: string;
  status: string;
  invidOrderNumber: string | null;
  invidWebOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  notes?: string | null;
  subtotal?: number | null;
  impuestos?: number | null;
  percepciones?: number | null;
  total: string | number | null;
  createdAt: string;
  errorMessage: string | null;
  addressSnapshot?: unknown;
  items?: NewBytesNodoDraft["items"];
}

export const invidCheckoutApi = {
  addresses: () => api.get<InvidAddress[]>("/providers/INVID/checkout/addresses"),
  payments: () => api.get<InvidPaymentOption[]>("/providers/INVID/checkout/payments"),
  deliveries: () => api.get<InvidPaymentOption[]>("/providers/INVID/checkout/deliveries"),
  preview: (body: {
    items: { code: string; qty: number }[];
    addressId: string;
    paymentOption: string;
    deliveryOption?: string;
    expresoId?: string;
    dropPortalCodes?: string[];
  }) => api.post<InvidCheckoutPreview>("/providers/INVID/checkout/preview", body),
  draft: (body: {
    items: { code: string; qty: number; name?: string }[];
    addressId: string;
    paymentOption: string;
    deliveryOption?: string;
    expresoId?: string;
    notes?: string;
    background?: boolean;
  }) => api.post<InvidDraftResult>("/providers/INVID/checkout/draft", body, {
    timeout: body.background ? 30_000 : 180_000,
  }),
  drafts: () => api.get<InvidNodoDraft[]>("/providers/INVID/drafts"),
  draftById: (id: string) => api.get<InvidNodoDraft>(`/providers/INVID/drafts/${id}`),
};

// --- NewBytes: pedidos, comprobantes y checkout (API oficial api.nb.com.ar) ---
export interface NewBytesOrder {
  orderNumber?: string;
  webOrderNumber?: string;
  albNumber?: string;
  branch?: string | number;
  status: string;
  statusDescription?: string;
  date: string;
  amount?: string | number;
  clientName?: string;
  trackingNumber?: string;
  invoice?: string;
  notes?: string;
  payment?: string;
  delivery?: string;
  address?: string;
  dropShipping?: boolean;
  items?: {
    code?: string;
    name: string;
    qty?: number;
    /** Precio unitario neto (USD). */
    price?: number;
    /** Precio unitario final, con IVA e internos (USD). */
    finalPrice?: number;
    total?: number;
    iva?: number;
    ivaPercent?: number;
    internalTaxPercent?: number;
    perception?: number;
    status?: string;
    /** Números de serie entregados (pedidos ya armados). */
    serials?: string[];
  }[];
  subtotalUsd?: number;
  iva?: number;
  perceptions?: number;
  perceptionLabel?: string;
  totalUsd?: number;
  totalArs?: number;
  exchangeRate?: number;
  /** Quién la cargó en el portal (órdenes de compra). */
  userName?: string;
  /** Las órdenes de compra solo traen un color de estado (1 verde, 2 amarillo, 0 rojo). */
  statusColor?: "green" | "yellow" | "red";
  hasPaymentVoucher?: boolean;
  tracking?: { state: string; branch?: string; address?: string; date?: string }[];
}
export interface NewBytesComprobante {
  voucherId?: string | number;
  invoiceDate?: string;
  invoiceType?: string;
  invoiceNumber?: string;
  invoiceLabel?: string;
  branch?: string | number;
  subtotalUsd?: number;
  totalUsd?: number;
  subtotalArs?: number;
  totalArs?: number;
  perceptions?: number;
  voucherUrl?: string;
}
export interface NewBytesAddress {
  id: string;
  label: string;
  addressLine: string;
  postalCode?: string;
  isDefault: boolean;
}
export interface NewBytesPaymentOption {
  value: string;
  label: string;
  interest: number;
  pickupOnly: boolean;
}
export interface NewBytesCheckoutItem {
  code: string;
  qty: number;
  name: string;
  price: number;
  subtotal: number;
}
export interface NewBytesShippingQuote {
  id: string;
  label: string;
  plazo?: string;
  total?: number;
}
export interface NewBytesDatosBultos {
  weightKg: number;
  sizeCm: string;
  amount: number;
}
export interface NewBytesAvailability {
  ok: boolean;
  issues: { code?: string; message: string }[];
}
export interface NewBytesCartSnapshot {
  sync?: PortalCartSync;
  items: NewBytesCheckoutItem[];
  payments: NewBytesPaymentOption[];
  addresses: NewBytesAddress[];
  pickup: { value: "pickup"; label: string; addressLine: string; postalCode: string };
  subtotal: number;
  total?: number;
  iva?: number;
  perceptions?: number;
  perceptionLines?: { label: string; amount: number }[];
  stockOk: boolean;
  availability: NewBytesAvailability;
  subtotales: Record<string, unknown> | null;
  note: string;
}
export interface NewBytesCheckoutPreview {
  sync?: PortalCartSync;
  items: NewBytesCheckoutItem[];
  payments: NewBytesPaymentOption[];
  addresses: NewBytesAddress[];
  delivery: "pickup" | "shipping";
  pickup: { value: "pickup"; label: string; addressLine: string; postalCode: string } | null;
  address: { id: string; label: string; addressLine: string; postalCode?: string } | null;
  quotes: NewBytesShippingQuote[];
  selectedQuote: NewBytesShippingQuote | null;
  datosBultos: NewBytesDatosBultos | null;
  shippingTotal: number | null;
  paymentOption?: string;
  paymentLabel?: string;
  dropShipping: boolean;
  /** Servicio de dropshipping que New Bytes suma al confirmar (USD), si corresponde. */
  dropshippingFee?: { percent: number | null; amount: number; finalAmount: number | null } | null;
  stockOk: boolean;
  availability: NewBytesAvailability;
  subtotal: number;
  total?: number;
  iva?: number;
  perceptions?: number;
  perceptionLines?: { label: string; amount: number }[];
  subtotales: Record<string, unknown> | null;
  note: string;
}
export interface NewBytesDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  items: NewBytesCheckoutItem[];
  total: string | number | null;
  message: string;
}
export interface NewBytesNodoDraft {
  id: string;
  status: string;
  invidOrderNumber: string | null;
  invidWebOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  notes?: string | null;
  subtotal?: number | null;
  impuestos?: number | null;
  percepciones?: number | null;
  total: string | number | null;
  createdAt: string;
  errorMessage: string | null;
  addressSnapshot?: unknown;
  items?: {
    code?: string;
    name?: string;
    qty?: number;
    quantity?: number;
    price?: number;
    priceUsd?: number;
    subtotal?: number;
    total?: number;
    iva?: number;
    vat?: number;
    ivaPercent?: number;
    percepciones?: number;
    internos?: number;
    taxes?: { desc?: string; percent?: number }[];
  }[];
}

export const newBytesAccountApi = {
  orders: (opts?: { refresh?: boolean }) =>
    api.get<{ orders: NewBytesOrder[] }>("/providers/NEW_BYTES/orders", {
      params: opts?.refresh ? { refresh: 1 } : undefined,
    }),
  purchaseOrders: (opts?: { refresh?: boolean }) =>
    api.get<{ orders: NewBytesOrder[] }>("/providers/NEW_BYTES/purchase-orders", {
      params: opts?.refresh ? { refresh: 1 } : undefined,
    }),
  accountStatement: (opts?: { refresh?: boolean }) =>
    api.get<{ balance: number | null; movements: NewBytesComprobante[] }>(
      "/providers/NEW_BYTES/account-statement",
      { params: opts?.refresh ? { refresh: 1 } : undefined }
    ),
  orderDetail: (id: string, opts?: { kind?: "orders" | "purchase"; branch?: string | number }) =>
    api.get<NewBytesOrder & { found: boolean }>(
      `/providers/NEW_BYTES/orders/${encodeURIComponent(id)}`,
      {
        params: {
          ...(opts?.kind ? { kind: opts.kind } : {}),
          ...(opts?.branch != null && String(opts.branch) !== "" ? { branch: String(opts.branch) } : {}),
        },
      }
    ),
  seller: () => api.get<{ seller: NewBytesSeller | null }>("/providers/NEW_BYTES/seller"),
  postsales: (opts?: { refresh?: boolean }) =>
    api.get<{ postsales: NewBytesPostsale[] }>("/providers/NEW_BYTES/postsales", {
      params: opts?.refresh ? { refresh: 1 } : undefined,
    }),
  postsaleDetail: (rmaId: string, admitted?: boolean) =>
    api.get<{ lines: NewBytesPostsaleLine[] }>(`/providers/NEW_BYTES/postsales/${encodeURIComponent(rmaId)}`, {
      params: admitted == null ? undefined : { admitted: String(admitted) },
    }),
};

export interface NewBytesSeller {
  name: string;
  role?: string;
  email?: string;
  phone?: string;
  /** Solo dígitos, para wa.me. */
  whatsapp?: string;
}

export interface NewBytesPostsale {
  rmaId: string;
  date?: string;
  status?: string;
  preStatus?: string;
  outboundStatus?: string;
  agent?: string;
  admitted?: boolean;
}

export interface NewBytesPostsaleLine {
  code?: string;
  sku?: string;
  description?: string;
  serial?: string;
  fail?: string;
  test?: string;
  report?: string;
  action?: string;
  deliveryDate?: string;
}

export type NewBytesCheckoutItemInput = { code: string; qty: number; name?: string };
export type NewBytesCheckoutPayload = {
  items: NewBytesCheckoutItemInput[];
  delivery: "pickup" | "shipping";
  medioDePagoId?: number;
  addressId?: string;
  medioDeEnvioId?: number;
  notes?: string;
  dropShipping?: boolean;
  dropShippingClientName?: string;
  dropShippingClientEmail?: string;
  background?: boolean;
  dropPortalCodes?: string[];
};

export const newBytesCheckoutApi = {
  /** Lo cargado en el carrito de la cuenta de New Bytes, sin modificarlo. */
  portalCart: () =>
    api.get<{ items: NewBytesCheckoutItemInput[] }>("/providers/NEW_BYTES/checkout/portal-cart"),
  addresses: () => api.get<NewBytesAddress[]>("/providers/NEW_BYTES/checkout/addresses"),
  payments: () => api.get<NewBytesPaymentOption[]>("/providers/NEW_BYTES/checkout/payments"),
  cart: (body: { items: NewBytesCheckoutItemInput[]; dropPortalCodes?: string[] }) =>
    api.post<NewBytesCartSnapshot>("/providers/NEW_BYTES/checkout/cart", body),
  shipping: (body: { items: NewBytesCheckoutItemInput[]; addressId: string; dropPortalCodes?: string[] }) =>
    api.post<{
      address: NewBytesAddress;
      quotes: NewBytesShippingQuote[];
      datosBultos: NewBytesDatosBultos | null;
      dropshippingFee?: NewBytesCheckoutPreview["dropshippingFee"];
    }>(
      "/providers/NEW_BYTES/checkout/shipping",
      body
    ),
  preview: (body: NewBytesCheckoutPayload) =>
    api.post<NewBytesCheckoutPreview>("/providers/NEW_BYTES/checkout/preview", body),
  draft: (body: NewBytesCheckoutPayload & { medioDePagoId: number }) =>
    api.post<NewBytesDraftResult>("/providers/NEW_BYTES/checkout/draft", body, {
      timeout: body.background ? 30_000 : 180_000,
    }),
  drafts: () => api.get<NewBytesNodoDraft[]>("/providers/NEW_BYTES/drafts"),
  draftById: (id: string) => api.get<NewBytesNodoDraft>(`/providers/NEW_BYTES/drafts/${id}`),
};

export type NodoProviderDraft = NewBytesNodoDraft;

export interface ProviderOption {
  value: string;
  label: string;
}

export interface GnPreviewItem {
  code: string;
  qty: number;
  name: string;
  priceUsd: number;
  taxPercent: number;
  stockMdp: number;
  stockCaba: number;
  stock: number;
  stockOk: boolean;
}

export interface GnCheckoutPreview {
  items: GnPreviewItem[];
  stockOk: boolean;
  usdExchange: number | null;
  subtotalUsd: number;
  subtotalArs: number | null;
  customerSale: boolean;
  note: string;
}

export interface GnCustomer {
  nombre: string;
  documento: string;
  tipoDocumento: number;
  direccion: string;
  codigoPostal: string;
  ciudad: string;
  codProvincia: number;
  email: string;
  tel: string;
}

export interface GnDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  total: string | number | null;
  message: string;
  pedidos?: { pedido: string; centroDistribucion: string }[];
}

export const grupoNucleoAccountApi = {
  account: () =>
    api.get<{ note: string; drafts: NodoProviderDraft[]; orders: unknown[]; movements: unknown[]; balance: number | null }>(
      "/providers/GRUPO_NUCLEO/account"
    ),
};

export const grupoNucleoCheckoutApi = {
  options: () =>
    api.get<{ documentTypes: ProviderOption[]; provinces: { value: number; label: string }[]; note: string }>(
      "/providers/GRUPO_NUCLEO/checkout/options"
    ),
  preview: (body: { items: { code: string; qty: number; name?: string }[]; customerSale?: boolean }) =>
    api.post<GnCheckoutPreview>("/providers/GRUPO_NUCLEO/checkout/preview", body),
  draft: (body: {
    items: { code: string; qty: number; name?: string }[];
    notes?: string;
    customerSale?: boolean;
    customer?: GnCustomer;
    background?: boolean;
  }) => api.post<GnDraftResult>("/providers/GRUPO_NUCLEO/checkout/draft", body, {
    timeout: body.background ? 30_000 : 180_000,
  }),
  drafts: () => api.get<NodoProviderDraft[]>("/providers/GRUPO_NUCLEO/drafts"),
  draftById: (id: string) => api.get<NodoProviderDraft>(`/providers/GRUPO_NUCLEO/drafts/${id}`),
};

export interface AirCheckoutPreview {
  sync?: PortalCartSync;
  nrocompro: string;
  items: { code: string; qty: number; name: string; price: number; subtotal: number }[];
  subtotal: number;
  total: number;
  iva21: number;
  iva105: number;
  ii: number;
  perceptions?: number;
  paymentLabel: string;
  deliveryLabel: string;
  stockOk: boolean;
  note: string;
  options: {
    sucursales: ProviderOption[];
    vendedores: ProviderOption[];
    pagos: ProviderOption[];
    entregas: ProviderOption[];
    transportes: ProviderOption[];
  };
}

export interface AirDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  total: string | number | null;
  message: string;
}

export const airAccountApi = {
  account: (opts?: { refresh?: boolean }) =>
    api.get<{
      balance: number | null;
      movements: Record<string, string>[];
      invoices: Record<string, string>[];
      pending: Record<string, string>[];
      drafts: NodoProviderDraft[];
      /** Por qué una sección vino vacía, cuando el portal falló o cambió. */
      warnings?: string[];
      note: string;
    }>("/providers/AIR/account", { params: opts?.refresh ? { refresh: 1 } : undefined }),
};

export const airCheckoutApi = {
  options: () =>
    api.get<{
      sucursales: ProviderOption[];
      vendedores: ProviderOption[];
      pagos: ProviderOption[];
      entregas: ProviderOption[];
      transportes: ProviderOption[];
    }>("/providers/AIR/checkout/options"),
  preview: (body: {
    items: { code: string; qty: number; name?: string }[];
    sucursal?: string;
    vendedor?: string;
    pago?: string;
    entrega?: string;
    transporte?: string;
    notes?: string;
    dropPortalCodes?: string[];
  }) => api.post<AirCheckoutPreview>("/providers/AIR/checkout/preview", body),
  draft: (body: {
    items: { code: string; qty: number; name?: string }[];
    sucursal: string;
    vendedor: string;
    pago: string;
    entrega: string;
    transporte?: string;
    notes?: string;
    background?: boolean;
  }) => api.post<AirDraftResult>("/providers/AIR/checkout/draft", body, {
    timeout: body.background ? 30_000 : 180_000,
  }),
  drafts: () => api.get<NodoProviderDraft[]>("/providers/AIR/drafts"),
  draftById: (id: string) => api.get<NodoProviderDraft>(`/providers/AIR/drafts/${id}`),
};

/** Producto que Elit no deja cargar por falta de stock. */
export interface ElitUnavailableLine {
  code: string;
  name: string | null;
  qty: number;
}

export interface ElitCheckoutPreview {
  sync?: PortalCartSync;
  /** Lo que Elit rechazó por stock: no entra en la cotización. */
  unavailable?: ElitUnavailableLine[];
  items: { code: string; qty: number; name: string; price: number; subtotal: number }[];
  warehouses: { id: number; name: string }[];
  shippingMethods: {
    warehouse: number;
    warehouseName: string;
    value: string;
    label: string;
    cost: number;
    selected: boolean;
  }[];
  saleConditions: { value: string; label: string; surcharge: number }[];
  addresses: { code: string; label: string; addressLine: string; postalCode?: string }[];
  warehouse: number | null;
  shippingMethod: string | null;
  shippingLabel: string | null;
  shippingCost: number;
  saleCondition: string | null;
  shippingAddress: string | null;
  subtotal: number;
  vat: number;
  internalTax: number;
  perceptions: number;
  perceptionLines: { label: string; amount: number }[];
  total: number;
  exchange: number | null;
  stockOk: boolean;
  note: string;
}

export interface ElitDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  total: string | number | null;
  message: string;
}

export const elitAccountApi = {
  account: (opts?: { refresh?: boolean }) =>
    api.get<{
      profile: { id?: string; name?: string; exchange?: number | null };
      balance: number | null;
      balanceUsd?: number | null;
      summary?: ElitCtaSummary;
      usdVouchers?: ElitUsdVoucher[];
      orders: ElitSaleNote[];
      movements: ElitMovement[];
      payments?: ElitPayment[];
      canCreateReport?: boolean;
      drafts: NodoProviderDraft[];
      note: string;
    }>("/providers/ELIT/account", { params: opts?.refresh ? { refresh: 1 } : undefined }),
  saleNote: (number: string) => api.get<ElitSaleNote>(`/providers/ELIT/salenotes/${encodeURIComponent(number)}`),
  payments: () =>
    api.get<{ canCreateReport: boolean; active: unknown; payments: ElitPayment[] }>("/providers/ELIT/payments"),
  paymentOptions: () =>
    api.get<{
      banks: { id?: number; name: string }[];
      operations: { bank?: number; code?: string; name?: string; validations?: unknown }[];
    }>("/providers/ELIT/payments/options"),
  createOperation: (body: {
    type?: string;
    bank?: number;
    bankName?: string;
    operationName?: string;
    date?: string;
    amount?: number;
    number?: string;
  }) => api.post<unknown>("/providers/ELIT/payments/operation", body),
  finishPayment: () => api.post<unknown>("/providers/ELIT/payments/finish"),
};

export interface ElitSaleNote {
  orderNumber: string;
  /** Número interno de Elit; es el que guarda el borrador de NODO al confirmar. */
  internalNumber?: string | null;
  invoiceNumber: string;
  status: string;
  statusDescription?: string;
  date: string;
  amount: number | null;
  currency: string;
  form?: string;
  warehouseName?: string;
  saleCondition?: string;
  shippingMethod?: string;
  pdfUrl?: string;
  dispatchNotePdfUrl?: string;
  tracking?: string;
  trackingSupplier?: string;
  trackingStatus?: string;
  items?: {
    code?: string;
    alfaCode?: string;
    name?: string;
    quantity?: number | null;
    price?: number | null;
    net?: number | null;
    vat?: number | null;
    vatPercent?: number | null;
    internalTax?: number | null;
    perceptions?: number | null;
    total?: number | null;
    parentCode?: string;
    kit?: boolean;
    children?: {
      code?: string;
      alfaCode?: string;
      name?: string;
      quantity?: number | null;
      price?: number | null;
      net?: number | null;
      vat?: number | null;
      vatPercent?: number | null;
      total?: number | null;
      parentCode?: string;
    }[];
  }[];
  summary?: {
    subtotal?: number | null;
    net?: number | null;
    vat?: number | null;
    internalTaxes?: number | null;
    perceptions?: number | null;
    total?: number | null;
    shipping?: number | null;
  };
}

export interface ElitMovement {
  date: string;
  dueDate?: string;
  form: string;
  number: string;
  remito?: string;
  debit: number | null;
  credit: number | null;
  amount?: number | null;
  total: number | null;
  balance: number | null;
  balanceUsd: number | null;
  currency: string;
  exchangeRate?: number | null;
  status?: string;
}

export interface ElitCtaSummary {
  status: string;
  approved: boolean;
  creditLimit: number | null;
  currentAccount: number | null;
  checks: number | null;
  pendingOrders: number | null;
  availableCredit: number | null;
}

export interface ElitUsdVoucher {
  date: string;
  dueDate?: string;
  form: string;
  number: string;
  debit: number | null;
  credit: number | null;
  status?: string;
}

export interface ElitPayment {
  id: string;
  date: string;
  total: number | null;
  totalApproved: number | null;
  status: string;
}

export type ElitCheckoutPayload = {
  items: { code: string; qty: number; name?: string }[];
  warehouse?: number;
  shippingMethod?: number;
  saleCondition?: number;
  shippingAddress?: string;
  dropPortalCodes?: string[];
};

export const elitCheckoutApi = {
  preview: (body: ElitCheckoutPayload) =>
    api.post<ElitCheckoutPreview>("/providers/ELIT/checkout/preview", body),
  draft: (body: ElitCheckoutPayload & { warehouse: number; background?: boolean }) =>
    api.post<ElitDraftResult>("/providers/ELIT/checkout/draft", body, {
      timeout: body.background ? 30_000 : 180_000,
    }),
  drafts: () => api.get<NodoProviderDraft[]>("/providers/ELIT/drafts"),
  draftById: (id: string) => api.get<NodoProviderDraft>(`/providers/ELIT/drafts/${id}`),
};

// --- New Tree (portal newtree.com.ar) ---
export interface NewTreeCheckoutPreview {
  items: {
    code: string;
    qty: number;
    name: string;
    price: number | null;
    finalPrice: number | null;
    subtotal: number | null;
    error: string | null;
  }[];
  itemCount: number;
  subtotal: number;
  vat: number;
  interest: number;
  discount: number;
  perceptions: number;
  total: number;
  currency: string;
  deliveryAddress: string | null;
  stockOk: boolean;
  note: string;
}

export interface NewTreeDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  total: string | number | null;
  message: string;
}

export type NewTreeCheckoutPayload = {
  items: { code: string; qty: number; name?: string }[];
  deliveryAddress?: string;
  notes?: string;
};

export const newTreeCheckoutApi = {
  preview: (body: NewTreeCheckoutPayload) =>
    api.post<NewTreeCheckoutPreview>("/providers/NEW_TREE/checkout/preview", body),
  draft: (body: NewTreeCheckoutPayload & { background?: boolean }) =>
    api.post<NewTreeDraftResult>("/providers/NEW_TREE/checkout/draft", body, {
      timeout: body.background ? 30_000 : 180_000,
    }),
  drafts: () => api.get<NodoProviderDraft[]>("/providers/NEW_TREE/drafts"),
  draftById: (id: string) => api.get<NodoProviderDraft>(`/providers/NEW_TREE/drafts/${id}`),
};

export interface NewTreeBalance {
  currency: string;
  total: number | null;
  overdue: number | null;
  toExpire: number | null;
}

export interface NewTreeMovement {
  date: string;
  form: string;
  number: string;
  voucher: string;
  dueDate: string;
  currency: string | null;
  debit: number | null;
  credit: number | null;
  documentToken: string | null;
}

export interface NewTreePortalOrder {
  id: string;
  date: string;
  status: string;
  origin: string;
  currency: string | null;
  amount: number | null;
  detailUrl: string | null;
}

export const newTreeAccountApi = {
  account: (opts?: { refresh?: boolean; from?: string; to?: string }) =>
    api.get<{
      profile: { id: string; salesTermsId: string | null; priceListId: string | null };
      range: { from: string; to: string };
      balance: NewTreeBalance;
      movements: NewTreeMovement[];
      invoices: NewTreeMovement[];
      orders: NewTreePortalOrder[];
      drafts: NodoProviderDraft[];
      note: string;
    }>("/providers/NEW_TREE/account", {
      params: {
        ...(opts?.refresh ? { refresh: 1 } : {}),
        ...(opts?.from ? { from: opts.from } : {}),
        ...(opts?.to ? { to: opts.to } : {}),
      },
    }),
};

// --- Solution Box (API interna de solutionbox.com.ar) ---
export interface SolutionBoxCheckoutPreview {
  items: { code: string; qty: number; name: string; price: number; subtotal: number }[];
  paymentConditions: { value: string; label: string }[];
  paymentCondition: string | null;
  paymentLabel: string | null;
  deliveryTypes: { value: string; label: string }[];
  deliveryType: string;
  deliveryLabel: string;
  deliveryAddress: string | null;
  subtotal: number;
  vat: number;
  internalTax: number;
  perceptions: number;
  perceptionLines: { label: string; amount: number }[];
  shippingCost: number;
  total: number;
  totalArs: number | null;
  exchange: number | null;
  currency: string;
  stockOk: boolean;
  note: string;
}

export interface SolutionBoxDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  total: string | number | null;
  message: string;
}

export type SolutionBoxCheckoutPayload = {
  items: { code: string; qty: number; name?: string }[];
  paymentCondition?: string;
  deliveryType?: string;
};

export const solutionBoxCheckoutApi = {
  preview: (body: SolutionBoxCheckoutPayload) =>
    api.post<SolutionBoxCheckoutPreview>("/providers/SOLUTION_BOX/checkout/preview", body),
  draft: (body: SolutionBoxCheckoutPayload & { background?: boolean }) =>
    api.post<SolutionBoxDraftResult>("/providers/SOLUTION_BOX/checkout/draft", body, {
      timeout: body.background ? 30_000 : 180_000,
    }),
  drafts: () => api.get<NodoProviderDraft[]>("/providers/SOLUTION_BOX/drafts"),
  draftById: (id: string) => api.get<NodoProviderDraft>(`/providers/SOLUTION_BOX/drafts/${id}`),
};

export interface SolutionBoxOrder {
  number: string;
  extension: string;
  date: string;
  seller: string;
  paymentCondition: string;
  amount: number | null;
  currency: string | null;
  exchange: number | null;
  invoice: string | null;
  status: string;
  items: {
    code: string;
    /** Descripción, cuando el portal la manda. El listado solo trae el alias. */
    name?: string | null;
    qty: number;
    price: number | null;
    currency: string | null;
  }[];
}

export const solutionBoxAccountApi = {
  account: (opts?: { refresh?: boolean }) =>
    api.get<{
      profile: {
        id: string;
        name: string;
        email: string;
        cuit: string;
        exchange: number | null;
        paymentCondition: string | null;
        deliveryType: string | null;
      };
      orders: SolutionBoxOrder[];
      invoices: SolutionBoxOrder[];
      drafts: NodoProviderDraft[];
      note: string;
    }>("/providers/SOLUTION_BOX/account", { params: opts?.refresh ? { refresh: 1 } : undefined }),
  order: (number: string, ext: string) =>
    api.get<SolutionBoxOrder>(`/providers/SOLUTION_BOX/orders/${encodeURIComponent(number)}/${encodeURIComponent(ext)}`),
};

export interface DistecnaPreviewItem {
  code: string;
  type: string | null;
  qty: number;
  name: string;
  price: number | null;
  currency: string;
  stock: number | null;
  ivaPercent: number | null;
  iiPercent: number | null;
  subtotal: number | null;
  vat: number;
  internals: number;
  priceChanged: boolean;
  stockChanged: boolean;
  error: string | null;
}

export interface DistecnaPaymentTerm {
  id: string;
  code: string;
  name: string;
}

export interface DistecnaAddress {
  id: string;
  name: string;
  street?: string | null;
  number?: string | null;
  floor?: string | null;
  department?: string | null;
  postalCode?: string | null;
  jurisdiction?: string | null;
  country?: string | null;
}

export interface DistecnaCheckoutPreview {
  items: DistecnaPreviewItem[];
  paymentTerm: DistecnaPaymentTerm | null;
  addresses: DistecnaAddress[];
  paymentTermId: string | null;
  deliveryAddressId: string | null;
  subtotal: number;
  vat: number;
  internals: number;
  perceptions: number;
  perceptionLines: { label: string; amount: number }[];
  total: number;
  currency: string;
  stockOk: boolean;
  hasChanges: boolean;
  note: string;
}

export interface DistecnaDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  total: string | number | null;
  message: string;
}

export type DistecnaCheckoutPayload = {
  items: { code: string; qty: number; name?: string; type?: string }[];
  paymentTermId?: string;
  deliveryAddressId?: string;
  notes?: string;
};

export const distecnaCheckoutApi = {
  preview: (body: DistecnaCheckoutPayload) =>
    api.post<DistecnaCheckoutPreview>("/providers/DISTECNA/checkout/preview", body),
  draft: (body: DistecnaCheckoutPayload & { background?: boolean }) =>
    api.post<DistecnaDraftResult>("/providers/DISTECNA/checkout/draft", body, {
      timeout: body.background ? 30_000 : 180_000,
    }),
  drafts: () => api.get<NodoProviderDraft[]>("/providers/DISTECNA/drafts"),
  draftById: (id: string) => api.get<NodoProviderDraft>(`/providers/DISTECNA/drafts/${id}`),
};

export const distecnaAccountApi = {
  account: (opts?: { refresh?: boolean }) =>
    api.get<{
      paymentTerm: DistecnaPaymentTerm | null;
      addresses: DistecnaAddress[];
      drafts: NodoProviderDraft[];
      note: string;
    }>("/providers/DISTECNA/account", { params: opts?.refresh ? { refresh: 1 } : undefined }),
};

export interface PolytechPreviewItem {
  code: string;
  qty: number;
  name: string;
  price: number | null;
  finalPrice: number | null;
  currency: string;
  stock: number | null;
  ivaPercent: number | null;
  subtotal: number | null;
  vat: number;
  priceChanged: boolean;
  stockChanged: boolean;
  error: string | null;
}

export interface PolytechAddress {
  id: string;
  address: string;
  phone: string | null;
}

export interface PolytechCourier {
  id: string;
  name: string;
}

export interface PolytechPerception {
  id: string;
  description: string;
  percent: number;
}

export interface PolytechHistoryOrder {
  id: string;
  bucket: "pending" | "in_process" | "shipped";
  createdAt: string | null;
  total: number | null;
  currency: string | null;
}

export interface PolytechCheckoutPreview {
  items: PolytechPreviewItem[];
  addresses: PolytechAddress[];
  couriers: PolytechCourier[];
  perceptions: PolytechPerception[];
  shippingService: "delivery" | "pickup";
  addressId: string | null;
  courierId: string | null;
  paymentMethod: "mercadopago" | null;
  subtotal: number;
  vat: number;
  perceptionsAmount: number;
  perceptionLines: { label: string; amount: number }[];
  total: number;
  currency: string;
  exchangeRate: number | null;
  stockOk: boolean;
  hasChanges: boolean;
  note: string;
}

export interface PolytechDraftResult {
  id: string;
  status: string;
  orderNumber: string | null;
  webOrderNumber: string | null;
  paymentLabel: string | null;
  deliveryLabel: string | null;
  total: string | number | null;
  mercadopagoUrl?: string | null;
  message: string;
}

export type PolytechCheckoutPayload = {
  items: { code: string; qty: number; name?: string }[];
  shippingService?: "delivery" | "pickup";
  addressId?: string;
  courierId?: string;
  paymentMethod?: "mercadopago";
  notes?: string;
};

export const polytechCheckoutApi = {
  preview: (body: PolytechCheckoutPayload) =>
    api.post<PolytechCheckoutPreview>("/providers/POLYTECH/checkout/preview", body),
  draft: (body: PolytechCheckoutPayload & { background?: boolean }) =>
    api.post<PolytechDraftResult>("/providers/POLYTECH/checkout/draft", body, {
      timeout: body.background ? 30_000 : 180_000,
    }),
  drafts: () => api.get<NodoProviderDraft[]>("/providers/POLYTECH/drafts"),
  draftById: (id: string) => api.get<NodoProviderDraft>(`/providers/POLYTECH/drafts/${id}`),
};

export const polytechAccountApi = {
  account: (opts?: { refresh?: boolean }) =>
    api.get<{
      profile: {
        legalName: string | null;
        userName: string | null;
        email: string | null;
        phone: string | null;
        showsVat: boolean;
      } | null;
      addresses: PolytechAddress[];
      couriers: PolytechCourier[];
      perceptions: PolytechPerception[];
      exchangeRate: number | null;
      orders: PolytechHistoryOrder[];
      drafts: NodoProviderDraft[];
      note: string;
    }>("/providers/POLYTECH/account", { params: opts?.refresh ? { refresh: 1 } : undefined }),
  detail: (query: { stateId?: string; salesOrderId?: string }) =>
    api.get<{
      items: { sku: string; description: string; quantity: number | null; vat: string | null; total: number | null; currency: string | null }[];
    }>("/providers/POLYTECH/orders/detail", { params: query }),
};

// --- Catálogo: producto individual + historial de precio ---
export interface PricePoint {
  price: string | number | null;
  finalPrice: string | number | null;
  currency: string | null;
  capturedAt: string;
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface BrandCount {
  brand: string;
  count: number;
}

/** Armador de PC: productos con ficha técnica de un paso, con las ofertas de la cuenta (ver API_CONTRACT). */
type PcSpecValue = string | number | boolean | string[] | null;
/** Un armado de PC guardado: piezas por id (los precios se buscan al abrirlo), extras y líneas libres. */
export interface PcBuildData {
  parts: Partial<Record<string, {
    contentId: string;
    offer: string | null;
    qty: number;
    /** Lo que se mostraba de la pieza, por si ya no está en el catálogo. */
    snapshot?: { contentId: string; name: string; brand: string | null; image: string | null; compat: Record<string, PcSpecValue>; estimated?: string[] };
  }>>;
  extras: { product: ProductDTO; qty: number }[];
  custom: { id: string; name: string; unitFinalPrice: number; ivaPercent: number; qty: number }[];
  split: "cheap" | "few";
  labor?: boolean;
}
export interface PcBuildSummary {
  id: string;
  title: string;
  clientName: string | null;
  template: boolean;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  mine: boolean;
}
export interface PcBuild extends PcBuildSummary { data: PcBuildData }
export interface PcBuilderSettings { laborName: string | null; laborPrice: number | null; laborIva: number }

export const pcBuilderApi = {
  parts: (step: string) =>
    api.get<{ contentId: string; name: string; brand: string | null; image: string | null; compat: Record<string, PcSpecValue>; estimated?: string[]; offers: ProductDTO[] }[]>("/pc-builder/parts", { params: { step } }),
  builds: () => api.get<PcBuildSummary[]>("/pc-builder/builds"),
  build: (id: string) => api.get<PcBuild>(`/pc-builder/builds/${id}`),
  createBuild: (body: { title: string; clientName?: string | null; template?: boolean; data: PcBuildData }) => api.post<PcBuild>("/pc-builder/builds", body),
  updateBuild: (id: string, body: { title: string; clientName?: string | null; template?: boolean; data: PcBuildData }) => api.put<PcBuild>(`/pc-builder/builds/${id}`, body),
  deleteBuild: (id: string) => api.delete<{ deleted: true }>(`/pc-builder/builds/${id}`),
  settings: () => api.get<PcBuilderSettings>("/pc-builder/settings"),
  saveSettings: (body: Partial<PcBuilderSettings>) => api.put<PcBuilderSettings>("/pc-builder/settings", body),
};

export const catalogApi = {
  /** "Copiar ficha": texto de la ficha enriquecida (tope diario, queda registrado). */
  copyRichText: (provider: Provider, externalId: string) =>
    api.get<{ text: string }>(`/providers/${provider}/products/${encodeURIComponent(externalId)}/rich-text`),
  getProduct: (provider: Provider, externalId: string) =>
    api.get<ProductDTO>(`/providers/${provider}/products/${externalId}`),
  priceHistory: (
    provider: Provider,
    externalId: string,
    opts: { from?: string; to?: string } = {}
  ) =>
    api.get<PricePoint[]>(`/providers/${provider}/products/${externalId}/price-history`, {
      params: {
        ...(opts.from ? { from: opts.from } : {}),
        ...(opts.to ? { to: opts.to } : {}),
      },
    }),
  categories: () => api.get<CategoryCount[]>("/catalog/categories"),
  /** Árbol de NODO con cantidades. `enabled: false` para distribuidores y marcas (ven sus categorías). */
  tree: () => api.get<{ enabled: boolean; nodes: CatalogTreeNode[] }>("/catalog/tree"),
  brands: () => api.get<BrandCount[]>("/catalog/brands"),
  featured: (take = 24, opts: { mixed?: boolean } = {}) =>
    api.get<ProductDTO[]>("/catalog/featured", {
      params: { take, ...(opts.mixed ? { mixed: true } : {}) },
    }),
  /** Alias: bajas de precio (últimos 7 días AR; completa con jornadas previas hasta `take`). */
  priceDrops: (take = 24, opts: { all?: boolean } = {}) =>
    api.get<ProductDTO[]>("/catalog/featured", {
      params: { take, ...(opts.all ? { all: true } : {}) },
    }),
  /** Catálogo de uno o varios distribuidores, sin texto ni marca ni categoría. */
  byProvider: (providers: string[], take = 60, opts: { includeOutOfStock?: boolean } = {}) =>
    api.get<ProductDTO[]>("/catalog/by-provider", {
      params: {
        providers: providers.join(","),
        take,
        ...(opts.includeOutOfStock ? { includeOutOfStock: true } : {}),
      },
    }),
  byCategory: (category: string, take = 60, opts: { includeOutOfStock?: boolean } = {}) =>
    api.get<ProductDTO[]>("/catalog/by-category", {
      params: {
        category,
        take,
        ...(opts.includeOutOfStock ? { includeOutOfStock: true } : {}),
      },
    }),
  byBrand: (brand: string, take = 60, opts: { includeOutOfStock?: boolean; providers?: string[] } = {}) =>
    api.get<ProductDTO[]>("/catalog/by-brand", {
      params: {
        brand,
        take,
        ...(opts.includeOutOfStock ? { includeOutOfStock: true } : {}),
        ...(opts.providers?.length ? { providers: opts.providers.join(",") } : {}),
      },
    }),
  providerDisplay: () => api.get<ProviderDisplay[]>("/catalog/provider-display"),
};

// --- Referencias de precio de venta (locales) ---
export interface RetailSearchHit {
  id: string;
  externalId: number;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  productUrl: string | null;
  imageUrl: string | null;
  categoryName: string | null;
  syncedAt: string;
  score: number;
  store: {
    id: string;
    externalId: number;
    name: string;
    logoUrl: string | null;
  };
}

export interface RetailProductDetail extends RetailSearchHit {
  priceHistory: {
    previousPrice: number | null;
    price: number;
    changedAt: string;
  }[];
}

export interface RetailSearchResponse {
  query: string;
  tokens: string[];
  results: RetailSearchHit[];
  totalMatched?: number;
}

export const retailApi = {
  search: (q: string, take = 60) =>
    api.get<RetailSearchResponse>("/retail/search", { params: { q, take } }),
  getProduct: (id: string) => api.get<RetailProductDetail>(`/retail/products/${id}`),
  triggerIngest: () =>
    api.post<{ started: boolean; reason?: string }>("/admin/retail/ingest"),
  repairPrices: () =>
    api.post<{ storesRepaired: number; productsScaled: number }>("/admin/retail/repair-prices"),
  triggerStoreIngest: (storeId: string) =>
    api.post<{ started: boolean; reason?: string; productsUpserted?: number }>(
      `/admin/retail/stores/${storeId}/ingest`
    ),
  ingestStatus: () =>
    api.get<{
      running: boolean;
      mode: "full" | "batch" | null;
      stores: number;
      products: number;
      lastRun: {
        id: string;
        status: string;
        mode: string;
        startedAt: string;
        finishedAt: string | null;
        storesTotal: number;
        storesDone: number;
        productsUpserted: number;
        currentStoreName: string | null;
        heartbeatAt: string;
        errorMessage: string | null;
      } | null;
    }>("/admin/retail/ingest/status"),
  listStores: () =>
    api.get<
      {
        id: string;
        externalId: number;
        name: string;
        logoUrl: string | null;
        priceDivisor: number;
        syncedAt: string;
        productCount: number;
        neverSynced: boolean;
      }[]
    >("/admin/retail/stores"),
  listStoreProducts: (storeId: string, opts?: { q?: string; page?: number; take?: number }) =>
    api.get<{
      store: {
        id: string;
        name: string;
        logoUrl: string | null;
        priceDivisor: number;
        syncedAt: string;
      };
      page: number;
      take: number;
      total: number;
      products: {
        id: string;
        externalId: number;
        name: string;
        price: number;
        categoryName: string | null;
        imageUrl: string | null;
        productUrl: string | null;
        syncedAt: string;
      }[];
    }>(`/admin/retail/stores/${storeId}/products`, { params: opts }),
};

export interface OwnRetailStoreOption {
  id: string;
  name: string;
  logoUrl: string | null;
  syncedAt: string;
  productCount: number;
}

export interface OwnStoreSettings {
  canEdit: boolean;
  store: OwnRetailStoreOption | null;
}

export interface OwnStoreQuote {
  key: string;
  productId: string;
  name: string;
  price: number;
  currency: string;
  productUrl: string | null;
  imageUrl: string | null;
  syncedAt: string;
  coverage: number;
  confident: boolean;
}

/** Tienda web del comercio (tipo 1), elegida entre los locales ya sincronizados. */
export const ownStoreApi = {
  get: () => api.get<OwnStoreSettings>("/my/own-store"),
  options: () => api.get<OwnRetailStoreOption[]>("/my/own-store/options"),
  set: (retailStoreId: string | null) => api.put<OwnStoreSettings>("/my/own-store", { retailStoreId }),
  quotes: (items: { key: string; name: string }[]) =>
    api.post<{
      store: { id: string; name: string; logoUrl: string | null } | null;
      quotes: OwnStoreQuote[];
    }>("/my/own-store/quotes", { items }),
};

// --- Permisos por módulo del usuario actual ---
export type ModuleKey = "search" | "cart" | "credentials" | "providers" | "brands" | "news" | "diagnostics" | "admin";

export const permissionsApi = {
  mine: () => api.get<ModuleKey[]>("/me/permissions"),
};

// --- Banners (home / buscador) ---
export type BannerSlot =
  | "hero_main" | "hero_side" | "tile_1" | "tile_2" | "tile_3" | "tile_4" | "strip"
  | "mid_wide" | "mid_tall" | "mid_a" | "mid_b" | "mid_c" | "mid_strip";

export interface Banner {
  id: string;
  position: "home" | "search";
  slot?: BannerSlot | null;
  imageUrl: string;
  title: string | null;
  subtitle: string | null;
  linkUrl: string | null;
  order: number;
  active: boolean;
}

export const bannersApi = {
  list: (position?: "home" | "search") => api.get<Banner[]>("/banners", { params: position ? { position } : undefined }),
};

export type BrandPreset = "violet" | "gamer_red" | "ocean" | "emerald";

export interface PlatformSettings {
  id: string;
  brandPreset: BrandPreset;
}

export const platformApi = {
  settings: () => api.get<PlatformSettings>("/platform/settings"),
};

// --- Panel de superadmin ---
export type UserRole = "ROLE_USER" | "ROLE_ADMIN" | "ROLE_BRAND";

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  active: boolean;
  endDate: string | null;
  /** Le regeneraron la contraseña y todavía no completó la cuenta. */
  mustSetupAccount?: boolean;
  createdAt: string;
  updatedAt?: string;
  tenantId?: string | null;
  tenantName?: string | null;
  brandId?: string | null;
  brand?: { id: string; name: string; slug: string } | null;
  providers?: string[];
  brandAccesses?: { brandId: string; brandName: string; brandSlug: string; status: string }[];
}

export interface ProviderDisplay {
  provider: Provider;
  /** Nombre para mostrar (los proveedores por lista no están en PROVIDER_LABELS). */
  name?: string;
  visible: boolean;
  logoUrl: string | null;
  textColor: string | null;
  /** Solo en Administración: con `visible: false`, organizaciones que igual lo ven. */
  allowedTenantIds?: string[];
}

export interface BrandDisplay {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  textColor: string | null;
  visible: boolean;
}

/** Sesión de otro usuario emitida para el superadmin. */
export interface ImpersonationSession {
  token: string;
  user: {
    id: string;
    username: string;
    email: string;
    role: UserRole;
    active: boolean;
    brandId?: string;
  };
}

export const adminApi = {
  // Los miembros de una organización se crean desde `tenantsApi`; acá solo se
  // edita la cuenta. Omitir `password` en el reseteo hace que la plataforma
  // genere una y la devuelva en `generatedPassword` (única vez que se ve).
  listUsers: () => api.get<AdminUser[]>("/admin/users"),
  updateUser: (userId: string, data: { username?: string; email?: string }) =>
    api.put<{ id: string; username: string; email: string; role: UserRole }>(`/admin/users/${userId}`, data),
  /** `requireSetup=false`: entra directo con esa contraseña, sin "completar cuenta". */
  resetPassword: (userId: string, password?: string, requireSetup = true) =>
    api.put<{ id: string; generatedPassword?: string; mustSetupAccount?: boolean }>(`/admin/users/${userId}/password`, { password, requireSetup }),
  setAccountSetupRequired: (userId: string, required: boolean) =>
    api.put<{ id: string; mustSetupAccount: boolean }>(`/admin/users/${userId}/account-setup`, { required }),
  impersonate: (userId: string) =>
    api.post<ImpersonationSession>(`/admin/users/${userId}/impersonate`, {}),
  setSuperadmin: (userId: string, superadmin: boolean) =>
    api.put<{ id: string; role: UserRole }>(`/admin/users/${userId}/superadmin`, { superadmin }),
  updateActiveStatus: (userId: string, active: boolean) =>
    api.put(`/admin/users/${userId}/active-status`, { active }),
  updateEndDate: (userId: string, endDate: string | null) =>
    api.put(`/admin/users/${userId}/end-date`, { endDate }),
  deleteUser: (userId: string) => api.delete(`/admin/users/${userId}`),

  listProviderDisplay: () => api.get<ProviderDisplay[]>("/admin/providers/display"),
  updateProviderDisplay: (provider: Provider, data: Partial<Pick<ProviderDisplay, "visible" | "logoUrl" | "textColor" | "allowedTenantIds">>) =>
    api.put<ProviderDisplay>(`/admin/providers/${provider}/display`, data),

  listBrandDisplay: () => api.get<BrandDisplay[]>("/admin/brands/display"),
  updateBrandDisplay: (brandId: string, data: Partial<Pick<BrandDisplay, "visible" | "logoUrl" | "textColor">>) =>
    api.put<BrandDisplay>(`/admin/brands/${brandId}/display`, data),

  listBanners: () => api.get<Banner[]>("/admin/banners"),
  createBanner: (data: Omit<Banner, "id" | "active"> & { active?: boolean }) => api.post<Banner>("/admin/banners", data),
  updateBanner: (id: string, data: Partial<Omit<Banner, "id">>) => api.put<Banner>(`/admin/banners/${id}`, data),
  deleteBanner: (id: string) => api.delete(`/admin/banners/${id}`),

  getPlatformSettings: () => api.get<PlatformSettings>("/admin/platform/settings"),
  updatePlatformSettings: (brandPreset: BrandPreset) =>
    api.put<PlatformSettings>("/admin/platform/settings", { brandPreset }),
};

export type CatalogAliasKind = "BRAND" | "CATEGORY" | "SUBCATEGORY";
export type CatalogMatchKind = "EAN" | "PART_NUMBER";

export interface CatalogEnrichmentOverview {
  termCount: number;
  aliasCount: number;
  overrideCount: number;
  productCount: number;
  incompleteCount: number;
  aiConfigured: boolean;
}

export interface CatalogRawValueStat {
  kind: CatalogAliasKind;
  provider: string | null;
  rawKey: string;
  count: number;
  sampleNames: string[];
  looksLikeCode: boolean;
}

export interface CatalogBoardRow {
  id: string;
  provider: string;
  rawKey: string;
  count: number;
  sampleNames: string[];
  looksLikeCode: boolean;
  termId: string | null;
  termLabel: string | null;
  visible: boolean;
  parentId: string | null;
  parentLabel: string | null;
  linked: { provider: string; rawKey: string; count: number }[];
}

export interface CatalogTermCard {
  id: string;
  label: string;
  kind: CatalogAliasKind;
  visible: boolean;
  inMenu?: boolean;
  parentId: string | null;
  parentLabel: string | null;
  members: { provider: string; rawKey: string; count: number }[];
  productCount: number;
}

export interface CatalogBoard {
  kind: CatalogAliasKind;
  rows: CatalogBoardRow[];
  terms: CatalogTermCard[];
  stats: {
    rawCount: number;
    linkedCount: number;
    termCount: number;
    groupCount?: number;
    hiddenCount: number;
  };
}

export interface CatalogTerm {
  id: string;
  kind: CatalogAliasKind;
  label: string;
  parentId: string | null;
  visible: boolean;
  inMenu?: boolean;
  parent?: { id: string; label: string; kind: CatalogAliasKind } | null;
  children?: { id: string; label: string; kind: CatalogAliasKind }[];
  _count?: { aliases: number };
}

export interface CatalogIncompleteProduct {
  provider: string;
  externalId: string;
  name: string;
  brand: string | null;
  category: string | null;
  subcategory: string | null;
  displayBrand: string | null;
  displayCategory: string | null;
  displaySubcategory: string | null;
  missingBrand: boolean;
  missingCategory: boolean;
  missingSubcategory: boolean;
  sku: string | null;
  partNumber: string | null;
  ean: string | null;
}

export interface CatalogPreviewProduct {
  provider: string;
  externalId: string;
  name: string;
  brand: string | null;
  category: string | null;
  subcategory: string | null;
  sku: string | null;
  partNumber: string | null;
}

export interface CatalogMergeCluster {
  label: string;
  confidence?: string;
  reason?: string;
  members: { provider: string; rawKey: string; count: number }[];
}

export interface BrandSuggestion {
  brand: string;
  normalized: string;
  count: number;
  score: number;
  known: boolean;
  externalIds: string[];
  sampleNames: string[];
  aiConfirmed: boolean | null;
}

export interface BrandSuggestionsResponse {
  providers: { provider: string; missingCount: number; usedAi: boolean; suggestions: BrandSuggestion[] }[];
  totalMissing: number;
}

export const catalogEnrichmentApi = {
  overview: () => api.get<CatalogEnrichmentOverview>("/admin/catalog-enrichment/overview"),
  board: (kind: CatalogAliasKind) =>
    api.get<CatalogBoard>("/admin/catalog-enrichment/board", { params: { kind } }),
  purgeAirCodes: () =>
    api.post<{ productsCleared: number; aliasesDeleted: number; termsDeleted: number }>(
      "/admin/catalog-enrichment/purge-air-codes"
    ),
  repairInvidEncoding: () =>
    api.post<{
      productsUpdated: number;
      aliasesUpdated: number;
      aliasesDeleted: number;
      termsUpdated: number;
    }>("/admin/catalog-enrichment/repair-invid-encoding"),
  terms: (kind?: CatalogAliasKind) =>
    api.get<CatalogTerm[]>("/admin/catalog-enrichment/terms", { params: kind ? { kind } : {} }),
  createTerm: (data: {
    kind: CatalogAliasKind;
    label: string;
    parentId?: string | null;
    visible?: boolean;
    inMenu?: boolean;
  }) => api.post<CatalogTerm>("/admin/catalog-enrichment/terms", data),
  updateTerm: (
    id: string,
    data: { label?: string; parentId?: string | null; visible?: boolean; inMenu?: boolean }
  ) => api.patch<CatalogTerm>(`/admin/catalog-enrichment/terms/${id}`, data),
  deleteTerm: (id: string, force?: boolean) =>
    api.delete(`/admin/catalog-enrichment/terms/${id}`, { params: force ? { force: "1" } : {} }),
  link: (data: {
    kind: CatalogAliasKind;
    items: { provider: string; rawKey: string }[];
    label?: string;
    termId?: string;
    source?: "MANUAL" | "AUTO" | "AI";
  }) =>
    api.post<{ term: { id: string; label: string }; items: { provider: string; rawKey: string }[] }>(
      "/admin/catalog-enrichment/link",
      data
    ),
  move: (data: {
    kind: CatalogAliasKind;
    from: { provider: string; rawKey: string };
    toTermId?: string;
    toLabel?: string;
    deleteEmptySourceTerm?: boolean;
  }) => api.post<{ moved: number }>("/admin/catalog-enrichment/move", data),
  visibility: (data: {
    kind: CatalogAliasKind;
    provider: string;
    rawKey: string;
    visible: boolean;
  }) => api.post("/admin/catalog-enrichment/visibility", data),
  aiAutoComplete: (data: { provider: string; externalIds?: string[] }) =>
    api.post<{ completed: number; considered: number; usedAi: boolean }>("/admin/catalog-enrichment/ai/auto-complete", data),
  incomplete: (params?: { limit?: number; offset?: number; q?: string; provider?: string }) =>
    api.get<{ items: CatalogIncompleteProduct[]; total: number; limit: number; offset: number; byProvider?: { provider: string; count: number }[] }>(
      "/admin/catalog-enrichment/incomplete",
      { params }
    ),
  assignProduct: (data: {
    provider: string;
    externalId: string;
    displayBrand?: string | null;
    displayCategory?: string | null;
    displaySubcategory?: string | null;
    source?: "MANUAL" | "AUTO" | "AI";
  }) => api.post("/admin/catalog-enrichment/products/assign", data),
  preview: (params: {
    kind: CatalogAliasKind;
    rawKey?: string;
    termId?: string;
    provider?: string;
    limit?: number;
  }) => api.get<CatalogPreviewProduct[]>("/admin/catalog-enrichment/preview", { params }),
  aiSuggestMerges: (kind: CatalogAliasKind, opts?: { excludeKeys?: string[]; offset?: number }) =>
    api.post<{
      clusters: CatalogMergeCluster[];
      usedAi: boolean;
      kind: CatalogAliasKind;
      total: number;
      offset: number;
      hasMore: boolean;
      unlinkedCount: number;
    }>("/admin/catalog-enrichment/ai/suggest-merges", { excludeKeys: opts?.excludeKeys ?? [] }, {
      params: { kind, offset: opts?.offset ?? 0 },
    }),
  brandSuggestions: (params?: { provider?: string; ai?: boolean }) =>
    api.get<BrandSuggestionsResponse>("/admin/catalog-enrichment/brand-suggestions", {
      params: { provider: params?.provider || undefined, ai: params?.ai ? "1" : undefined },
    }),
  applyBrandSuggestion: (data: { provider: string; brand: string; externalIds?: string[]; source?: "MANUAL" | "AUTO" | "AI" }) =>
    api.post<{ brand: string; termId?: string; updated: number }>("/admin/catalog-enrichment/brand-suggestions/apply", data),
  aiProductHints: (items: { provider: string; externalId: string }[]) =>
    api.post<{
      usedAi: boolean;
      items: { provider: string; externalId: string; displayBrand: string | null; displayCategory: string | null; displaySubcategory: string | null; source: string }[];
    }>("/admin/catalog-enrichment/ai/product-hints", { items }),
  aiProductHint: (provider: string, externalId: string) =>
    api.get<{
      displayBrand: string | null;
      displayCategory: string | null;
      displaySubcategory: string | null;
      reasoning: string;
      source: string;
    }>("/admin/catalog-enrichment/ai/product-hint", { params: { provider, externalId } }),
  saveOpenAi: (apiKey: string) =>
    api.put<{ hasOpenAiKey: boolean }>("/admin/catalog-enrichment/openai", { apiKey }),
  clearOpenAi: () => api.delete<{ hasOpenAiKey: boolean }>("/admin/catalog-enrichment/openai"),
};

/** Marca/categoría visible con fallback al valor crudo del proveedor. */
export function productDisplayBrand(p: Pick<ProductDTO, "displayBrand" | "brand">) {
  return p.displayBrand ?? p.brand ?? null;
}

export interface CatalogTreeNode {
  code: string;
  label: string;
  parent: string | null;
  order: number;
  count: number;
}

export function productDisplayCategory(p: Pick<ProductDTO, "displayCategory" | "category">) {
  return p.displayCategory ?? p.category ?? null;
}

export function productDisplaySubcategory(p: Pick<ProductDTO, "displaySubcategory" | "subcategory">) {
  return p.displaySubcategory ?? p.subcategory ?? null;
}

export interface ImageSyncRun {
  id: string;
  status: "RUNNING" | "OK" | "ERROR" | "CANCELLED" | string;
  kind: string;
  source: "manual" | "cron" | string;
  provider: string | null;
  batchSize: number;
  once: boolean;
  maxItems: number | null;
  missingTotal: number;
  processed: number;
  updated: number;
  skipped: number;
  failed: number;
  lastQuery: string | null;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
  heartbeatAt: string;
}

export interface ImageSyncStatus {
  hasSerperKey: boolean;
  cronEnabled: boolean;
  cronHourHint: string;
  cronLimit: number;
  missing: number;
  pending: number;
  pendingVisible: number;
  pendingDeferred: number;
  filled: number;
  /** Fallidos + sin resultado reintentables. */
  problems: number;
  running: boolean;
  byProvider: { provider: string; missing: number; total: number }[];
  lastRun: ImageSyncRun | null;
}

export interface ImageSyncMissingItem {
  id: string;
  provider: string;
  externalId: string;
  name: string;
  brand: string | null;
  sku: string | null;
  ean: string | null;
  partNumber: string | null;
  query: string;
  inCatalog: boolean;
}

export interface ImageSyncFill {
  id: string;
  runId: string | null;
  productId: string;
  provider: string;
  externalId: string;
  name: string;
  brand: string | null;
  query: string;
  imageUrl: string | null;
  source: string;
  status: "filled" | "skipped" | "failed" | string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SerperImageHit {
  imageUrl: string;
  thumbnailUrl: string | null;
  title: string | null;
  source: string | null;
}

export interface PlatformContentRunStats {
  phase?: string;
  page?: number;
  totalPages?: number;
  read?: number;
  sourceTotal?: number;
  sourceMatched?: number;
  sourceUnmatched?: number;
  sourceWithoutCodes?: number;
  links?: number;
  catalogRows?: number;
  byKind?: Record<"SUPPLIER_CODE", number>;
  byProvider?: Record<string, number>;
  ambiguous?: number;
  unknownSuppliers?: Record<string, number>;
  withImages?: number;
  withDescription?: number;
  withSpecs?: number;
  unmatchedSample?: string[];
}

export interface PlatformContentRun {
  id: string;
  source: string;
  mode: "PREVIEW" | "APPLY";
  status: "RUNNING" | "OK" | "ERROR";
  stats: PlatformContentRunStats | null;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface PlatformContentStatus {
  configured: boolean;
  running: boolean;
  contents: number;
  links: number;
  runs: PlatformContentRun[];
}

/** Fichas enriquecidas desde AcuStock. Solo superadmin. */
export const platformContentApi = {
  status: () => api.get<PlatformContentStatus>("/admin/platform-content/status"),
  preview: () => api.post<{ started: boolean; runId: string }>("/admin/platform-content/acustock/preview", {}),
  apply: () => api.post<{ started: boolean; runId: string }>("/admin/platform-content/acustock/apply", {}),
};

export const imageSyncApi = {
  status: () => api.get<ImageSyncStatus>("/admin/images/status"),
  missing: (params?: { take?: number; provider?: string }) =>
    api.get<{ items: ImageSyncMissingItem[] }>("/admin/images/missing", { params }),
  history: (params?: { page?: number; take?: number; status?: string; provider?: string; q?: string }) =>
    api.get<{ total: number; page: number; take: number; items: ImageSyncFill[] }>("/admin/images/history", { params }),
  saveSerper: (apiKey: string) => api.put<{ hasSerperKey: boolean }>("/admin/images/serper", { apiKey }),
  clearSerper: () => api.delete<{ hasSerperKey: boolean }>("/admin/images/serper"),
  setCron: (enabled: boolean) => api.put<{ cronEnabled: boolean }>("/admin/images/cron", { enabled }),
  firstPhoto: (data?: { provider?: string; batchSize?: number; once?: boolean }) =>
    api.post<{ started: boolean; reason?: string }>("/admin/images/first-photo", data ?? {}),
  stop: () => api.post<{ stopped: boolean }>("/admin/images/first-photo/stop", {}),
  serperSearch: (productId: string, query?: string) =>
    api.post<{ query: string; images: SerperImageHit[] }>(
      `/admin/images/products/${productId}/serper-search`,
      query ? { query } : {}
    ),
  setImage: (productId: string, imageUrl: string, source: "serper_pick" | "upload" | "serper" = "serper_pick") =>
    api.put<ImageSyncFill>(`/admin/images/products/${productId}/image`, { imageUrl, source }),
};

// --- Organizaciones (multi-tenant) ---
// Ver docs/ARQUITECTURA_TENANTS.md. `tenantRole` es el alcance dentro de la
// organización; `platformRole` es el nivel de acceso a Nodo.

export type TenantType = "RETAILER" | "DISTRIBUTOR" | "BRAND";

export type TenantRole =
  | "OWNER"
  | "ADMIN"
  | "BUYER"
  | "SELLER"
  | "PRODUCT_MANAGER"
  | "MARKETING"
  | "COMMERCIAL"
  | "VIEWER";

export type TenantLinkStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REVOKED" | "LIST_CONNECTED";

export const TENANT_TYPE_LABELS: Record<TenantType, string> = {
  RETAILER: "Comercio",
  DISTRIBUTOR: "Distribuidor",
  BRAND: "Marca",
};

export const TENANT_ROLE_LABELS: Record<TenantRole, string> = {
  OWNER: "Dueño",
  ADMIN: "Administrador",
  BUYER: "Comprador",
  SELLER: "Vendedor",
  PRODUCT_MANAGER: "Product Manager",
  MARKETING: "Marketing",
  COMMERCIAL: "Comercial",
  VIEWER: "Solo lectura",
};

export const TENANT_ROLES_BY_TYPE: Record<TenantType, TenantRole[]> = {
  RETAILER: ["OWNER", "ADMIN", "BUYER", "SELLER", "VIEWER"],
  DISTRIBUTOR: ["OWNER", "ADMIN", "SELLER", "PRODUCT_MANAGER", "VIEWER"],
  BRAND: ["OWNER", "ADMIN", "MARKETING", "COMMERCIAL", "VIEWER"],
};

/** Roles que pueden vaciar el catálogo de la organización. */
export const TENANT_ROLES_CAN_PURGE_CATALOG: TenantRole[] = ["OWNER", "ADMIN"];

export const TENANT_ROLES_CAN_MANAGE_TEAM: TenantRole[] = ["OWNER", "ADMIN"];

export const TENANT_LINK_STATUS_LABELS: Record<TenantLinkStatus, string> = {
  PENDING: "Pendiente",
  ACTIVE: "Activo",
  SUSPENDED: "Suspendido",
  REVOKED: "Revocado",
  LIST_CONNECTED: "Conectado por lista",
};

export interface TenantMember {
  membershipId: string;
  tenantRole: TenantRole;
  title: string | null;
  membershipActive: boolean;
  userId: string;
  username: string;
  email: string;
  platformRole: UserRole;
  active: boolean;
  endDate: string | null;
  /** Le regeneraron la contraseña y todavía no completó la cuenta. */
  mustSetupAccount?: boolean;
  managedBrands?: string[];
}

export interface TenantAccessCode {
  id: string;
  code: string;
  label: string | null;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  revoked: boolean;
  createdAt: string;
}

export interface TenantLinkView {
  linkId: string;
  status: TenantLinkStatus;
  discountPercent: string | number | null;
  notes: string | null;
  accountManager: { id: string; username: string; email: string } | null;
  tenant: { id: string; name: string; type: TenantType } | undefined;
}

export interface TenantNode {
  id: string;
  name: string;
  type: TenantType;
  providerKey: Provider | null;
  brand: { id: string; name: string } | null;
  contactEmail: string | null;
  contactPhone: string | null;
  notes: string | null;
  advertisingEnabled: boolean;
  /** Organización espejo: mira el catálogo con el id de esta otra (Administración → Comercio de Pruebas). */
  mirrorsCommercialFromId?: string | null;
  active: boolean;
  createdAt: string;
  members: TenantMember[];
  accessCodes: TenantAccessCode[];
  suppliers: TenantLinkView[];
  clients: TenantLinkView[];
}

export interface TenantTree {
  tenants: TenantNode[];
  unassignedUsers: Pick<AdminUser, "id" | "username" | "email" | "role" | "active" | "endDate" | "mustSetupAccount">[];
}

export interface TenantUserRelations {
  organizations: {
    membershipId: string;
    role: TenantRole;
    title: string | null;
    active: boolean;
    tenant: { id: string; name: string; type: TenantType };
    colleagues: TenantMember[];
    suppliers: TenantLinkView[];
    clients: TenantLinkView[];
  }[];
  assignedAccounts: {
    linkId: string;
    status: TenantLinkStatus;
    discountPercent: string | number | null;
    client: { id: string; name: string; type: TenantType };
    supplier: { id: string; name: string; type: TenantType };
  }[];
}

// --- Permisos por organización ---
/** Clave de permiso (catálogo en packages/shared/src/permissions.ts). */
export type PermissionKey = string;
/** `true`/`false` fija el valor; `null` vuelve a heredar. */
export type PermissionChanges = Record<PermissionKey, boolean | null>;

export interface PermissionDefinition {
  key: PermissionKey;
  group: string;
  label: string;
  description: string;
}

export interface PermissionMember {
  membershipId: string;
  userId: string;
  username: string;
  email: string;
  title: string | null;
  role: TenantRole;
  overrides: Record<PermissionKey, boolean>;
  effective: PermissionKey[];
}

export interface PermissionMatrix {
  type: TenantType;
  roles: TenantRole[];
  groups: Record<string, string>;
  permissions: PermissionDefinition[];
  defaults: Partial<Record<TenantRole, Record<PermissionKey, boolean>>>;
  roleOverrides: Partial<Record<TenantRole, Record<PermissionKey, boolean>>>;
  members: PermissionMember[];
  /** Solo el dueño (o el superadmin) cambia permisos. */
  canEdit: boolean;
}

/** Superadmin: alta de un comercio completo (plan elegido + dueño + demo + recorrido guiado). */
export const adminOnboardingApi = {
  createRetailer: (data: {
    name: string;
    contactEmail?: string;
    contactPhone?: string;
    ownerUsername: string;
    ownerEmail: string;
    ownerPassword?: string;
    plan?: TenantPlan;
    billing?: "ACTIVE" | "TRIAL" | "COURTESY";
    firstBillingAt?: string;
    courtesyUntil?: string | null;
    courtesyReason?: string;
  }) =>
    api.post<{
      tenant: { id: string; name: string; type: TenantType; plan: string };
      owner: { id: string; username: string; email: string };
      generatedPassword?: string;
    }>("/admin/onboarding/retailers", data),
};

export const tenantsApi = {
  tree: () => api.get<TenantTree>("/admin/tenants"),
  permissions: (tenantId: string) => api.get<PermissionMatrix>(`/admin/tenants/${tenantId}/permissions`),
  setRolePermissions: (tenantId: string, role: TenantRole, changes: PermissionChanges) =>
    api.put<PermissionMatrix>(`/admin/tenants/${tenantId}/roles/${role}/permissions`, { changes }),
  setMemberPermissions: (tenantId: string, membershipId: string, changes: PermissionChanges) =>
    api.put<PermissionMatrix>(`/admin/tenants/${tenantId}/members/${membershipId}/permissions`, { changes }),
  userRelations: (userId: string) => api.get<TenantUserRelations>(`/admin/tenants/users/${userId}/relations`),

  create: (data: {
    name: string;
    type: TenantType;
    providerKey?: Provider;
    brandId?: string;
    contactEmail?: string;
    contactPhone?: string;
    notes?: string;
    advertisingEnabled?: boolean;
  }) => api.post<TenantNode>("/admin/tenants", data),
  update: (
    id: string,
    data: Partial<{
      name: string;
      providerKey: Provider | null;
      brandId: string | null;
      contactEmail: string | null;
      contactPhone: string | null;
      notes: string | null;
      advertisingEnabled: boolean;
      active: boolean;
      listUpdateDays: number | null;
    }>
  ) => api.put<TenantNode>(`/admin/tenants/${id}`, data),
  remove: (id: string) => api.delete(`/admin/tenants/${id}`),

  addMember: (tenantId: string, data: { userId: string; role: TenantRole; title?: string }) =>
    api.post<TenantMember>(`/admin/tenants/${tenantId}/members`, data),
  createMemberUser: (
    tenantId: string,
    data: { username: string; email: string; password?: string; role: TenantRole; title?: string }
  ) => api.post<TenantMember & { generatedPassword?: string }>(`/admin/tenants/${tenantId}/members/new-user`, data),
  updateMember: (membershipId: string, data: Partial<{ role: TenantRole; title: string | null; active: boolean }>) =>
    api.put<TenantMember>(`/admin/tenants/members/${membershipId}`, data),
  removeMember: (membershipId: string) => api.delete(`/admin/tenants/members/${membershipId}`),
  setManagedBrands: (membershipId: string, brandNames: string[]) =>
    api.put(`/admin/tenants/members/${membershipId}/managed-brands`, { brandNames }),

  upsertLink: (data: {
    clientTenantId: string;
    supplierTenantId: string;
    accountManagerId?: string | null;
    status?: TenantLinkStatus;
    discountPercent?: number | null;
    notes?: string | null;
  }) => api.put("/admin/tenants/links", data),
  deleteLink: (linkId: string) => api.delete(`/admin/tenants/links/${linkId}`),

  createAccessCode: (tenantId: string, data: { label?: string; maxUses?: number; expiresInDays?: number }) =>
    api.post<TenantAccessCode>(`/admin/tenants/${tenantId}/access-codes`, data),
  revokeAccessCode: (codeId: string) => api.delete(`/admin/tenants/access-codes/${codeId}`),
};

export type BrandActionKind = "PURCHASE_QTY" | "PURCHASE_AMOUNT" | "REBATE";
export type BrandActionStatus = "DRAFT" | "ACTIVE" | "ENDED" | "CANCELLED";
export type BrandActionRewardKind = "NONE" | "FLAT" | "PER_UNIT";
export type BrandActionScopeKind = "DISTRIBUTOR" | "RETAILER" | "PRODUCT";
export type OrgNotificationKind = "BRAND_ACTION" | "BRAND_LANDING" | "DISTRIBUTOR_NOTE" | "SYSTEM" | "NEWS";

export interface BrandActionProgress {
  current: number;
  target: number | null;
  ratio: number;
  met: boolean;
}

export interface BrandActionScope {
  kind: BrandActionScopeKind;
  refId: string;
}

export interface BrandAction {
  id: string;
  kind: BrandActionKind;
  status: BrandActionStatus;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  targetQty: number | null;
  targetAmountUsd: number | null;
  rewardKind: BrandActionRewardKind;
  rewardUsd: number | null;
  notifyRetailers: boolean;
  scopes: BrandActionScope[];
  progress: BrandActionProgress;
}

export type UpsertBrandAction = Omit<BrandAction, "id" | "progress" | "status"> & {
  status?: BrandActionStatus;
};

export interface BrandLanding {
  name: string;
  publicKey: string;
  publicPath: string;
  published: boolean;
  /** El link público permite que un comercio o distro se vincule. */
  allowPublicLink: boolean;
  headline: string | null;
  about: string | null;
  logoUrl: string | null;
  heroUrl: string | null;
  websiteUrl: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  blocks: { type?: string; title?: string; body?: string; url?: string }[] | unknown;
  html: string | null;
  primaryColor: string | null;
  backgroundColor: string | null;
  textColor: string | null;
  fontFamily: string | null;
}

export interface PublicBrandProduct {
  name: string;
  imageUrl: string | null;
}

export interface PublicBrandAction {
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
}

export interface PublicBrandNews {
  id: string;
  publicKey: string;
  title: string;
  excerpt: string;
  coverUrl: string | null;
  publishedAt: string | null;
}

export interface PublicBrandFile {
  title: string;
  description: string | null;
  type?: string | null;
  /** Enlace de descarga si la marca lo habilitó en el link público. */
  fileUrl?: string | null;
  contentUrl?: string | null;
  /** Solo para comercios vinculados. */
  restricted?: boolean;
}

export interface PublicBrandLanding {
  publicKey: string;
  name: string;
  /** Se puede pedir vincularse desde este link. */
  allowLink?: boolean;
  launches?: BrandLaunch[];
  events?: BrandUpcomingEvent[];
  headline: string | null;
  about: string | null;
  logoUrl: string | null;
  heroUrl: string | null;
  primaryColor?: string | null;
  websiteUrl: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  blocks: { type?: string; title?: string; body?: string; url?: string }[] | unknown;
  htmlDocument?: string;
  htmlSlots?: string[];
  products?: PublicBrandProduct[];
  actions?: PublicBrandAction[];
  news?: PublicBrandNews[];
  materials?: PublicBrandFile[];
  trainings?: PublicBrandFile[];
}

export type BrandSignalLight = "GREEN" | "YELLOW" | "RED" | "BLUE" | "GRAY";

export interface BrandSkuSignal {
  id: string;
  provider: string;
  providerName: string;
  externalId: string;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  light: BrandSignalLight;
  suggestedPrice: number | null;
  qtyEstimate: number | null;
  incomingAt: string | null;
  notes: string | null;
}

export interface BrandCatalogProduct {
  provider: string;
  providerName: string;
  externalId: string;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  selected: boolean;
}

export interface BrandResource {
  id: string;
  kind: "MATERIAL" | "TRAINING";
  type: string;
  title: string;
  description: string | null;
  fileUrl: string | null;
  contentUrl: string | null;
  /** Se descarga desde el link público (si no, solo vinculados). */
  isPublic?: boolean;
  createdAt: string;
}

export interface BrandModuleState {
  ready: boolean;
  count: number;
}

export type BrandModuleId = "space" | "products" | "actions" | "materials" | "trainings" | "contact";

export interface BrandPresence {
  pending: boolean;
  readyCount: number;
  total: number;
  modules: Record<BrandModuleId, BrandModuleState>;
}

export interface BrandHubHtmlPart {
  type: "html" | "slot";
  html?: string;
  name?: string;
}

export interface BrandHub {
  linkId: string;
  tenantId: string;
  name: string;
  status: TenantLinkStatus;
  connectedAt: string;
  presence: BrandPresence;
  theme: {
    primaryColor: string | null;
    backgroundColor: string | null;
    textColor: string | null;
    fontFamily: string | null;
    logoUrl: string | null;
    heroUrl: string | null;
    headline: string | null;
    about: string | null;
  };
  contact: {
    websiteUrl: string | null;
    supportEmail: string | null;
    supportPhone: string | null;
  };
  htmlDocument: string;
  htmlSlots: string[];
  htmlParts: BrandHubHtmlPart[];
  actions: BrandAction[];
  /** Semáforo por distribuidor de los productos de la marca. */
  availability: BrandAvailabilityItem[];
  launches: BrandLaunch[];
  events: BrandUpcomingEvent[];
  stockMode: "AUTO" | "MANUAL";
  materials: BrandResource[];
  trainings: BrandResource[];
  news: { id: string; publicKey: string; title: string; excerpt: string; kind: string; coverUrl: string | null; isPublic: boolean; publishedAt: string | null }[];
}

export interface BrandAccounts {
  retailers: { linkId: string; tenantId: string; name: string; status: TenantLinkStatus }[];
  linkedDistributors: { linkId: string; tenantId: string; name: string; status: TenantLinkStatus }[];
  distributors: { id: string; name: string; providerKey: string | null }[];
}

export interface RetailerBrandView {
  linkId: string;
  tenantId: string;
  name: string;
  status: TenantLinkStatus;
  connectedAt: string;
  landing: {
    publicKey: string;
    published: boolean;
    headline: string | null;
    about: string | null;
    logoUrl: string | null;
    primaryColor?: string | null;
  } | null;
  signalCount: number;
  unreadNotices: number;
  presence: BrandPresence;
  actions: BrandAction[];
}

export interface OrgNotice {
  id: string;
  kind: OrgNotificationKind;
  title: string;
  body: string;
  actionId: string | null;
  landingKey: string | null;
  readAt: string | null;
  createdAt: string;
  fromTenant: { id: string; name: string; type: TenantType } | null;
}

// --- Marcas: productos y semáforo por distribuidor ---
// Diseño: docs/superpowers/specs/2026-09-29-marcas-semaforo-design.md
export type BrandStockLevel = "NONE" | "LOW" | "MEDIUM" | "HIGH";
export type BrandItemState = "INCOMING" | "DISCONTINUED";
export type BrandSemaphoreStatus = BrandStockLevel | BrandItemState | "UNKNOWN";

export interface BrandStockSettings {
  mode: "AUTO" | "MANUAL";
  lowBelow: number;
  highFrom: number;
  brandSeesExact: boolean;
  publicStock: boolean;
}

export interface BrandAvailabilityDistributor {
  provider: string;
  label: string;
  status: BrandSemaphoreStatus;
  /** Solo para la marca que eligió ver el stock exacto. */
  stock?: number | null;
  /** Para un comercio: es uno de sus distribuidores. */
  yours?: boolean;
  linkId?: string;
  manualLevel?: BrandStockLevel | null;
}

export interface BrandAvailabilityItem {
  id: string;
  name: string;
  imageUrl: string | null;
  partNumber: string | null;
  ean: string | null;
  referencePrice: number | null;
  currency: string;
  state: BrandItemState | null;
  incomingAt: string | null;
  notes: string | null;
  /** Catálogo importado por la marca. */
  category?: string | null;
  groupName?: string | null;
  isNew?: boolean;
  details?: BrandItemDetails | null;
  distributors: BrandAvailabilityDistributor[];
}

/** Ficha de un producto de la marca. */
export interface BrandItemDetails {
  description?: string | null;
  specs?: string[];
  technical?: { label: string; value: string }[];
  officialUrl?: string | null;
  sheetUrl?: string | null;
  videoId?: string | null;
}

/** Un producto del catálogo que importa la marca (se identifica por código de fábrica). */
export interface BrandImportItem {
  partNumber: string;
  name: string;
  category?: string | null;
  group?: string | null;
  isNew?: boolean;
  incomingAt?: string | null;
  details?: BrandItemDetails;
}

export interface BrandItemsView {
  settings: BrandStockSettings;
  canWrite: boolean;
  items: BrandAvailabilityItem[];
}

export interface BrandSuggestedItem {
  name: string;
  ean: string | null;
  partNumber: string | null;
  imageUrl: string | null;
  skus: { provider: string; externalId: string; name: string; label: string }[];
}

export const brandItemsApi = {
  list: () => api.get<BrandItemsView>("/my/brand/items"),
  suggestions: () => api.get<{ items: BrandSuggestedItem[] }>("/my/brand/items/suggestions"),
  create: (items: { name: string; ean?: string | null; partNumber?: string | null; imageUrl?: string | null; skus: { provider: string; externalId: string }[] }[]) =>
    api.post<BrandItemsView>("/my/brand/items", { items }),
  update: (
    id: string,
    data: Partial<{ name: string; referencePrice: number | null; currency: string; state: BrandItemState | null; incomingAt: string | null; notes: string | null; active: boolean }>
  ) => api.put<BrandItemsView>(`/my/brand/items/${id}`, data),
  remove: (id: string) => api.delete<BrandItemsView>(`/my/brand/items/${id}`),
  /** Importa el catálogo: crea o actualiza por código y vincula solo con los distribuidores. */
  importCatalog: (items: BrandImportItem[]) =>
    api.post<BrandItemsView & { created: number; updated: number; linked: number }>("/my/brand/items/import", { items }),
  addLink: (id: string, sku: { provider: string; externalId: string }) =>
    api.post<BrandItemsView>(`/my/brand/items/${id}/links`, sku),
  setManualLevel: (linkId: string, manualLevel: BrandStockLevel | null) =>
    api.put<BrandItemsView>(`/my/brand/item-links/${linkId}`, { manualLevel }),
  removeLink: (linkId: string) => api.delete<BrandItemsView>(`/my/brand/item-links/${linkId}`),
  saveSettings: (data: Partial<BrandStockSettings>) => api.put<BrandStockSettings>("/my/brand/stock-settings", data),
  /** Comercio o distribuidor vinculado. */
  forLink: (linkId: string) =>
    api.get<{ mode: "AUTO" | "MANUAL"; items: BrandAvailabilityItem[] }>(`/my/brands/${linkId}/availability`),
  /** Link público. */
  forPublic: (publicKey: string) =>
    api.get<{ mode: "AUTO" | "MANUAL"; items: BrandAvailabilityItem[]; hidden: boolean }>(`/public/brands/${publicKey}/availability`),
};

/** Compras de una marca (comercio: las propias; marca: sus cuentas vinculadas). */
export interface BrandRankRow {
  key: string;
  label: string;
  spendUsd: number;
  units: number;
  orders: number;
  share: number;
}

export interface BrandPurchaseStats {
  months: number;
  /** Se llegó al tope de pedidos o de códigos: los números pueden estar por debajo. */
  truncated?: boolean;
  totals: { spendUsd: number; units: number; orders: number; accounts: number };
  byProvider: BrandRankRow[];
  topProducts: (BrandRankRow & { itemId: string | null })[];
  byAccount: BrandRankRow[];
  monthly: { month: string; spendUsd: number; units: number }[];
}

export interface BrandPanelStats extends BrandPurchaseStats {
  linkedAccounts: { retailers: number; distributors: number };
  presence: {
    products: number;
    distributors: {
      provider: string;
      label: string;
      products: number;
      inStock: number;
      none: number;
      unknown: number;
      coverage: number;
    }[];
  };
}

export const brandStatsApi = {
  forLink: (linkId: string, months: number) =>
    api.get<BrandPurchaseStats>(`/my/brands/${linkId}/stats`, { params: { months } }),
  mine: (months: number) => api.get<BrandPanelStats>("/my/brand/stats", { params: { months } }),
};

export interface ApprovalQuote {
  orderId: string;
  provider: string;
  quotedAt: string;
  lines: { code: string; name: string; qty: number; price: number | null; subtotal: number | null }[];
  subtotal: number | null;
  total: number | null;
  currency: string;
  problems: { code: string; message: string }[];
}

export const brandApi = {
  landing: () => api.get<BrandLanding>("/my/brand/landing"),
  saveLanding: (data: Partial<BrandLanding>) => api.put<BrandLanding>("/my/brand/landing", data),
  catalog: (params?: { q?: string; provider?: string; take?: number }) =>
    api.get<{ canWrite: boolean; products: BrandCatalogProduct[] }>("/my/brand/catalog", { params }),
  signals: () => api.get<{ canWrite: boolean; signals: BrandSkuSignal[] }>("/my/brand/signals"),
  upsertSignal: (data: {
    provider: string;
    externalId: string;
    light?: BrandSignalLight;
    suggestedPrice?: number | null;
    qtyEstimate?: number | null;
    incomingAt?: string | null;
    notes?: string | null;
  }) => api.put<BrandSkuSignal>("/my/brand/signals", data),
  removeSignal: (id: string) => api.delete<{ ok: true }>(`/my/brand/signals/${id}`),
  importSignals: (csv: string) => api.post<{ upserted: number; skipped: number }>("/my/brand/signals/import", { csv }),
  resources: (kind?: "MATERIAL" | "TRAINING") =>
    api.get<{ canWrite: boolean; resources: BrandResource[] }>("/my/brand/resources", { params: { kind } }),
  createResource: (data: {
    kind: "MATERIAL" | "TRAINING";
    type: string;
    title: string;
    description?: string | null;
    fileUrl?: string | null;
    contentUrl?: string | null;
    isPublic?: boolean;
  }) => api.post<BrandResource>("/my/brand/resources", data),
  setResourceVisibility: (id: string, isPublic: boolean) =>
    api.put<BrandResource>(`/my/brand/resources/${id}/visibility`, { isPublic }),
  removeResource: (id: string) => api.delete<{ ok: true }>(`/my/brand/resources/${id}`),
  actions: () => api.get<{ canWrite: boolean; actions: BrandAction[] }>("/my/brand/actions"),
  createAction: (data: UpsertBrandAction) => api.post<BrandAction>("/my/brand/actions", data),
  updateAction: (id: string, data: UpsertBrandAction) => api.put<BrandAction>(`/my/brand/actions/${id}`, data),
  setActionStatus: (id: string, status: Exclude<BrandActionStatus, "DRAFT">) =>
    api.post<BrandAction>(`/my/brand/actions/${id}/status`, { status }),
  accounts: () => api.get<BrandAccounts>("/my/brand/accounts"),
  note: (data: { retailerTenantId: string; title: string; body: string }) =>
    api.post<{ ok: true }>("/my/brand/notes", data),
  linked: () => api.get<{ brands: RetailerBrandView[] }>("/my/brands"),
  hub: (linkId: string) => api.get<BrandHub>(`/my/brands/${linkId}`),
  notifications: () => api.get<OrgNotice[]>("/my/notifications"),
  markRead: (id: string) => api.post<{ ok: true }>(`/my/notifications/${id}/read`),
  sendNotice: (data: { retailerTenantId: string; title: string; body: string }) =>
    api.post<{ ok: true }>("/my/notifications/send", data),
};

export const publicBrandApi = {
  get: (publicKey: string) => api.get<PublicBrandLanding>(`/public/brands/${publicKey}`),
};

export type BrandPublicLinkState =
  | { state: "LINKED"; linkId: string; brandName: string }
  | { state: "CAN_LINK"; brandName: string }
  | { state: "CLOSED"; brandName: string; reason: string };

/** Vincularse con una marca desde su link público (comercio o distro con sesión). */
export const brandLinkApi = {
  state: (publicKey: string) => api.get<BrandPublicLinkState>(`/my/brands/by-landing/${publicKey}`),
  link: (publicKey: string) =>
    api.post<{ linkId: string; brandName: string; created: boolean }>(`/my/brands/by-landing/${publicKey}/link`, {}),
};

export type NewsKind = "LAUNCH" | "EVENT" | "INCOMING" | "PRICE_LIST" | "PROMO" | "CATALOG" | "NOTICE" | "OTHER";
export type NewsStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export interface NewsAuthor {
  tenantId: string;
  name: string;
  type: TenantType;
  logoUrl: string | null;
  primaryColor: string | null;
  providerKey?: string | null;
  linked?: boolean;
  advertised?: boolean;
  hubPath?: string | null;
  /** Página pública de la marca (/m/…), si está publicada. */
  publicPath?: string | null;
}

export interface NewsCard {
  id: string;
  publicKey: string;
  title: string;
  excerpt: string;
  kind: NewsKind;
  coverUrl: string | null;
  isPublic: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  author: NewsAuthor;
  linked: boolean;
  status?: NewsStatus;
  stats?: { views: number; attachmentClicks: number };
  event?: NewsEventInfo | null;
}

/** Datos de un evento (nota de tipo EVENT). */
export interface NewsEventInfo {
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  url: string | null;
  rsvpEnabled: boolean;
  /** Cupo en personas; null = sin cupo. */
  capacity?: number | null;
  /** Hasta cuándo se puede confirmar. */
  rsvpDeadline?: string | null;
  /** Recordatorio automático 24 h antes a quienes confirmaron. */
  reminder?: boolean;
}

export type RsvpStatus = "GOING" | "NOT_GOING";

export interface NewsRsvpSummary {
  enabled: boolean;
  /** Personas que confirmaron que van. */
  count: number;
  notGoing: number;
  mine: boolean;
  myResponse: { status: RsvpStatus; people: number; note: string | null } | null;
  capacity: number | null;
  spotsLeft: number | null;
  deadline: string | null;
  /** Por qué no se puede confirmar ahora (empezó, cerró), o null. */
  closedReason: string | null;
  /** Solo para el autor. */
  attendees?: { tenantId: string; name: string; people: number }[];
}

export interface NewsAttendee {
  organization: string;
  person: string;
  email: string | null;
  status: RsvpStatus;
  people: number;
  note: string | null;
  answeredAt: string;
}

export interface NewsHeroSlide extends NewsCard {
  campaignId: string;
  advertised: boolean;
  campaignTitle: string;
}

export interface NewsAttachmentView {
  id: string;
  kind: "PRICE_LIST" | "FILE" | "LINK" | "RESOURCE";
  title: string;
  fileUrl: string | null;
  contentUrl: string | null;
  visibility: "IN_APP" | "PUBLIC";
}

export interface NewsDetail {
  id: string;
  publicKey: string;
  status: NewsStatus;
  kind: NewsKind;
  title: string;
  excerpt: string;
  bodyHtml: string;
  bodyRaw: string;
  coverUrl: string | null;
  isPublic: boolean;
  notifyOnPublish: boolean;
  scopeBrandName: string | null;
  publishedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  author: NewsAuthor;
  images: { id: string; url: string; caption: string | null }[];
  attachments: NewsAttachmentView[];
  canDownloadCommercial: boolean;
  relatedSkus: { provider: string; externalId: string; name: string }[];
  publicPath: string | null;
  stats?: { views: number; attachmentClicks: number };
  event: NewsEventInfo | null;
  /** Lanzamiento de un producto de la marca. */
  brandItemId: string | null;
}

export interface UpsertNewsPayload {
  title?: string;
  excerpt?: string;
  bodyHtml?: string;
  coverUrl?: string | null;
  kind?: NewsKind;
  status?: NewsStatus;
  isPublic?: boolean;
  notifyOnPublish?: boolean;
  scopeBrandName?: string | null;
  publishedAt?: string | null;
  expiresAt?: string | null;
  relatedSkus?: { provider: string; externalId: string; name: string }[];
  eventStartsAt?: string | null;
  eventEndsAt?: string | null;
  eventLocation?: string | null;
  eventUrl?: string | null;
  rsvpEnabled?: boolean;
  eventCapacity?: number | null;
  rsvpDeadline?: string | null;
  eventReminder?: boolean;
  brandItemId?: string | null;
  attachments?: {
    kind: NewsAttachmentView["kind"];
    title: string;
    fileUrl?: string | null;
    contentUrl?: string | null;
    visibility?: "IN_APP" | "PUBLIC";
  }[];
  images?: { url: string; caption?: string | null }[];
}

export const newsApi = {
  feed: (params?: { kind?: string; authorType?: string; q?: string; cursor?: string; take?: number }) =>
    api.get<{ items: NewsCard[]; nextCursor: string | null }>("/news", { params }),
  hero: () => api.get<{ slides: NewsHeroSlide[] }>("/news/hero"),
  get: (id: string) => api.get<NewsDetail>(`/news/${id}`),
  track: (id: string, kind: "view" | "attachment_click") => api.post<{ ok: boolean }>(`/news/${id}/track`, { kind }),
  mine: () => api.get<{ canWrite: boolean; items: NewsCard[] }>("/my/news"),
  getMine: (id: string) => api.get<NewsDetail>(`/my/news/${id}`),
  create: (data: UpsertNewsPayload) => api.post<NewsDetail>("/my/news", data),
  update: (id: string, data: UpsertNewsPayload) => api.put<NewsDetail>(`/my/news/${id}`, data),
  remove: (id: string) => api.delete<{ ok: true }>(`/my/news/${id}`),
  rsvp: (id: string) => api.get<NewsRsvpSummary>(`/news/${id}/rsvp`),
  respond: (id: string, body: { status: RsvpStatus; people?: number; note?: string | null }) =>
    api.post<NewsRsvpSummary>(`/news/${id}/rsvp`, body),
  leave: (id: string) => api.delete<NewsRsvpSummary>(`/news/${id}/rsvp`),
  attendees: (id: string) => api.get<{ items: NewsAttendee[] }>(`/my/news/${id}/attendees`),
  remind: (id: string, audience: "going" | "linked", message?: string | null) =>
    api.post<{ sent: number }>(`/my/news/${id}/remind`, { audience, message }),
};

/** Producto de la marca en próximo ingreso, con la nota que lo presenta. */
export interface BrandLaunch {
  id: string;
  name: string;
  imageUrl: string | null;
  partNumber: string | null;
  referencePrice: number | null;
  currency: string;
  incomingAt: string | null;
  note: { id: string; title: string; excerpt: string; path: string } | null;
}

export interface BrandUpcomingEvent {
  id: string;
  title: string;
  excerpt: string;
  coverUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
  url: string | null;
  rsvpEnabled: boolean;
  attending: number;
  path: string;
}

export const publicNewsApi = {
  get: (publicKey: string) => api.get<NewsDetail>(`/public/news/${publicKey}`),
};

export const adminNewsApi = {
  list: () => api.get<{ items: NewsCard[] }>("/admin/news"),
  remove: (id: string) => api.delete<{ ok: true }>(`/admin/news/${id}`),
};

export const adminBrandOrgsApi = {
  sync: () => api.post<{ terms: number; created: number; linked: number; users: number }>("/admin/brands/sync"),
};

export default api;

// --- Plan y facturación (Tipo 1) ---

export const subscriptionApi = {
  mine: () => api.get<MySubscription>("/my/subscription"),
  upgrade: (plan: TenantPlan, message?: string) =>
    api.post<{ applied: boolean; requested: boolean; subscription: MySubscription }>("/my/subscription/upgrade", { plan, message }),
  request: (plan: TenantPlan, message?: string) => api.post<{ requested: boolean }>("/my/subscription/request", { plan, message }),
  paymentNotice: (data: { reference?: string; message?: string }) =>
    api.post<{ received: boolean; registered?: boolean }>("/my/subscription/payment-notice", data),
};

export const adminSubscriptionsApi = {
  list: (filter: AdminSubscriptionFilter = "all", q?: string) =>
    api.get<{ counts: Record<AdminSubscriptionFilter, number>; rows: AdminSubscriptionRow[] }>("/admin/subscriptions", {
      params: { filter, ...(q?.trim() ? { q: q.trim() } : {}) },
    }),
  detail: (tenantId: string) => api.get<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}`),
  changePlan: (tenantId: string, data: { plan: TenantPlan; price?: number | null; reason?: string }) =>
    api.put<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/plan`, data),
  registerPayment: (
    tenantId: string,
    data: {
      kind?: "SUBSCRIPTION" | "SETUP_FEE";
      amount?: number;
      paidAt?: string;
      months?: number;
      periodStart?: string;
      periodEnd?: string;
      provider?: SubscriptionPaymentProvider;
      externalReference?: string;
      notes?: string;
    }
  ) => api.post<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/payments`, data),
  setBillingDate: (tenantId: string, nextBillingAt: string) =>
    api.put<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/billing-date`, { nextBillingAt }),
  extend: (tenantId: string, days: number, reason?: string) =>
    api.post<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/extend`, { days, reason }),
  setCourtesy: (tenantId: string, data: { plan?: TenantPlan; until?: string | null; reason?: string }) =>
    api.put<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/courtesy`, data),
  endCourtesy: (tenantId: string, data: { mode: "CONVERT" | "CANCEL"; nextBillingAt?: string }) =>
    api.delete<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/courtesy`, { data }),
  suspend: (tenantId: string, reason?: string) =>
    api.post<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/suspend`, { reason }),
  reactivate: (tenantId: string, nextBillingAt?: string) =>
    api.post<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/reactivate`, { nextBillingAt }),
  cancel: (tenantId: string, reason?: string) =>
    api.post<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/cancel`, { reason }),
  setNotes: (tenantId: string, notes: string | null) =>
    api.put<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/notes`, { notes }),
  setSetupFee: (tenantId: string, data: { status?: SetupFeeStatus; amount?: number | null; blocksCustom?: boolean }) =>
    api.put<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/setup-fee`, data),
};

// --- API de catálogo (docs/PLAN_API_CATALOGO.md §12) ---

export const catalogApiAdmin = {
  overview: () => api.get<CatalogApiOverview>("/my/catalog-api"),
  setAddon: (enabled: boolean) => api.post<{ addon: CatalogApiAddonState }>("/my/catalog-api/addon", { enabled }),
  createClient: (data: {
    name: string;
    scopes?: CatalogApiScope[];
    config?: Partial<ApiClientConfig>;
    ipAllowlist?: string[];
    expiresAt?: string | null;
  }) => api.post<{ client: ApiClientView; secret: string }>("/my/catalog-api/clients", data),
  updateClient: (
    id: string,
    data: {
      name?: string;
      scopes?: CatalogApiScope[];
      config?: ApiClientConfig;
      ipAllowlist?: string[];
      expiresAt?: string | null;
    }
  ) => api.patch<{ client: ApiClientView }>(`/my/catalog-api/clients/${id}`, data),
  rotateSecret: (id: string) =>
    api.post<{ client: ApiClientView; secret: string; previousValidUntil: string }>(`/my/catalog-api/clients/${id}/rotate`),
  revoke: (id: string) => api.post<{ client: ApiClientView }>(`/my/catalog-api/clients/${id}/revoke`),
  rotateFeedToken: (id: string) => api.post<{ client: ApiClientView }>(`/my/catalog-api/clients/${id}/feed-token/rotate`),
  usage: (id: string, days = 30) =>
    api.get<{ days: { day: string; requests: number; errors: number }[] }>(`/my/catalog-api/clients/${id}/usage`, { params: { days } }),
  webhooks: (clientId: string) => api.get<{ webhooks: WebhookView[] }>(`/my/catalog-api/clients/${clientId}/webhooks`),
  createWebhook: (clientId: string, data: { url: string; events: ApiWebhookEvent[] }) =>
    api.post<{ webhook: WebhookView; signingSecret: string }>(`/my/catalog-api/clients/${clientId}/webhooks`, data),
  updateWebhook: (id: string, data: { url?: string; events?: ApiWebhookEvent[]; active?: boolean }) =>
    api.patch<{ webhook: WebhookView }>(`/my/catalog-api/webhooks/${id}`, data),
  deleteWebhook: (id: string) => api.delete<{ id: string }>(`/my/catalog-api/webhooks/${id}`),
  testWebhook: (id: string) => api.post<{ delivery: DeliveryView }>(`/my/catalog-api/webhooks/${id}/test`),
  rotateWebhookSecret: (id: string) =>
    api.post<{ webhook: WebhookView; signingSecret: string }>(`/my/catalog-api/webhooks/${id}/rotate-secret`),
  deliveries: (id: string, limit = 50) =>
    api.get<{ deliveries: DeliveryView[] }>(`/my/catalog-api/webhooks/${id}/deliveries`, { params: { limit } }),
  /** Superadmin: prende o apaga el módulo de una organización. */
  /** `courtesy`: activa sin cargo (no suma a la cuota). */
  adminSetAddon: (tenantId: string, enabled: boolean, courtesy?: boolean) =>
    api.put<AdminSubscriptionDetail>(`/admin/subscriptions/${tenantId}/catalog-api-addon`, {
      enabled,
      ...(courtesy != null ? { courtesy } : {}),
    }),
};

// ---------- Vender en NODO (docs/PLAN_VENDER_EN_NODO.md) ----------

export type StorefrontStatus = "ACTIVE" | "PAUSED" | "SUSPENDED" | "CLOSED";
export type StorefrontOrderStatus = "PENDING" | "CONFIRMED" | "REJECTED" | "CANCELLED";
export type StorefrontHiddenReason =
  | "PAUSED"
  | "SUSPENDED"
  | "CLOSED"
  | "STOCK_EXPIRED"
  | "NO_STOCK_CONFIRMED"
  | "OWNER_INACTIVE"
  | "NO_PRODUCTS"
  /** Hay productos pero ninguno con stock: a los compradores no se les muestra nada. */
  | "NO_STOCK";
/** NO_EXPIRY = el dueño eligió que no se le pida confirmar. */
export type StorefrontStockState = "NO_EXPIRY" | "UNCONFIRMED" | "FRESH" | "DUE_SOON" | "EXPIRED";
export type StorefrontVisibility = "PUBLIC" | "PRIVATE";
export type StorefrontStaleAction = "KEEP" | "HIDE";
export type StorefrontAudienceStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "REMOVED";

export type MyStorefront =
  | { exists: false }
  | {
      exists: true;
      id: string;
      /** Nombre con el que la ven los demás (el público o el del comercio). */
      name: string;
      orgName: string;
      displayName: string | null;
      provider: Provider;
      status: StorefrontStatus;
      suspendedReason: string | null;
      closedAt: string | null;
      stockConfirmedAt: string | null;
      stockExpiresAt: string | null;
      stockValidDays: number;
      staleAction: StorefrontStaleAction;
      stockState: StorefrontStockState;
      hiddenReason: StorefrontHiddenReason | null;
      visible: boolean;
      visibility: StorefrontVisibility;
      inviteToken: string | null;
      contactPhone: string | null;
      contactNote: string | null;
      ordersEmail: string | null;
      about: string | null;
      logoUrl: string | null;
      paymentMethods: string[];
      deliveryOptions: string[];
      invoiceTypes: string[];
      defaultWarranty: string | null;
      salesTerms: string | null;
      sellsOffline: boolean;
      /** Google Sheets conectado (solo lo ve el dueño). */
      sheet: StorefrontSheet | null;
      productCount: number;
      inStockCount: number;
      pendingOrders: number;
      /** Comercios que la aceptaron y la ven. */
      reach: number;
      audience: { accepted: number; pending: number; declined: number };
      /** Última planilla cargada (subida o de Google Sheets): si quedó en revisión o falló, los productos no se actualizaron. */
      latestImport: { id: string; status: ListImportStatus; error: string | null; fileName: string; createdAt: string } | null;
      createdAt: string;
    };

/** De dónde sale la pestaña que se lee: la eligió el comercio, la eligió NODO (más filas) o es la del link. */
export type StorefrontSheetTabSource = "CHOSEN" | "MOST_ROWS" | "LINK";

export interface StorefrontSheet {
  url: string;
  checkedAt: string | null;
  changedAt: string | null;
  error: string | null;
  importId: string | null;
  /** Pestaña que se está leyendo. `null`: la del link, sin saber cómo se llama. */
  tab: string | null;
  tabSource: StorefrontSheetTabSource;
  /** Pestañas de la planilla en la última lectura, con sus filas de datos. */
  tabs: { name: string; rows: number }[];
}

export interface StorefrontSettingsInput {
  contactPhone?: string | null;
  ordersEmail?: string | null;
  contactNote?: string | null;
  status?: "ACTIVE" | "PAUSED";
  displayName?: string | null;
  about?: string | null;
  logoUrl?: string | null;
  visibility?: StorefrontVisibility;
  stockValidDays?: number;
  staleAction?: StorefrontStaleAction;
  paymentMethods?: string[];
  deliveryOptions?: string[];
  invoiceTypes?: string[];
  defaultWarranty?: string | null;
  salesTerms?: string | null;
  sellsOffline?: boolean;
}

export interface StorefrontProduct {
  externalId: string;
  name: string;
  brand: string | null;
  category: string | null;
  sku: string | null;
  ean: string | null;
  /** La primera de `images`. */
  imageUrl: string | null;
  images: string[];
  /** La foto no la subió la tienda: la encontró NODO sola («Primera foto»). */
  autoImage?: boolean;
  description: string | null;
  warranty: string | null;
  condition: string | null;
  /** Neto, sin IVA, en `currency`. */
  price: number | null;
  finalPrice: number | null;
  currency: string | null;
  ivaPercent: number | null;
  stock: number | null;
  /** Cargado a mano (no vino de la planilla). */
  manual: boolean;
  updatedAt: string;
}

export interface StorefrontProductInput {
  name: string;
  brand?: string | null;
  category?: string | null;
  sku?: string | null;
  ean?: string | null;
  description?: string | null;
  warranty?: string | null;
  condition?: string | null;
  images?: string[];
  price: number;
  currency: "USD" | "ARS";
  ivaPercent?: number;
  stock: number;
}

export interface StorefrontOrder {
  id: string;
  status: StorefrontOrderStatus;
  note: string | null;
  respondedAt: string | null;
  createdAt: string;
  buyer: { name: string; phone: string | null; email: string | null; person: string | null };
  notes: string | null;
  /** Total en USD como lo vio el comprador. */
  total: number | null;
  quoteRate: number | null;
  items: { externalId: string; name: string; sku: string | null; qty: number; unitPrice: number | null; stockNow: number | null }[];
}

/** La cara pública de una tienda, como la ve otro comercio. */
export interface StorefrontPublicProfile {
  storefrontId: string;
  provider: Provider;
  name: string;
  logoUrl: string | null;
  about: string | null;
  contactPhone: string | null;
  contactNote: string | null;
  paymentMethods: string[];
  deliveryOptions: string[];
  invoiceTypes: string[];
  defaultWarranty: string | null;
  salesTerms: string | null;
  sellsOffline: boolean;
  visibility: StorefrontVisibility;
  stockConfirmedAt: string | null;
  stockValidDays: number;
  stockState: StorefrontStockState;
  /** Productos con stock. */
  productCount: number;
  categories: string[];
}

export interface StorefrontOffer extends StorefrontPublicProfile {
  audienceStatus: StorefrontAudienceStatus;
  source: "PUBLIC" | "INVITE";
  decidedAt: string | null;
}

export interface StorefrontInvitePreview extends StorefrontPublicProfile {
  own: boolean;
  canAccept: boolean;
  open: boolean;
  audienceStatus: StorefrontAudienceStatus | null;
}

export interface StorefrontItemInfo {
  store: StorefrontPublicProfile;
  item: { images: string[]; condition: string | null; warranty: string | null };
}

export interface StorefrontAudienceList {
  accepted: { tenantId: string; name: string; source: "PUBLIC" | "INVITE"; since: string }[];
  pending: number;
  declined: number;
  removed: number;
}

export type UpgradeKind = "DISTRIBUTOR" | "BRAND";
/** PENDING = en la bandeja de NODO; CONTACTED = ya la atendieron; DONE = cerrada. */
export type UpgradeStatus = "PENDING" | "CONTACTED" | "DONE";

export interface UpgradeRequest {
  id: string;
  kind: UpgradeKind;
  status: UpgradeStatus;
  message: string | null;
  contact: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface AdminStorefront {
  id: string;
  retailerTenantId: string;
  name: string;
  orgName: string;
  provider: Provider;
  status: StorefrontStatus;
  visibility: StorefrontVisibility;
  suspendedReason: string | null;
  hiddenReason: StorefrontHiddenReason | null;
  stockConfirmedAt: string | null;
  contactPhone: string | null;
  products: number;
  orders: number;
  pendingOrders: number;
  buyers: number;
  createdAt: string;
}

export const storefrontApi = {
  mine: () => api.get<MyStorefront>("/my/storefront"),
  open: (data: { contactPhone?: string | null; contactNote?: string | null; ordersEmail?: string | null }) =>
    api.post<MyStorefront>("/my/storefront", data),
  update: (data: StorefrontSettingsInput) => api.put<MyStorefront>("/my/storefront", data),
  confirmStock: () => api.post<MyStorefront>("/my/storefront/confirm-stock"),
  close: (deleteProducts: boolean) => api.post<MyStorefront>("/my/storefront/close", { deleteProducts }),
  regenerateInvite: () => api.post<MyStorefront>("/my/storefront/invite-link"),
  linkSheet: (url: string) =>
    api.put<{ changed: boolean; importId: string | null; error: string | null; store: MyStorefront }>("/my/storefront/sheet", { url }),
  unlinkSheet: () => api.delete<MyStorefront>("/my/storefront/sheet"),
  syncSheet: () => api.post<{ changed: boolean; importId: string | null; error: string | null; store: MyStorefront }>("/my/storefront/sheet/sync"),
  chooseSheetTab: (tab: string) =>
    api.put<{ changed: boolean; importId: string | null; error: string | null; store: MyStorefront }>("/my/storefront/sheet/tab", { tab }),
  audience: () => api.get<StorefrontAudienceList>("/my/storefront/audience"),
  removeBuyer: (tenantId: string) => api.delete<{ removed: true }>(`/my/storefront/audience/${tenantId}`),
  /** Foto ya achicada (ver `lib/imageCompress.ts`). Devuelve `/assets/<id>`. */
  uploadImage: (file: File) => uploadAuthedFile("/my/storefront/images", file) as Promise<{ url: string; bytes: number }>,
  /** Fotos de internet (Serper) para un producto. Tope de búsquedas por día y por tienda. */
  searchImages: (query: string) =>
    api.post<{ query: string; images: { imageUrl: string; thumbnailUrl: string | null; title: string | null; source: string | null }[]; left: number }>(
      "/my/storefront/images/search",
      { query }
    ),
  products: (q?: string) => api.get<{ items: StorefrontProduct[]; total: number }>("/my/storefront/products", { params: q ? { q } : {} }),
  addProduct: (data: StorefrontProductInput) => api.post<{ externalId: string }>("/my/storefront/products", data),
  updateProduct: (externalId: string, data: Partial<StorefrontProductInput>) =>
    api.put<{ externalId: string }>(`/my/storefront/products/${encodeURIComponent(externalId)}`, data),
  removeProduct: (externalId: string) => api.delete<{ removed: true }>(`/my/storefront/products/${encodeURIComponent(externalId)}`),
  orders: (status?: StorefrontOrderStatus) =>
    api.get<StorefrontOrder[]>("/my/storefront/orders", { params: status ? { status } : {} }),
  respond: (id: string, action: "CONFIRM" | "REJECT", note?: string) =>
    api.post<{ id: string; status: StorefrontOrderStatus }>(`/my/storefront/orders/${id}/respond`, { action, note }),
  cancelPurchase: (id: string) => api.post<{ id: string; status: "CANCELLED" }>(`/my/storefront-purchases/${id}/cancel`),
  // Del lado del comprador.
  offers: () => api.get<StorefrontOffer[]>("/my/storefront-offers"),
  decide: (storefrontId: string, decision: "ACCEPT" | "DECLINE") =>
    api.post<{ storefrontId: string; provider: Provider; audienceStatus: StorefrontAudienceStatus }>(`/my/storefront-offers/${storefrontId}`, { decision }),
  invite: (token: string) => api.get<StorefrontInvitePreview>(`/my/storefront-invites/${encodeURIComponent(token)}`),
  acceptInvite: (token: string) =>
    api.post<{ storefrontId: string; provider: Provider; name: string }>(`/my/storefront-invites/${encodeURIComponent(token)}/accept`),
  itemInfo: (provider: string, externalId: string) =>
    api.get<StorefrontItemInfo>("/my/storefront-item", { params: { provider, externalId } }),
  upgradeRequests: () => api.get<UpgradeRequest[]>("/my/upgrade-requests"),
  requestUpgrade: (data: { kind: UpgradeKind; message?: string | null; contact?: string | null }) =>
    api.post<UpgradeRequest>("/my/upgrade-requests", data),
  adminList: () => api.get<AdminStorefront[]>("/admin/storefronts"),
  adminSetStatus: (id: string, status: "ACTIVE" | "SUSPENDED", reason?: string) =>
    api.put<{ id: string; status: StorefrontStatus }>(`/admin/storefronts/${id}/status`, { status, reason }),
};

/* ───────────── Árbol de NODO: cola de pendientes y agente (superadmin) ───────────── */

export interface CatalogGapRow {
  id: string;
  provider: string;
  externalId: string;
  name: string;
  brand: string | null;
  treeCode: string | null;
  missing: ("photo" | "description" | "category" | "specs")[];
  missingSpecs: string[];
  priority: number;
  status: "PENDING" | "DONE" | "REVIEW" | "SKIPPED";
  attempts: number;
  lastAttemptAt: string | null;
  proposal: { treeCode?: string; description?: string; images?: string[]; confidence?: number; sources?: string[] } | null;
}

export interface CatalogTreeSummary {
  byStatus: Record<string, number>;
  missing: Record<string, number>;
  classification: Record<string, number>;
  agent: { enabled: boolean; weeklyBudgetUsd: number };
  runs: { id: string; kind: string; status: string; startedAt: string; finishedAt: string | null; estCostUsd: number; summary: string | null; error: string | null }[];
}

export const catalogTreeAdminApi = {
  summary: () => api.get<CatalogTreeSummary>("/admin/catalog-tree/summary"),
  nodes: () => api.get<{ nodes: (Omit<CatalogTreeNode, "count"> & { path: string[] })[] }>("/admin/catalog-tree/nodes"),
  gaps: (params: { status?: string; kind?: string; treeCode?: string; provider?: string; take?: number; skip?: number }) =>
    api.get<CatalogGapRow[]>("/admin/catalog-tree/gaps", { params }),
  refresh: () => api.post<{ started: boolean }>("/admin/catalog-tree/refresh", {}),
  runAgent: (body: { budgetUsd?: number; maxItems?: number }) =>
    api.post<{ started: boolean; runId?: string; reason?: string }>("/admin/catalog-tree/agent/run", body),
  saveSettings: (body: { enabled?: boolean; weeklyBudgetUsd?: number }) =>
    api.patch<{ enabled: boolean; weeklyBudgetUsd: number }>("/admin/catalog-tree/agent/settings", body),
  setGapStatus: (provider: string, externalId: string, status: "PENDING" | "SKIPPED" | "DONE") =>
    api.patch(`/admin/catalog-tree/gaps/${encodeURIComponent(provider)}/${encodeURIComponent(externalId)}`, { status }),
  approve: (provider: string, externalId: string, body: { treeCode?: string; description?: string; images?: string[] }) =>
    api.post(`/admin/catalog-tree/gaps/${encodeURIComponent(provider)}/${encodeURIComponent(externalId)}/approve`, body),
  setCategory: (provider: string, externalId: string, code: string | null) =>
    api.patch(`/admin/catalog-tree/products/${encodeURIComponent(provider)}/${encodeURIComponent(externalId)}/category`, { code }),
};
