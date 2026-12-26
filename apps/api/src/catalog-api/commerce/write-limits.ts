import { Errors } from "../core/api-error";
import { FixedWindowLimiter } from "../auth/rate-limiter";

/** Cambios del carrito por key y por minuto. */
export const CART_WRITES_PER_MINUTE = 30;
/** Entre dos cotizaciones (o dos confirmaciones) del mismo distribuidor, por comercio. */
export const PORTAL_GAP_MS = 20_000;

/**
 * Topes propios de las escrituras de la API v1, además del límite general de la
 * key. Cotizar y confirmar le pegan al portal del distribuidor: dos distribuidores
 * ya suspendieron la cuenta por exceso de consultas (ver provider-rate-limits.ts),
 * así que acá se frena antes de llegar al portal y nunca se reintenta solo.
 *
 * En memoria, como el límite por key (rate-limiter.ts): la API corre en una sola
 * instancia. Lo que evita pedidos dobles no depende de esto: es la Idempotency-Key
 * y el candado en la base de V1CheckoutService.confirm.
 */
export class WriteLimits {
  private readonly cart = new FixedWindowLimiter();
  private readonly lastPortalCall = new Map<string, number>();

  cartWrite(clientId: string) {
    const rate = this.cart.hit(clientId, CART_WRITES_PER_MINUTE);
    if (!rate.allowed) throw Errors.rateLimited(rate.resetSeconds);
  }

  /** `kind` separa cotizar de confirmar: cotizar y enseguida confirmar es el uso normal. */
  portalCall(kind: "cotizar" | "confirmar", tenantId: string, provider: string, now = Date.now()) {
    const key = `${kind}:${tenantId}:${provider}`;
    const last = this.lastPortalCall.get(key);
    if (last != null && now - last < PORTAL_GAP_MS) {
      throw Errors.tooSoon(Math.max(1, Math.ceil((last + PORTAL_GAP_MS - now) / 1000)));
    }
    if (this.lastPortalCall.size > 5_000) this.lastPortalCall.clear();
    this.lastPortalCall.set(key, now);
  }
}
