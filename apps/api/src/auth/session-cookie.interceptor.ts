import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_PATH,
  SESSION_COOKIE,
  jwtSecondsLeft,
  looksLikeJwt,
  parseCookies,
  sessionCookie,
  wantsCookieSession,
  withoutSignature,
} from "./session-cookie";

type Req = { method?: string; url?: string; headers: Record<string, string | string[] | undefined> };
type Reply = { header: (name: string, value: string | string[]) => unknown; getHeader?: (name: string) => unknown };

const IMPERSONATE_PATH = /^\/admin\/users\/[^/]+\/impersonate$/;

/**
 * Cuando la web pide la sesión en cookie, cualquier respuesta que entregue un JWT
 * (`token`, o `joined.token` del alta en equipo) lo deja en la cookie HttpOnly y
 * a la página le devuelve solo la parte legible. Al entrar como otro usuario, la
 * sesión del superadmin se guarda aparte para devolvérsela al salir.
 */
@Injectable()
export class SessionCookieInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<Req>();
    if (!wantsCookieSession(req)) return next.handle();
    const reply = http.getResponse<Reply>();

    return next.handle().pipe(
      map((data) => {
        if (!data || typeof data !== "object") return data;
        const body = data as Record<string, unknown>;
        const joined = body.joined && typeof body.joined === "object" ? (body.joined as Record<string, unknown>) : null;
        const token = looksLikeJwt(body.token) ? body.token : joined && looksLikeJwt(joined.token) ? joined.token : null;
        if (!token) return data;

        const cookies: string[] = [];
        const path = (req.url || "").split("?")[0];
        if (IMPERSONATE_PATH.test(path)) {
          const adminToken = parseCookies(req.headers.cookie)[SESSION_COOKIE];
          if (adminToken) {
            cookies.push(sessionCookie(ADMIN_SESSION_COOKIE, adminToken, jwtSecondsLeft(adminToken), ADMIN_SESSION_PATH));
          }
        }
        cookies.push(sessionCookie(SESSION_COOKIE, token, jwtSecondsLeft(token)));
        appendSetCookie(reply, cookies);

        if (looksLikeJwt(body.token)) return { ...body, token: withoutSignature(body.token) };
        return { ...body, joined: { ...joined, token: withoutSignature(token) } };
      })
    );
  }
}

export function appendSetCookie(reply: Reply, cookies: string[]) {
  const prev = reply.getHeader?.("set-cookie");
  const list = prev == null ? [] : Array.isArray(prev) ? prev.map(String) : [String(prev)];
  reply.header("set-cookie", [...list, ...cookies]);
}
