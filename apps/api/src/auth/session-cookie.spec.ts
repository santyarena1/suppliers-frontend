import { lastValueFrom, of } from "rxjs";
import {
  ADMIN_SESSION_COOKIE,
  SESSION_COOKIE,
  parseCookies,
  sessionFromCookie,
  wantsCookieSession,
  withoutSignature,
} from "./session-cookie";
import { SessionCookieInterceptor } from "./session-cookie.interceptor";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const JWT = `${b64({ alg: "HS256" })}.${b64({ userId: "u1", exp })}.firmaSecreta123`;
const ADMIN_JWT = `${b64({ alg: "HS256" })}.${b64({ userId: "admin", role: "ROLE_ADMIN", exp })}.firmaAdmin456`;

beforeAll(() => {
  process.env.CORS_ORIGIN = "https://nodohub.app,https://*.vercel.app";
});

describe("sesión en cookie", () => {
  it("lee cookies y la sesión", () => {
    expect(parseCookies(`a=1; ${SESSION_COOKIE}=${JWT}; b=2`)[SESSION_COOKIE]).toBe(JWT);
  });

  it("para GET usa la cookie; para POST solo si viene de la web de NODO", () => {
    const cookie = `${SESSION_COOKIE}=${JWT}`;
    expect(sessionFromCookie({ method: "GET", headers: { cookie } })).toBe(JWT);
    expect(sessionFromCookie({ method: "POST", headers: { cookie, origin: "https://nodohub.app" } })).toBe(JWT);
    expect(sessionFromCookie({ method: "POST", headers: { cookie, origin: "https://malo.com" } })).toBeNull();
    expect(sessionFromCookie({ method: "DELETE", headers: { cookie } })).toBeNull();
  });

  it("el modo cookie lo pide solo la web de NODO", () => {
    expect(wantsCookieSession({ headers: { "x-nodo-session": "cookie", origin: "https://nodohub.app" } })).toBe(true);
    expect(wantsCookieSession({ headers: { "x-nodo-session": "cookie", origin: "https://otro.com" } })).toBe(false);
    expect(wantsCookieSession({ headers: { origin: "https://nodohub.app" } })).toBe(false);
  });

  it("la parte que ve la página no trae la firma", () => {
    const visible = withoutSignature(JWT);
    expect(visible.endsWith(".")).toBe(true);
    expect(visible).not.toContain("firmaSecreta123");
  });
});

function run(req: { method?: string; url?: string; headers: Record<string, string> }, data: unknown) {
  const headers: Record<string, unknown> = {};
  const reply = {
    header: (n: string, v: unknown) => { headers[n] = v; },
    getHeader: (n: string) => headers[n],
  };
  const ctx = {
    getType: () => "http",
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => reply }),
  } as never;
  const out = lastValueFrom(new SessionCookieInterceptor().intercept(ctx, { handle: () => of(data) }));
  return { out, headers };
}

describe("SessionCookieInterceptor", () => {
  const web = { "x-nodo-session": "cookie", origin: "https://nodohub.app" };

  it("pasa el token a la cookie HttpOnly y a la página le deja solo la parte legible", async () => {
    const { out, headers } = run({ method: "POST", url: "/auth/login", headers: web }, { token: JWT, user: { id: "u1" } });
    const body = (await out) as { token: string; user: unknown };
    expect(body.token).toBe(withoutSignature(JWT));
    expect(body.user).toEqual({ id: "u1" });
    const set = headers["set-cookie"] as string[];
    expect(set[0]).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
    expect(set[0]).toContain("HttpOnly");
    expect(set[0]).toContain("Secure");
    expect(set[0]).toContain("SameSite=Lax");
  });

  it("también el token del alta en un equipo (joined.token)", async () => {
    const { out, headers } = run({ method: "GET", url: "/onboarding/join-request", headers: web }, { request: null, joined: { token: JWT, onboarding: {} } });
    const body = (await out) as { joined: { token: string } };
    expect(body.joined.token).toBe(withoutSignature(JWT));
    expect((headers["set-cookie"] as string[])[0]).toContain(SESSION_COOKIE);
  });

  it("al «Entrar como», guarda la sesión del superadmin aparte", async () => {
    const { out, headers } = run(
      { method: "POST", url: "/admin/users/u1/impersonate", headers: { ...web, cookie: `${SESSION_COOKIE}=${ADMIN_JWT}` } },
      { token: JWT }
    );
    await out;
    const set = headers["set-cookie"] as string[];
    expect(set[0]).toMatch(new RegExp(`^${ADMIN_SESSION_COOKIE}=`));
    expect(set[0]).toContain("Path=/auth/impersonation");
    expect(set[1]).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
  });

  it("sin el pedido de la web (integraciones), no toca nada", async () => {
    const { out, headers } = run({ method: "POST", url: "/auth/login", headers: {} }, { token: JWT });
    expect(await out).toEqual({ token: JWT });
    expect(headers["set-cookie"]).toBeUndefined();
  });
});
