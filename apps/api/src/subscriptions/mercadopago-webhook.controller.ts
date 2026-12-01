import { Body, Controller, Headers, HttpCode, Logger, Post, Query, ServiceUnavailableException } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Public } from "../common/decorators/public.decorator";
import { MercadoPagoPaymentsService } from "./mercadopago-payments.service";

/** Id del pago en el aviso de MP: viene en el cuerpo (`data.id`) o en la URL (`data.id` / `id`). */
export function mpNotificationPaymentId(body: unknown, query: Record<string, unknown>): string | null {
  const b = (body && typeof body === "object" ? body : {}) as { type?: unknown; topic?: unknown; data?: { id?: unknown } };
  const type = String(b.type ?? b.topic ?? query.type ?? query.topic ?? "").toLowerCase();
  if (type && type !== "payment") return null;
  const raw = b.data?.id ?? query["data.id"] ?? query.id;
  const id = raw == null ? "" : String(raw).trim();
  return /^\d{1,20}$/.test(id) ? id : null;
}

/**
 * Firma del aviso (`x-signature: ts=...,v1=...`), según Mercado Pago: HMAC-SHA256 con la
 * clave secreta de la app sobre `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`.
 * Sin `MERCADOPAGO_WEBHOOK_SECRET` no se exige (igual se relee el pago en MP).
 */
export function mpSignatureValid(opts: { secret: string; signature?: string; requestId?: string; dataId: string; nowMs?: number }): boolean {
  const parts = Object.fromEntries(
    (opts.signature || "").split(",").map((p) => p.split("=").map((x) => x.trim()) as [string, string])
  );
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  // Avisos viejos (más de 10 min) no: evita que se reenvíe uno capturado.
  const tsMs = Number(ts) < 1e12 ? Number(ts) * 1000 : Number(ts);
  if (!Number.isFinite(tsMs) || Math.abs((opts.nowMs ?? Date.now()) - tsMs) > 10 * 60_000) return false;
  let manifest = `id:${opts.dataId.toLowerCase()};`;
  if (opts.requestId) manifest += `request-id:${opts.requestId};`;
  manifest += `ts:${ts};`;
  const expected = createHmac("sha256", opts.secret).update(manifest).digest();
  const given = Buffer.from(v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Aviso de Mercado Pago de los pagos del plan (`notification_url` de cada cobro).
 * No confía en lo que llega: con el id vuelve a leer el pago en MP con el token de
 * NODO y recién ahí lo registra. Responde 200 a todo lo que no sea un pago nuestro
 * para que MP no reintente; si MP no respondió, 503 y MP vuelve a avisar.
 */
@Controller("webhooks/mercadopago")
export class MercadoPagoWebhookController {
  private readonly logger = new Logger(MercadoPagoWebhookController.name);

  constructor(private readonly payments: MercadoPagoPaymentsService) {}

  @Public()
  @Post()
  @HttpCode(200)
  async notify(
    @Body() body: unknown,
    @Query() query: Record<string, unknown>,
    @Headers("x-signature") signature?: string,
    @Headers("x-request-id") requestId?: string
  ) {
    const paymentId = mpNotificationPaymentId(body, query);
    if (!paymentId || !this.payments.enabled) return { received: true };
    const secret = (process.env.MERCADOPAGO_WEBHOOK_SECRET || "").trim();
    if (secret) {
      // MP firma con el id que va en la URL (data.id); si no vino ahí, con el del cuerpo.
      const dataId = String(query["data.id"] ?? paymentId);
      if (!mpSignatureValid({ secret, signature, requestId, dataId })) {
        this.logger.warn(`Aviso de Mercado Pago sin firma válida (pago ${paymentId}): ignorado`);
        return { received: true };
      }
    }
    try {
      return { received: true, result: await this.payments.sync(paymentId) };
    } catch (err) {
      this.logger.warn(`No se pudo leer el pago ${paymentId} de Mercado Pago: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Mercado Pago no respondió");
    }
  }
}
