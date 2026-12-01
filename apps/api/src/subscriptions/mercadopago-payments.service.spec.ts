import axios from "axios";
import { ConflictException } from "@nestjs/common";
import { classifyMpPayment, MercadoPagoPaymentsService } from "./mercadopago-payments.service";
import { mpNotificationPaymentId } from "./mercadopago-webhook.controller";

jest.mock("axios");
const mocked = axios as jest.Mocked<typeof axios>;

const approved = {
  id: 123456789,
  status: "approved",
  external_reference: "nodo-sub:t1",
  transaction_amount: 90200,
  currency_id: "ARS",
  date_approved: "2026-12-01T16:30:00.000-03:00",
  metadata: { amount_usd: 55, rate: 1640, plan: "CUSTOM" },
};

describe("qué hacer con un pago de Mercado Pago", () => {
  it("aprobado del plan: se registra con la cuota en dólares", () => {
    expect(classifyMpPayment(approved)).toMatchObject({
      kind: "register",
      tenantId: "t1",
      paymentId: "123456789",
      amountUsd: 55,
      amountArs: 90200,
      rate: 1640,
    });
  });

  it("sin metadata (cobro viejo): se registra igual, con la cuota del plan", () => {
    expect(classifyMpPayment({ ...approved, metadata: null })).toMatchObject({ kind: "register", amountUsd: null });
  });

  it("un cobro que no es del plan de NODO no se toca", () => {
    expect(classifyMpPayment({ ...approved, external_reference: "pedido-42" }).kind).toBe("ignore");
    expect(classifyMpPayment({ ...approved, external_reference: null }).kind).toBe("ignore");
  });

  it("pendiente espera; devuelto o contracargo se anula; rechazado se ignora", () => {
    expect(classifyMpPayment({ ...approved, status: "in_process" }).kind).toBe("wait");
    expect(classifyMpPayment({ ...approved, status: "refunded" }).kind).toBe("reverse");
    expect(classifyMpPayment({ ...approved, status: "charged_back" }).kind).toBe("reverse");
    expect(classifyMpPayment({ ...approved, status: "rejected" }).kind).toBe("ignore");
  });
});

describe("aviso de Mercado Pago", () => {
  it("toma el id del cuerpo o de la URL, solo de pagos", () => {
    expect(mpNotificationPaymentId({ type: "payment", data: { id: "123" } }, {})).toBe("123");
    expect(mpNotificationPaymentId({}, { topic: "payment", id: "456" })).toBe("456");
    expect(mpNotificationPaymentId({}, { type: "payment", "data.id": "789" })).toBe("789");
    expect(mpNotificationPaymentId({ type: "merchant_order", data: { id: "1" } }, {})).toBeNull();
    expect(mpNotificationPaymentId({ type: "payment", data: { id: "1; drop" } }, {})).toBeNull();
  });
});

describe("registro del pago", () => {
  const prisma = {
    tenant: { findUnique: jest.fn(async () => ({ id: "t1", name: "The gamer shop", contactEmail: null, contactPhone: null })) },
    subscriptionPayment: { findFirst: jest.fn(async (): Promise<unknown> => null), update: jest.fn() },
  };
  const subs = { registerPayment: jest.fn(async () => ({})) };
  const inbox = { record: jest.fn(async () => undefined) };
  const service = new MercadoPagoPaymentsService(prisma as never, subs as never, inbox as never);
  const prev = process.env.MERCADOPAGO_ACCESS_TOKEN;
  beforeEach(() => {
    process.env.MERCADOPAGO_ACCESS_TOKEN = "APP_USR-test";
  });
  afterEach(() => {
    process.env.MERCADOPAGO_ACCESS_TOKEN = prev;
    jest.clearAllMocks();
  });

  it("aprobado: lo registra como Mercado Pago, un mes, sin usuario, y avisa en la bandeja", async () => {
    mocked.get.mockResolvedValueOnce({ data: approved });
    await expect(service.sync("123456789")).resolves.toBe("registered");
    expect(subs.registerPayment).toHaveBeenCalledWith(
      { userId: null },
      "t1",
      expect.objectContaining({ provider: "MERCADOPAGO", externalReference: "123456789", amount: 55, months: 1 })
    );
    expect(inbox.record).toHaveBeenCalledWith(expect.objectContaining({ type: "PAYMENT_NOTICE", tenantId: "t1" }));
  });

  it("ya registrado (aviso repetido o la vuelta del comercio primero): no lo duplica", async () => {
    mocked.get.mockResolvedValueOnce({ data: approved });
    prisma.subscriptionPayment.findFirst.mockResolvedValueOnce({ id: "p1" });
    await expect(service.sync("123456789")).resolves.toBe("already");
    expect(subs.registerPayment).not.toHaveBeenCalled();
  });

  it("dos avisos a la vez: el segundo choca con el número único y no falla", async () => {
    mocked.get.mockResolvedValueOnce({ data: approved });
    subs.registerPayment.mockRejectedValueOnce(new ConflictException("Ya hay un pago registrado con esa referencia"));
    await expect(service.sync("123456789")).resolves.toBe("already");
  });

  it("el comercio solo puede activar con un pago suyo", async () => {
    mocked.get.mockResolvedValueOnce({ data: approved });
    await expect(service.sync("123456789", "otro")).resolves.toBe("ignored");
    expect(subs.registerPayment).not.toHaveBeenCalled();
  });

  it("un número que no es un pago de la cuenta de NODO: nada", async () => {
    mocked.get.mockRejectedValueOnce(Object.assign(new Error("404"), { isAxiosError: true, response: { status: 404 } }));
    mocked.isAxiosError.mockReturnValueOnce(true);
    await expect(service.sync("999")).resolves.toBe("ignored");
    expect(subs.registerPayment).not.toHaveBeenCalled();
  });

  it("devolución de un pago registrado: queda anulado y avisa, sin tocar el plan", async () => {
    mocked.get.mockResolvedValueOnce({ data: { ...approved, status: "refunded" } });
    prisma.subscriptionPayment.findFirst.mockResolvedValueOnce({ id: "p1", status: "PAID" });
    await expect(service.sync("123456789")).resolves.toBe("reversed");
    expect(prisma.subscriptionPayment.update).toHaveBeenCalledWith({ where: { id: "p1" }, data: { status: "REFUNDED" } });
    expect(subs.registerPayment).not.toHaveBeenCalled();
  });

  it("sin token no consulta nada", async () => {
    delete process.env.MERCADOPAGO_ACCESS_TOKEN;
    await expect(service.sync("123456789")).resolves.toBe("ignored");
    expect(mocked.get).not.toHaveBeenCalled();
  });
});

describe("controles del pago", () => {
  const base = {
    id: 1,
    status: "approved",
    external_reference: "nodo-sub:t1",
    transaction_amount: 90200,
    currency_id: "ARS",
    metadata: { amount_usd: 55, rate: 1640 },
  };
  it("en otra moneda o por menos de lo cobrado no activa", () => {
    expect(classifyMpPayment({ ...base, currency_id: "USD" }).kind).toBe("ignore");
    expect(classifyMpPayment({ ...base, transaction_amount: 1000 }).kind).toBe("ignore");
    expect(classifyMpPayment(base).kind).toBe("register");
  });
});

describe("firma del aviso de Mercado Pago", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createHmac } = require("node:crypto") as typeof import("node:crypto");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { mpSignatureValid } = require("./mercadopago-webhook.controller") as typeof import("./mercadopago-webhook.controller");
  const secret = "clave-de-prueba";
  const ts = String(Math.floor(Date.now() / 1000));
  const v1 = createHmac("sha256", secret).update(`id:123;request-id:req-1;ts:${ts};`).digest("hex");

  it("acepta la firma correcta y rechaza la cambiada, la vieja o la que falta", () => {
    expect(mpSignatureValid({ secret, signature: `ts=${ts},v1=${v1}`, requestId: "req-1", dataId: "123" })).toBe(true);
    expect(mpSignatureValid({ secret, signature: `ts=${ts},v1=${v1}`, requestId: "req-1", dataId: "124" })).toBe(false);
    expect(mpSignatureValid({ secret, signature: `ts=${ts},v1=${v1}`, requestId: "req-1", dataId: "123", nowMs: Date.now() + 3_600_000 })).toBe(false);
    expect(mpSignatureValid({ secret, signature: undefined, requestId: "req-1", dataId: "123" })).toBe(false);
  });
});
