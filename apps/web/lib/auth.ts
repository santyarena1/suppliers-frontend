"use client";

const COOKIE = "tgs_auth";
const ONE_DAY = 60 * 60 * 24;
/** Un rato más que el JWT para que el middleware no te eche un segundo antes de que venza el token. */
const COOKIE_BUFFER_SEC = 5 * 60;

function writeCookie(name: string, value: string, maxAgeSec: number) {
  if (typeof document === "undefined") return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${value}; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax${secure}`;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** `exp` del JWT en ms, o null si no se puede leer. */
export function tokenExpiresAt(token?: string | null): number | null {
  const raw = token === undefined ? getToken() : token;
  if (!raw) return null;
  const payload = decodeJwtPayload(raw);
  const exp = payload?.exp;
  return typeof exp === "number" ? exp * 1000 : null;
}

/** true si no hay token o ya venció (con `skewMs` de margen). */
export function isTokenExpired(token?: string | null, skewMs = 0): boolean {
  const raw = token === undefined ? getToken() : token;
  if (!raw) return true;
  const exp = tokenExpiresAt(raw);
  if (exp == null) return false;
  return Date.now() >= exp - skewMs;
}

/**
 * La cookie `tgs_auth` es lo único que ve el middleware de Next. Tiene que
 * vivir junto al JWT: si se cae y el token sigue en localStorage, el primer
 * Link (a menudo el carrito) parece un cierre de sesión.
 */
export function persistAuthCookie(token?: string | null): void {
  const raw = token === undefined ? getToken() : token;
  if (!raw) return;
  const exp = tokenExpiresAt(raw);
  const maxAge = exp != null
    ? Math.max(60, Math.ceil((exp - Date.now()) / 1000) + COOKIE_BUFFER_SEC)
    : ONE_DAY;
  writeCookie(COOKIE, "1", maxAge);
}

function deleteCookie(name: string) {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/**
 * La sesión vive en una cookie HttpOnly de la API (`nodo_session`): el JavaScript de
 * la página no la puede leer. Lo que se guarda acá como "token" es solo la parte
 * legible del JWT (sin firma) para saber quién es y cuándo vence; no autentica nada.
 * Un token viejo con firma (sesiones de antes del cambio) se manda una vez como
 * Bearer para pasarlo a la cookie y después se reemplaza.
 */
export function isLegacyToken(token: string | null | undefined): token is string {
  if (!token) return false;
  const parts = token.split(".");
  return parts.length === 3 && parts[2].length > 0;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

/** Cabeceras para hablar con la API con la sesión en cookie (más el Bearer viejo mientras exista). */
export function sessionHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "X-Nodo-Session": "cookie" };
  if (typeof window === "undefined") return headers;
  const token = localStorage.getItem("token");
  if (isLegacyToken(token)) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("token");
}

export type UserRole = "ROLE_USER" | "ROLE_ADMIN" | "ROLE_BRAND";
export type TenantType = "RETAILER" | "DISTRIBUTOR" | "BRAND";
export type TenantRole = "OWNER" | "ADMIN" | "BUYER" | "SELLER" | "PRODUCT_MANAGER" | "MARKETING" | "COMMERCIAL" | "VIEWER";

export interface SessionUser {
  username: string;
  role: UserRole;
  id: string;
  email?: string;
  brandId?: string;
  /** Organización de la persona. El superadmin de prueba está en Administración. */
  tenantId?: string;
  tenantName?: string;
  tenantType?: TenantType;
  tenantRole?: TenantRole;
}

/**
 * Arma la sesión leyendo el token, que es quien tiene la verdad sobre la
 * organización y el rol. Lo usan tanto el login como la suplantación, para que las
 * dos entradas a la plataforma produzcan exactamente la misma sesión.
 */
export function sessionFromToken(token: string, fallbackUsername = ""): SessionUser {
  const payload = decodeJwtPayload(token) ?? {};
  const str = (key: string) => (typeof payload[key] === "string" ? (payload[key] as string) : undefined);

  return {
    username: str("sub") ?? fallbackUsername,
    role: (str("role") as UserRole) ?? "ROLE_USER",
    id: str("userId") ?? "",
    email: str("email"),
    brandId: str("brandId"),
    tenantId: str("tenantId"),
    tenantName: str("tenantName"),
    tenantType: str("tenantType") as TenantType | undefined,
    tenantRole: str("tenantRole") as TenantRole | undefined,
  };
}

/** La organización de quien está usando la plataforma, si pertenece a alguna. */
export function getTenant(): { id: string; name: string; type: TenantType; role: TenantRole } | null {
  const user = getUser();
  if (!user?.tenantId || !user.tenantName || !user.tenantType || !user.tenantRole) return null;
  return { id: user.tenantId, name: user.tenantName, type: user.tenantType, role: user.tenantRole };
}

/** Solo el comercio paga percepción/IIBB. Marcas y distribuidores no lo ven. */
export function tenantSeesIibbPerceptions(): boolean {
  if (typeof window === "undefined") return false;
  const user = getUser();
  if (user?.role === "ROLE_BRAND") return false;
  const type = getTenant()?.type ?? user?.tenantType;
  if (type === "BRAND" || type === "DISTRIBUTOR") return false;
  const token = getToken();
  if (token) {
    const fromToken = sessionFromToken(token).tenantType;
    if (fromToken === "BRAND" || fromToken === "DISTRIBUTOR") return false;
  }
  return true;
}

export function getUser(): SessionUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("user");
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

/** Evento de ventana cuando cambia la sesión (login, logout, "Entrar como"). */
export const SESSION_EVENT = "nodo:session";

function announceSession() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_EVENT));
}

/** Quién usa la app: si esto no cambia, renovar el token no es "otra sesión". */
function sessionIdentity(user: SessionUser | null): string {
  if (!user) return "";
  return [user.id, user.username, user.role, user.tenantId, user.tenantType, user.tenantRole, user.brandId].join("|");
}

export function saveSession(token: string, user: SessionUser) {
  const before = sessionIdentity(getUser());
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));
  persistAuthCookie(token);
  // La renovación periódica (y al volver a la pestaña) es la misma persona: avisar
  // "cambió la sesión" borraba la búsqueda y recargaba proveedores, carrito y envíos.
  if (sessionIdentity(user) !== before) announceSession();
}

export function clearSession() {
  // La cookie HttpOnly solo la puede borrar la API.
  if (typeof window !== "undefined") {
    const session = localStorage.getItem("token");
    void fetch(`${API_BASE}/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: { ...sessionHeaders(), "Content-Type": "application/json" },
      // Solo esta sesión: si mientras tanto se entró con otra, la API no la toca.
      body: JSON.stringify(session && !isLegacyToken(session) ? { session } : {}),
    }).catch(() => undefined);
  }
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_USER_KEY);
  // El vínculo con una marca pedido desde su link no pasa a la próxima persona que entre.
  localStorage.removeItem("nodo.pendingBrandLink");
  // Tampoco el código de equipo pendiente (lib/teamInvites.ts) ni el plan de prueba
  // elegido en la landing (lib/trial-plan.ts). Claves repetidas a mano: importar esos
  // módulos acá cerraría un ciclo con lib/api.
  localStorage.removeItem("nodo:pending-team-code");
  localStorage.removeItem("nodo.trialPlan");
  deleteCookie(COOKIE);
  announceSession();
}

// ---------- Suplantación ----------
//
// Mientras el superadmin navega como otro usuario, su propia sesión queda
// guardada aparte para poder devolvérsela sin obligarlo a entrar de nuevo.

const ADMIN_TOKEN_KEY = "impersonation_admin_token";
const ADMIN_USER_KEY = "impersonation_admin_user";

export function startImpersonation(token: string, user: SessionUser) {
  const currentToken = localStorage.getItem("token");
  const currentUser = localStorage.getItem("user");
  if (currentToken && currentUser) {
    localStorage.setItem(ADMIN_TOKEN_KEY, currentToken);
    localStorage.setItem(ADMIN_USER_KEY, currentUser);
  }
  saveSession(token, user);
}

/** El administrador detrás de la sesión actual, o `null` si no hay suplantación. */
export function getImpersonator(): SessionUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(ADMIN_USER_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

/**
 * Devuelve la sesión original: la API la tiene guardada en su cookie desde que
 * entró como el otro usuario. `false` si ya no queda nada que restaurar.
 */
export async function stopImpersonation(): Promise<boolean> {
  const user = localStorage.getItem(ADMIN_USER_KEY);
  if (!user) return false;
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_USER_KEY);
  try {
    const res = await fetch(`${API_BASE}/auth/impersonation/stop`, {
      method: "POST",
      credentials: "include",
      headers: sessionHeaders(),
    });
    const body = (await res.json().catch(() => ({}))) as { data?: { token?: string } };
    const token = body.data?.token;
    if (!res.ok || !token) return false;
    localStorage.setItem("token", token);
    localStorage.setItem("user", user);
    persistAuthCookie(token);
    return true;
  } catch {
    return false;
  }
}

export function isAdmin(): boolean {
  return getUser()?.role === "ROLE_ADMIN";
}

export function isBrand(): boolean {
  return getUser()?.role === "ROLE_BRAND";
}

export function isUser(): boolean {
  return getUser()?.role === "ROLE_USER";
}

export function getBrandId(): string | null {
  return getUser()?.brandId ?? null;
}

// ---------- Último método de entrada ----------
// Solo una comodidad del navegador: si la última vez entró con Google, el login
// le muestra Google primero; si fue con contraseña, le deja el usuario cargado.

const LAST_LOGIN_KEY = "nodo:last-login";

export type LastLogin = { method: "google" | "password"; identifier: string };

export function getLastLogin(): LastLogin | null {
  try {
    const raw = localStorage.getItem(LAST_LOGIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastLogin>;
    if (parsed.method !== "google" && parsed.method !== "password") return null;
    return { method: parsed.method, identifier: typeof parsed.identifier === "string" ? parsed.identifier : "" };
  } catch {
    return null;
  }
}

export function rememberLastLogin(value: LastLogin): void {
  try {
    localStorage.setItem(LAST_LOGIN_KEY, JSON.stringify({ method: value.method, identifier: value.identifier.slice(0, 160) }));
  } catch {
    // Navegador sin storage: no pasa nada.
  }
}
