import { lookup as dnsLookup, type LookupAddress } from "dns";
import { isIP, type LookupFunction } from "net";
import { isServerRuntime } from "../core/runtime";
import { isBlockedIp as blocked } from "./ip-blocklist";

/**
 * Protección contra SSRF en los webhooks: el comercio elige la URL, así que no
 * puede apuntar a la red interna de NODO (base, Redis, metadata de la nube).
 *
 * La IP se valida en el momento de conectar (lookup propio del agente HTTP), no
 * antes: así un DNS que cambia de respuesta entre la validación y la conexión
 * (DNS rebinding) no sirve para colarse.
 */

export class UnsafeWebhookUrlError extends Error {}

/** IPv4 e IPv6 en todas sus formas (ver ip-blocklist.ts). */
export function isBlockedIp(ip: string): boolean {
  return blocked(ip);
}

const isProduction = () => isServerRuntime();

/** ¿Se permite apuntar a localhost? Solo fuera de producción (para probar en local). */
export function allowsLocalhost(): boolean {
  return !isProduction() && process.env.WEBHOOKS_ALLOW_LOCALHOST !== "false";
}

/** Valida la forma de la URL. La IP se valida al conectar (`safeLookup`). */
export function assertWebhookUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeWebhookUrlError("La URL no es válida.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && allowsLocalhost() && url.protocol === "http:")) {
    throw new UnsafeWebhookUrlError("La URL del webhook tiene que ser https.");
  }
  if (url.username || url.password) throw new UnsafeWebhookUrlError("La URL no puede llevar usuario ni contraseña.");
  if (local && !allowsLocalhost()) throw new UnsafeWebhookUrlError("La URL no puede apuntar a una red interna.");
  if (!local && isIP(url.hostname.replace(/^\[|\]$/g, "")) && isBlockedIp(url.hostname.replace(/^\[|\]$/g, ""))) {
    throw new UnsafeWebhookUrlError("La URL no puede apuntar a una red interna.");
  }
  if (url.toString().length > 2000) throw new UnsafeWebhookUrlError("La URL es demasiado larga.");
  return url;
}

/** `lookup` para el agente HTTP: resuelve y rechaza IPs internas. */
export const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = (Array.isArray(addresses) ? addresses : [addresses]) as LookupAddress[];
    const localName = hostname === "localhost";
    const allowed = list.filter((a) => !isBlockedIp(a.address) || (localName && allowsLocalhost()));
    if (allowed.length === 0) {
      return callback(new UnsafeWebhookUrlError(`${hostname} resuelve a una red interna`), "", 4);
    }
    if ((options as { all?: boolean }).all) {
      return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, allowed);
    }
    callback(null, allowed[0].address, allowed[0].family);
  });
};
