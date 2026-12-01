import type { NextConfig } from "next";

/**
 * Cabeceras de seguridad para todo el sitio.
 *
 * - frame-ancestors / X-Frame-Options: nadie puede meter NODO en un iframe para
 *   que el usuario haga clics sin saberlo.
 * - HSTS: el navegador no vuelve a entrar por http.
 * - object-src/base-uri/form-action: cortan inyecciones que cambian a dónde
 *   apuntan los links o los formularios.
 * La CSP de scripts completa (con nonce) queda para cuando se pueda probar
 * contra Google Sign-In y los scripts de Next.
 */
const API_ORIGIN = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL || "https://api.nodohub.app").origin;
  } catch {
    return "https://api.nodohub.app";
  }
})();

/**
 * A quién le puede hablar la página: si alguna vez se cuela un script, no puede
 * mandar la sesión a otro servidor (connect-src) ni cargar código de afuera
 * (script-src). Va primero en modo informe; se pasa a obligatoria cuando se
 * revisó que no rompe nada.
 */
const STRICT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://accounts.google.com https://challenges.cloudflare.com https://cdn.jsdelivr.net",
  `connect-src 'self' ${API_ORIGIN} https://dolarapi.com https://accounts.google.com https://challenges.cloudflare.com https://cdn.jsdelivr.net`,
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' data: blob: https:",
  "style-src 'self' 'unsafe-inline' https:",
  "font-src 'self' data: https:",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
  },
  { key: "Content-Security-Policy-Report-Only", value: STRICT_CSP },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    // Las fotos de afuera pasan por /img-proxy (ruta propia). Con "**" cualquiera usaba
    // /_next/image como optimizador abierto (y lo pagábamos): solo nuestra API.
    remotePatterns: [{ protocol: "https", hostname: "api.nodohub.app" }],
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Fichas de producto: fuera de buscadores y de entrenamiento de IA.
      { source: "/product/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, noai, noimageai" }] },
    ];
  },
};

export default nextConfig;
