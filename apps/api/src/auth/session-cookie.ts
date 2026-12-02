/**
 * Sesión de la web en una cookie HttpOnly.
 *
 * La web de NODO (nodohub.app) le pide a la API (api.nodohub.app) que guarde el JWT
 * en una cookie que el JavaScript de la página no puede leer: si alguna vez se cuela
 * un script, no tiene un token para llevarse. La web recibe solo la parte legible del
 * JWT (cabecera y datos, sin la firma), que le alcanza para saber quién es y cuándo vence.
 *
 * - `nodo_session`: el JWT. Host-only de la API, Secure, SameSite=Lax.
 * - `nodo_admin_session`: la sesión del superadmin mientras usa «Entrar como»; solo
 *   viaja a /auth/impersonation (para devolvérsela al salir).
 *
 * Las integraciones (API de catálogo, TGS) siguen con `Authorization: Bearer`.
 */

export const SESSION_COOKIE = "nodo_session";
export const ADMIN_SESSION_COOKIE = "nodo_admin_session";
export const ADMIN_SESSION_PATH = "/auth/impersonation";
/** La web lo manda en cada pedido: «guardame la sesión en la cookie y no me des el token». */
export const COOKIE_MODE_HEADER = "x-nodo-session";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Los deploys de preview de Vercel tienen dominio dinámico, así que una entrada de
 * CORS_ORIGIN puede traer un comodín (`https://*.vercel.app`). El comodín cubre una
 * sola etiqueta de dominio; sin comodín la comparación es exacta.
 */
export function toOriginMatcher(pattern: string): (origin: string) => boolean {
  if (!pattern.includes("*")) return (origin) => origin === pattern;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^./]+");
  const regex = new RegExp(`^${escaped}$`);
  return (origin) => regex.test(origin);
}

let matchers: ((origin: string) => boolean)[] | null = null;
let matchersFrom: string | undefined;

export function originAllowed(origin: string | undefined): boolean {
  if (!origin) return false;
  const raw = process.env.CORS_ORIGIN ?? "http://localhost:3000";
  if (!matchers || matchersFrom !== raw) {
    matchersFrom = raw;
    matchers = raw.split(",").map((o) => o.trim()).filter(Boolean).map(toOriginMatcher);
  }
  return matchers.some((m) => m(origin));
}

export function parseCookies(header: string | string[] | undefined): Record<string, string> {
  const raw = Array.isArray(header) ? header.join(";") : header || "";
  const out: Record<string, string> = {};
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    const name = part.slice(0, i).trim();
    if (!name || name in out) continue;
    try {
      out[name] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[name] = part.slice(i + 1).trim();
    }
  }
  return out;
}

export function sessionCookie(name: string, value: string, maxAgeSec: number, path = "/"): string {
  const safe = Math.max(0, Math.floor(maxAgeSec));
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${safe}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearCookie(name: string, path = "/"): string {
  return sessionCookie(name, "", 0, path);
}

/** Segundos que le quedan al JWT (por `exp`), o 0 si no se puede leer. */
export function jwtSecondsLeft(token: string, nowMs = Date.now()): number {
  const exp = readablePart(token)?.exp;
  return typeof exp === "number" ? Math.max(0, exp - Math.floor(nowMs / 1000)) : 0;
}

function readablePart(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/** El JWT sin la firma: la web lo lee pero no sirve para autenticar nada. */
export function withoutSignature(token: string): string {
  const [header, payload] = token.split(".");
  return `${header}.${payload}.`;
}

export function looksLikeJwt(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(value);
}

type ReqLike = { method?: string; headers: Record<string, string | string[] | undefined>; url?: string };

/**
 * El JWT de la cookie, si el pedido puede usarla. Para métodos que cambian algo,
 * el pedido tiene que venir de la web de NODO (Origin permitido): otro sitio no
 * puede hacer que el navegador actúe con la sesión de la persona.
 */
export function sessionFromCookie(req: ReqLike): string | null {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return null;
  const method = (req.method || "GET").toUpperCase();
  if (UNSAFE_METHODS.has(method)) {
    const origin = req.headers.origin;
    if (!originAllowed(Array.isArray(origin) ? origin[0] : origin)) return null;
  }
  return token;
}

/** El pedido viene de la web y quiere la sesión en cookie. */
export function wantsCookieSession(req: ReqLike): boolean {
  const flag = req.headers[COOKIE_MODE_HEADER];
  if ((Array.isArray(flag) ? flag[0] : flag) !== "cookie") return false;
  const origin = req.headers.origin;
  return originAllowed(Array.isArray(origin) ? origin[0] : origin);
}
