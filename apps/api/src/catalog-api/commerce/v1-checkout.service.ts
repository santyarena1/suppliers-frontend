import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { providerLabel, type Provider } from "@nodo/shared";
import { CartService } from "../../cart/cart.service";
import { normalizeApprovalQuote } from "../../orders/approval-quote";
import { OrderApprovalService } from "../../orders/order-approval.service";
import { OrdersService } from "../../orders/orders.service";
import { PrismaService } from "../../prisma/prisma.service";
import type { TenantContext } from "../../tenants/tenant-context.service";
import type { ApiPrincipal } from "../auth/api-principal";
import { Errors } from "../core/api-error";
import { OrdersApiService } from "../orders/orders-api.service";
import { ActingContextService } from "./acting-context.service";
import { cartSignature, draftLines, type DraftLine } from "./cart-lines";
import { buildCheckoutInput, supportsCheckout } from "./checkout-input";
import { V1CartService } from "./v1-cart.service";

/** Letras, números y `: _ - .`; ej. `acu:conf:ELIT:2026-12-26:9f2c…`. */
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9:_\-.]{8,120}$/;
/** Cuánto espera POST /v1/pedidos a que el portal conteste antes de responder «enviando». */
const WAIT_FOR_PORTAL_MS = 25_000;
const POLL_MS = 1_000;
/** Pedidos de las últimas horas que se muestran al cotizar, para no pedir dos veces lo mismo. */
const RECENT_HOURS = 6;
/** Un envío «PENDING» más viejo que esto ya no frena otra confirmación (el proceso se cortó). */
const IN_FLIGHT_MS = 15 * 60_000;

export interface QuoteInput {
  distribuidor: string;
  opciones?: Record<string, unknown>;
}

export interface ConfirmInput extends QuoteInput {
  /** `cotizacion` que devolvió POST /v1/pedidos/cotizar (firma de productos y cantidades). */
  cotizacion: string;
  notas?: string;
}

const CONFIRMATION_SELECT = {
  id: true,
  provider: true,
  status: true,
  approvalStatus: true,
  invidOrderNumber: true,
  invidWebOrderNumber: true,
  total: true,
  errorMessage: true,
  apiIdempotencyKey: true,
  apiLineRefs: true,
  createdAt: true,
} satisfies Prisma.ProviderOrderSelect;

type ConfirmationRow = Prisma.ProviderOrderGetPayload<{ select: typeof CONFIRMATION_SELECT }>;

/** Estado de una confirmación por API: lo que pasó con el envío al portal. */
export function confirmationState(row: Pick<ConfirmationRow, "status" | "approvalStatus">) {
  if (row.approvalStatus === "PENDING_APPROVAL") return "pendiente_aprobacion" as const;
  if (row.approvalStatus === "REJECTED" || row.status === "REJECTED") return "rechazado" as const;
  if (row.status === "CREATED") return "enviado" as const;
  if (row.status === "FAILED") return "fallido" as const;
  return "enviando" as const;
}

/**
 * `POST /v1/pedidos/cotizar` y `POST /v1/pedidos`. Arman el pedido con las líneas
 * principales del carrito de un distribuidor y usan el mismo camino que la
 * aprobación de un pedido retenido (OrdersService), en nombre del dueño.
 *
 * Reglas (límites de los distribuidores): cada llamada es una acción explícita
 * de una persona; NODO nunca reintenta. Repetir la misma Idempotency-Key devuelve
 * el resultado guardado, también si falló: para volver a intentar hace falta una
 * clave nueva.
 */
@Injectable()
export class V1CheckoutService {
  private readonly logger = new Logger(V1CheckoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly acting: ActingContextService,
    private readonly cart: CartService,
    private readonly v1Cart: V1CartService,
    private readonly orders: OrdersService,
    private readonly approval: OrderApprovalService,
    private readonly ordersApi: OrdersApiService
  ) {}

  async quote(principal: ApiPrincipal, input: QuoteInput) {
    const ctx = await this.acting.forPrincipal(principal, "orders:write");
    const provider = this.provider(input.distribuidor);
    const lines = await this.linesFor(principal.tenantId, provider);
    const draft = await buildCheckoutInput("preview", provider, lines, input.opciones);
    this.v1Cart.limits.portalCall("cotizar", principal.tenantId, provider);

    const preview = await this.orders.previewDraft(ctx, provider, draft);
    const quote = normalizeApprovalQuote(preview);
    const recent = (await this.cart.recentOrders(ctx, RECENT_HOURS)).filter((o) => o.provider === provider);
    const codes = new Set(lines.map((l) => l.code));
    return {
      data: {
        distribuidor: { clave: provider, nombre: providerLabel(provider) ?? provider },
        cotizacion: cartSignature(provider, lines),
        cotizado: new Date().toISOString(),
        moneda: quote.currency,
        renglones: lines.map((line) => {
          const q = quote.lines.find((l) => l.code === line.code);
          return {
            codigo: line.code,
            nombre: q?.name || line.name,
            cantidad: line.qty,
            precio_unitario: q?.price ?? null,
            subtotal: q?.subtotal ?? null,
          };
        }),
        subtotal: quote.subtotal,
        total: quote.total,
        problemas: quote.problems.map((p) => ({ codigo: p.code, mensaje: p.message })),
        pedidos_recientes: recent.map((o) => ({
          id: o.id,
          estado: o.status,
          fecha: o.createdAt,
          numero_pedido_distribuidor: o.orderNumber,
          por: o.byUsername,
          mismos_productos: o.items.filter((i) => codes.has(i.code)).map((i) => ({ codigo: i.code, cantidad: i.qty })),
        })),
        /** Respuesta del distribuidor tal como la ve la web (depósitos, formas de pago, direcciones, envío). */
        detalle_distribuidor: preview,
      },
    };
  }

  async confirm(principal: ApiPrincipal, input: ConfirmInput, idempotencyKey: string | undefined) {
    const ctx = await this.acting.forPrincipal(principal, "orders:write");
    const key = idempotencyKey?.trim();
    if (!key || !IDEMPOTENCY_KEY_PATTERN.test(key)) throw Errors.idempotencyKeyRequired();
    const provider = this.provider(input.distribuidor);

    // Misma clave: lo que ya pasó, sin volver a mandar nada al portal.
    const existing = await this.byKey(principal.tenantId, key);
    if (existing) return this.replay(principal, existing, provider);

    if (!input.cotizacion) throw Errors.invalidParameter("Falta `cotizacion`: primero cotizá con POST /v1/pedidos/cotizar.");
    // Lo que ya salió (desde la web o la API) deja de estar en el carrito antes de leerlo.
    await this.cart.reconcileOrders(principal.tenantId);
    const lines = await this.linesFor(principal.tenantId, provider);
    const signature = cartSignature(provider, lines);
    if (signature !== input.cotizacion) throw Errors.cartChanged({ cotizacion_actual: signature });
    const draft = await buildCheckoutInput("draft", provider, lines, input.opciones);
    if (input.notas?.trim()) draft.notes = draft.notes ?? input.notas.trim().slice(0, 500);
    this.v1Cart.limits.portalCall("confirmar", principal.tenantId, provider);

    const refs = await this.v1Cart.refsForOrder(principal.tenantId, provider, lines);
    const lineRefs = refs.map(({ id: _id, consumida: _c, ...r }) => r);

    // Mismo control que la web: permiso, distribuidor habilitado y, si hiciera falta, aprobación.
    const held = await this.approval.hold(ctx, ctx.userId, provider, draft);
    if (held) {
      await this.prisma.providerOrder.update({
        where: { id: held.id },
        data: { apiClientId: principal.clientId, apiIdempotencyKey: key, apiLineRefs: lineRefs as Prisma.InputJsonValue },
      });
      return this.respond(principal, (await this.byKey(principal.tenantId, key))!, false);
    }

    let order: ConfirmationRow;
    try {
      // Candado por comercio y distribuidor, en la base (vale para cualquier instancia de la API):
      // mirar si hay un envío en curso y guardar el nuevo es un solo paso. Si no, dos claves
      // distintas casi a la vez mandarían el mismo carrito dos veces.
      order = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`v1confirm:${principal.tenantId}:${provider}`}))`;
        const inFlight = await tx.providerOrder.findFirst({
          where: { tenantId: principal.tenantId, provider, status: "PENDING", createdAt: { gte: new Date(Date.now() - IN_FLIGHT_MS) } },
          select: { id: true, apiIdempotencyKey: true },
        });
        if (inFlight) throw Errors.orderInProgress({ pedido: inFlight.id, idempotency_key: inFlight.apiIdempotencyKey });
        return tx.providerOrder.create({
          data: {
            userId: ctx.userId,
            tenantId: ctx.tenantId,
            createdByUserId: ctx.userId,
            provider,
            status: "PENDING",
            paymentOption: "",
            notes: typeof draft.notes === "string" ? draft.notes : null,
            items: lines as unknown as Prisma.InputJsonValue,
            addressSnapshot: {},
            draftInput: draft as Prisma.InputJsonValue,
            channel: "ONLINE",
            apiClientId: principal.clientId,
            apiIdempotencyKey: key,
            apiLineRefs: lineRefs as Prisma.InputJsonValue,
          },
          select: CONFIRMATION_SELECT,
        });
      });
    } catch (err) {
      // Dos llamadas con la misma clave a la vez: sale una sola.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const twin = await this.byKey(principal.tenantId, key);
        if (twin) return this.replay(principal, twin, provider);
      }
      throw err;
    }

    this.sendInBackground(ctx, provider, draft, order.id, refs);
    return this.respond(principal, await this.waitForPortal(order), false);
  }

  /** El envío al portal sigue aunque se corte la conexión del integrador. Un solo intento. */
  private sendInBackground(
    ctx: TenantContext,
    provider: Provider,
    draft: Record<string, unknown>,
    orderId: string,
    refs: { id: string; consumida: number }[]
  ) {
    setImmediate(() => {
      this.orders
        .sendDraft(ctx, provider, draft, orderId)
        .then(async () => {
          const row = await this.prisma.providerOrder.findUnique({ where: { id: orderId }, select: { status: true } });
          if (row?.status === "CREATED") {
            await this.v1Cart.consumeRefs(refs);
            await this.cart.reconcileOrders(ctx.tenantId);
          }
          await this.ordersApi.refresh(ctx.tenantId).catch(() => 0);
        })
        .catch(async (err: unknown) => {
          const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
          this.logger.warn(`Pedido API ${orderId} (${provider}): ${message}`);
          await this.prisma.providerOrder
            .updateMany({ where: { id: orderId, status: "PENDING" }, data: { status: "FAILED", errorMessage: message } })
            .catch((e: unknown) => this.logger.error(String(e)));
        });
    });
  }

  private async waitForPortal(order: ConfirmationRow): Promise<ConfirmationRow> {
    const until = Date.now() + WAIT_FOR_PORTAL_MS;
    let row = order;
    while (confirmationState(row) === "enviando" && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      row = (await this.prisma.providerOrder.findUnique({ where: { id: order.id }, select: CONFIRMATION_SELECT })) ?? row;
    }
    return row;
  }

  private replay(principal: ApiPrincipal, row: ConfirmationRow, provider: Provider) {
    if (row.provider !== provider) {
      throw Errors.invalidParameter("Esa Idempotency-Key ya se usó para un pedido de otro distribuidor.", { pedido: row.id });
    }
    return this.respond(principal, row, true);
  }

  private async respond(principal: ApiPrincipal, row: ConfirmationRow, repetido: boolean) {
    const estado = confirmationState(row);
    let pedido: unknown = null;
    if (principal.scopes.includes("orders:read") && estado !== "enviando" && estado !== "fallido") {
      pedido = await this.ordersApi.get(principal, row.id).catch(() => null);
    }
    return {
      status: estado === "enviando" ? 202 : repetido ? 200 : 201,
      body: {
        data: {
          id: row.id,
          idempotency_key: row.apiIdempotencyKey,
          distribuidor: { clave: row.provider, nombre: providerLabel(row.provider as Provider) ?? row.provider },
          estado,
          numero_pedido_distribuidor: row.invidOrderNumber ?? null,
          total: row.total == null ? null : Number(row.total),
          error: estado === "fallido" ? row.errorMessage ?? "El distribuidor no confirmó el pedido" : null,
          renglones: Array.isArray(row.apiLineRefs) ? row.apiLineRefs : [],
          creado: row.createdAt.toISOString(),
          /** El pedido como en GET /v1/pedidos/{id} (con `orders:read`, cuando ya existe). */
          pedido,
        },
        meta: { repetido },
      },
    };
  }

  private byKey(tenantId: string, key: string) {
    return this.prisma.providerOrder.findUnique({
      where: { tenantId_apiIdempotencyKey: { tenantId, apiIdempotencyKey: key } },
      select: CONFIRMATION_SELECT,
    });
  }

  private provider(raw: string): Provider {
    const key = String(raw ?? "").trim().toUpperCase();
    if (!key) throw Errors.invalidParameter("Falta `distribuidor` (ej. ELIT, NEW_BYTES).");
    if (!supportsCheckout(key)) throw Errors.providerNotOrderable(`Los pedidos a ${key} no se confirman desde NODO.`);
    return key;
  }

  private async linesFor(tenantId: string, provider: Provider): Promise<DraftLine[]> {
    const lines = draftLines((await this.cart.orgCartItems(tenantId)).items, provider);
    if (lines.length === 0) throw Errors.providerNotOrderable(`No hay productos de ${providerLabel(provider) ?? provider} en el carrito.`);
    return lines;
  }
}
