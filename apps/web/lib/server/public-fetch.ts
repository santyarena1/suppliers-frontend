import { lookup } from "node:dns/promises";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { isBlockedIp } from "./ip-blocklist";

/**
 * Fetch hacia internet pública, para proxies que reciben la URL del cliente.
 *
 * Sin esto, `/img-proxy?url=...` le pega a cualquier dirección desde el
 * servidor: metadata de la nube (169.254.169.254), localhost, la red interna,
 * o terceros usando nuestra IP. Se resuelve el host y se rechaza todo lo que
 * no sea una IP pública, en la URL original y en cada redirección.
 */

const MAX_REDIRECTS = 3;
/** Tope de lo que se lee de la respuesta (el proxy después aplica el suyo). */
const MAX_BODY = 15 * 1024 * 1024;

export class BlockedUrlError extends Error {}

/** La URL apunta a internet pública por http(s). Si no, tira BlockedUrlError. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedUrlError("URL inválida");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new BlockedUrlError("Protocolo no permitido");
  if (url.username || url.password) throw new BlockedUrlError("URL con credenciales");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new BlockedUrlError("Host no permitido");
  }
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw new BlockedUrlError("Host no resuelve");
  if (addresses.some((a) => isBlockedIp(a.address))) throw new BlockedUrlError("Host interno");
  return url;
}

/**
 * Resolución de nombres que solo deja conectar a IPs públicas. Se usa al abrir la
 * conexión (no antes): un DNS que cambia de respuesta entre la validación y la
 * conexión (DNS rebinding) no sirve para llegar a la red interna.
 */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = (Array.isArray(addresses) ? addresses : [addresses]) as LookupAddress[];
    const ok = list.filter((a) => !isBlockedIp(a.address));
    if (ok.length === 0 || ok.length !== list.length) return callback(new BlockedUrlError("Host interno"), "", 4);
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, ok);
    callback(null, ok[0].address, ok[0].family);
  });
};

/** Un pedido GET con la IP validada al conectar. */
function pinnedGet(url: URL, headers: Record<string, string>, timeoutMs: number): Promise<Response> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      { method: "GET", headers, lookup: safeLookup, timeout: timeoutMs, agent: false },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BODY) {
            req.destroy(new BlockedUrlError("Respuesta demasiado grande"));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          const out = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (v != null) out.set(k, Array.isArray(v) ? v.join(", ") : String(v));
          }
          const status = res.statusCode ?? 502;
          const body = status === 204 || status === 304 ? null : new Uint8Array(Buffer.concat(chunks));
          resolve(new Response(body, { status, headers: out }));
        });
        res.on("error", reject);
      }
    );
    req.on("timeout", () => req.destroy(new Error("Tiempo de espera agotado")));
    req.on("error", reject);
    req.end();
  });
}

/** GET con redirecciones validadas una por una (nunca sigue a una red interna). */
export async function publicFetch(raw: string, init: { headers?: Record<string, string>; timeoutMs?: number; cache?: RequestCache } = {}): Promise<Response> {
  const { timeoutMs = 10_000, headers = {} } = init;
  let current = raw;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = await assertPublicUrl(current);
    const res = await pinnedGet(url, headers, timeoutMs);
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, url).toString();
      continue;
    }
    return res;
  }
  throw new BlockedUrlError("Demasiadas redirecciones");
}
