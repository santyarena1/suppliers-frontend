import { isIP } from "node:net";

/**
 * ¿Es una IP que no es internet pública? (red interna, loopback, metadata de la
 * nube, multicast...). IPv6 se pasa a 16 bytes antes de mirar: así no se escapan
 * las formas raras de escribir una IPv4 adentro de una IPv6 (`::ffff:7f00:1` es
 * 127.0.0.1, `::ffff:a9fe:a9fe` es 169.254.169.254, 6to4, NAT64...).
 *
 * Copia en apps/api/src/catalog-api/webhooks/ip-blocklist.ts: la web no importa del API.
 */
export function isBlockedIp(ip: string): boolean {
  const clean = ip.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const version = isIP(clean);
  if (version === 4) return ipv4Blocked(clean.split(".").map(Number));
  if (version === 6) {
    const bytes = ipv6Bytes(clean);
    return bytes ? ipv6Blocked(bytes) : true;
  }
  return true;
}

function ipv4Blocked([a, b]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // link-local / metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast y reservadas
  );
}

function ipv6Blocked(b: number[]): boolean {
  const zeros = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  // ::, ::1 y las IPv4 "compatibles" (::a.b.c.d): nada público empieza con 96 bits en cero.
  if (zeros(0, 12)) return true;
  // IPv4 mapeada (::ffff:a.b.c.d en cualquier forma).
  if (zeros(0, 10) && b[10] === 0xff && b[11] === 0xff) return ipv4Blocked(b.slice(12, 16));
  // NAT64 (64:ff9b::/96) y 6to4 (2002::/16) llevan una IPv4 adentro.
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) return ipv4Blocked(b.slice(12, 16));
  if (b[0] === 0x20 && b[1] === 0x02) return ipv4Blocked(b.slice(2, 6));
  if ((b[0] & 0xfe) === 0xfc) return true; // fc00::/7 privada
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true; // fe80::/10 link-local
  if (b[0] === 0xff) return true; // multicast
  return false;
}

/** IPv6 (ya validada por isIP) a 16 bytes. */
function ipv6Bytes(ip: string): number[] | null {
  let text = ip.toLowerCase();
  const tail: number[] = [];
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted) {
    tail.push(...dotted[1].split(".").map(Number));
    text = text.slice(0, -dotted[1].length) + "0:0";
  }
  const [head, rest] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = rest != null && rest !== "" ? rest.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (rest == null ? left.length !== 8 : missing < 0) return null;
  const groups = [...left, ...Array(rest == null ? 0 : missing).fill("0"), ...right];
  const bytes: number[] = [];
  for (const g of groups) {
    const n = parseInt(g || "0", 16);
    if (!Number.isFinite(n) || n < 0 || n > 0xffff) return null;
    bytes.push(n >> 8, n & 0xff);
  }
  if (tail.length) bytes.splice(12, 4, ...tail);
  return bytes.length === 16 ? bytes : null;
}
