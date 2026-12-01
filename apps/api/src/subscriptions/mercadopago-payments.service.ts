import { ConflictException, Injectable, Logger, Optional } from "@nestjs/common";
import axios from "axios";
import { InboxService } from "../inbox/inbox.service";
import { PrismaService } from "../prisma/prisma.service";
import { SubscriptionsService } from "./subscriptions.service";

const MP_PAYMENTS_URL = "https://api.mercadopago.com/v1/payments";
/** `external_reference` que arma el checkout del plan (ver MercadoPagoCheckoutService). */
export const SUBSCRIPTION_REFERENCE_PREFIX = "nodo-sub:";

/** Lo que nos importa de un pago de Mercado Pago (GET /v1/payments/:id). */
export interface MpPayment {
  id: number | string;
  status?: string | null;
  external_reference?: string | null;
  transaction_amount?: number | null;
  currency_id?: string | null;
  date_approved?: string | null;
  metadata?: Record<string, unknown> | null;
}

export type MpPaymentAction =
  | { kind: "register"; tenantId: string; paymentId: string; amountUsd: number | null; amountArs: number | null; rate: number | null; paidAt: Date }
  | { kind: "reverse"; tenantId: string; paymentId: string; status: string }
  | { kind: "wait"; tenantId: string; paymentId: string; status: string }
  | { kind: "ignore"; paymentId: string; reason: string };

const REVERSED = new Set(["refunded", "charged_back", "cancelled"]);
const WAITING = new Set(["pending", "in_process", "authorized", "in_mediation"]);

function positive(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Qué hacer con un pago según su estado y a qué comercio corresponde. Sin efectos: se testea solo. */
export function classifyMpPayment(payment: MpPayment): MpPaymentAction {
  const paymentId = String(payment.id);
  const ref = (payment.external_reference || "").trim();
  if (!ref.startsWith(SUBSCRIPTION_REFERENCE_PREFIX)) return { kind: "ignore", paymentId, reason: "no es un pago del plan de NODO" };
  const tenantId = ref.slice(SUBSCRIPTION_REFERENCE_PREFIX.length).trim();
  if (!tenantId) return { kind: "ignore", paymentId, reason: "sin comercio en la referencia" };
  const status = (payment.status || "").toLowerCase();
  if (status === "approved") {
    // MP devuelve la metadata con las claves en snake_case.
    const meta = payment.metadata ?? {};
    // Lo cobrado tiene que ser lo que armó NODO: pesos y, si se sabe, el importe del cobro.
    if ((payment.currency_id || "ARS").toUpperCase() !== "ARS") return { kind: "ignore", paymentId, reason: "moneda distinta de pesos" };
    const usd = positive(meta.amount_usd);
    const rate = positive(meta.rate);
    const paid = positive(payment.transaction_amount);
    if (usd != null && rate != null && (paid == null || paid + 1 < Math.ceil(usd * rate))) {
      return { kind: "ignore", paymentId, reason: "importe menor al del cobro" };
    }
    const paidAt = payment.date_approved ? new Date(payment.date_approved) : new Date();
    return {
      kind: "register",
      tenantId,
      paymentId,
      amountUsd: positive(meta.amount_usd),
      amountArs: positive(payment.transaction_amount),
      rate: positive(meta.rate),
      paidAt: Number.isNaN(paidAt.getTime()) ? new Date() : paidAt,
    };
  }
  if (REVERSED.has(status)) return { kind: "reverse", tenantId, paymentId, status };
  if (WAITING.has(status)) return { kind: "wait", tenantId, paymentId, status };
  return { kind: "ignore", paymentId, reason: `estado ${status || "desconocido"}` };
}

export type SyncResult = "registered" | "already" | "reversed" | "waiting" | "ignored";

const ars = (n: number) => `$ ${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;

/**
 * Pagos del plan por Mercado Pago: lee el pago en MP (con nuestro token, así que
 * solo ve cobros de la cuenta de NODO) y, si está aprobado, lo registra y activa
 * el plan como lo haría Administración a mano. Lo llaman el aviso de MP
 * (webhook) y la vuelta del comercio desde el checkout, lo que llegue primero;
 * el número de operación es único, así que nunca se registra dos veces.
 */
@Injectable()
export class MercadoPagoPaymentsService {
  private readonly logger = new Logger(MercadoPagoPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptions: SubscriptionsService,
    @Optional() private readonly inbox?: InboxService
  ) {}

  get enabled(): boolean {
    return !!(process.env.MERCADOPAGO_ACCESS_TOKEN || "").trim();
  }

  async fetch(paymentId: string): Promise<MpPayment | null> {
    const token = (process.env.MERCADOPAGO_ACCESS_TOKEN || "").trim();
    if (!token || !/^\d{1,20}$/.test(paymentId)) return null;
    try {
      const res = await axios.get<MpPayment>(`${MP_PAYMENTS_URL}/${paymentId}`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 15_000,
      });
      return res.data ?? null;
    } catch (err) {
      // 404: el número no es un pago de nuestra cuenta (o lo inventaron).
      if (axios.isAxiosError(err) && err.response?.status === 404) return null;
      throw err;
    }
  }

  /**
   * Sincroniza un pago. `onlyTenant`: si viene del comercio, solo se toca su propio pago.
   */
  async sync(paymentId: string, onlyTenant?: string): Promise<SyncResult> {
    const payment = await this.fetch(paymentId);
    if (!payment) return "ignored";
    const action = classifyMpPayment(payment);
    if (action.kind === "ignore") return "ignored";
    if (onlyTenant && action.tenantId !== onlyTenant) return "ignored";
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: action.tenantId },
      select: { id: true, name: true, contactEmail: true, contactPhone: true },
    });
    if (!tenant) return "ignored";

    if (action.kind === "wait") return "waiting";
    if (action.kind === "reverse") return this.reverse(action, tenant);

    const existing = await this.prisma.subscriptionPayment.findFirst({
      where: { provider: "MERCADOPAGO", externalReference: action.paymentId },
      select: { id: true },
    });
    if (existing) return "already";
    const detail = [
      action.amountArs != null ? `${ars(action.amountArs)} por Mercado Pago` : "Mercado Pago",
      action.rate != null ? `dólar oficial ${ars(action.rate)}` : null,
      `operación ${action.paymentId}`,
    ]
      .filter(Boolean)
      .join(" · ");
    try {
      await this.subscriptions.registerPayment({ userId: null }, action.tenantId, {
        provider: "MERCADOPAGO",
        externalReference: action.paymentId,
        // Sin metadata (cobro armado antes de este cambio) queda la cuota vigente del plan.
        amount: action.amountUsd ?? undefined,
        paidAt: action.paidAt.toISOString(),
        months: 1,
        notes: `Registrado solo: ${detail}`,
      });
    } catch (err) {
      // Lo registró en paralelo el aviso de MP o la vuelta del comercio.
      if (err instanceof ConflictException) return "already";
      throw err;
    }
    this.logger.log(`Pago de Mercado Pago ${action.paymentId} registrado para ${tenant.name}`);
    void this.inbox?.record({
      type: "PAYMENT_NOTICE",
      title: `${tenant.name} pagó con Mercado Pago (plan activado)`,
      message: "Se registró solo: no hace falta cargarlo a mano.",
      company: tenant.name,
      contactEmail: tenant.contactEmail,
      contactPhone: tenant.contactPhone,
      tenantId: tenant.id,
      data: {
        "Nº de operación": action.paymentId,
        "Importe en pesos": action.amountArs != null ? ars(action.amountArs) : null,
        "Importe en dólares": action.amountUsd != null ? `USD ${action.amountUsd}` : null,
      },
      notify: false,
    });
    return "registered";
  }

  /** Devolución o contracargo: el pago queda anulado y Administración decide qué hacer con el plan. */
  private async reverse(
    action: Extract<MpPaymentAction, { kind: "reverse" }>,
    tenant: { id: string; name: string; contactEmail: string | null; contactPhone: string | null }
  ): Promise<SyncResult> {
    const row = await this.prisma.subscriptionPayment.findFirst({
      where: { provider: "MERCADOPAGO", externalReference: action.paymentId, tenantId: tenant.id },
      select: { id: true, status: true },
    });
    if (!row || row.status !== "PAID") return "ignored";
    await this.prisma.subscriptionPayment.update({ where: { id: row.id }, data: { status: "REFUNDED" } });
    const label = action.status === "charged_back" ? "un contracargo" : action.status === "cancelled" ? "la cancelación" : "la devolución";
    void this.inbox?.record({
      type: "PAYMENT_NOTICE",
      title: `${tenant.name}: Mercado Pago informó ${label} de un pago del plan`,
      message: "El pago quedó anulado en el historial. El plan no se cambió: revisalo en Suscripciones.",
      company: tenant.name,
      contactEmail: tenant.contactEmail,
      contactPhone: tenant.contactPhone,
      tenantId: tenant.id,
      data: { "Nº de operación": action.paymentId, Estado: action.status },
    });
    return "reversed";
  }
}
