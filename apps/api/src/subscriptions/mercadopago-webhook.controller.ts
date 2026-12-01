import { Body, Controller, HttpCode, Logger, Post, Query, ServiceUnavailableException } from "@nestjs/common";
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
  async notify(@Body() body: unknown, @Query() query: Record<string, unknown>) {
    const paymentId = mpNotificationPaymentId(body, query);
    if (!paymentId || !this.payments.enabled) return { received: true };
    try {
      return { received: true, result: await this.payments.sync(paymentId) };
    } catch (err) {
      this.logger.warn(`No se pudo leer el pago ${paymentId} de Mercado Pago: ${err instanceof Error ? err.message : String(err)}`);
      throw new ServiceUnavailableException("Mercado Pago no respondió");
    }
  }
}
