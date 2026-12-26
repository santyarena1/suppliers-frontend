// Carrito y pedidos por la API v1 contra un Postgres real con las migraciones aplicadas.
// Los portales de los distribuidores están simulados: nunca se cotiza ni se confirma de verdad.
// Se salta si no hay INTEGRATION_DB (ej.: postgresql://postgres@127.0.0.1:55432/nodo_test2).
import "reflect-metadata";
import { PrismaClient } from "@prisma/client";
import { CartService } from "../../cart/cart.service";
import { OrderApprovalService } from "../../orders/order-approval.service";
import { SaleMarginRulesService } from "../../pricing/sale-margin-rules.service";
import { TenantContextService } from "../../tenants/tenant-context.service";
import type { ApiPrincipal } from "../auth/api-principal";
import { CatalogSnapshotService } from "../core/catalog-snapshot.service";
import { offerIdFor } from "../core/ids";
import { OrdersApiService } from "../orders/orders-api.service";
import { ActingContextService } from "./acting-context.service";
import { V1CartService } from "./v1-cart.service";
import { V1CheckoutService } from "./v1-checkout.service";

const url = process.env.INTEGRATION_DB;
const d = url ? describe : describe.skip;
const TENANT = "v1-commerce-int-tenant";
const OWNER = "v1-commerce-int-owner";
const SELLER = "v1-commerce-int-seller";
const PROVIDER = "ELIT";

d("API v1: carrito y pedidos contra Postgres", () => {
  const prisma = new PrismaClient({ datasources: { db: { url: url ?? "postgresql://skip@localhost/skip" } } });
  const providers = { rulesByProvider: async () => new Map([[PROVIDER, { minStockThreshold: 0, zeroStockAction: "KEEP" }]]), providersHidingUnsynced: async () => new Set<string>() };
  const visibility = {
    listFor: async () => [{ provider: PROVIDER, name: "Elit", linked: true, platformHidden: false }],
    assertOrderable: jest.fn(async () => ({})),
  };
  const snapshots = new CatalogSnapshotService(prisma as never, providers as never, visibility as never, { getContext: async () => undefined } as never, new SaleMarginRulesService(prisma as never));
  const hub = { emitToUsers: jest.fn() };
  const cart = new CartService(prisma as never, hub as never);
  const tgs = { allowedTenantId: async () => TENANT };
  const ordersApi = new OrdersApiService(prisma as never, tgs as never, snapshots);
  const acting = new ActingContextService(new TenantContextService(prisma as never), ordersApi);
  const fx = { forKey: async () => ({ source: "oficial", rate: 1000, at: null, stale: false }) };
  const v1Cart = new V1CartService(prisma as never, cart, acting, snapshots, fx as never);
  const approval = new OrderApprovalService(prisma as never, visibility as never);

  // El "portal": cotiza a precio fijo y crea el pedido con número. Cuenta las llamadas.
  const portal = { quotes: 0, sends: 0, fail: false };
  const orders = {
    previewDraft: jest.fn(async (_ctx: unknown, _p: string, input: { items: { code: string; qty: number }[] }) => {
      portal.quotes += 1;
      return { items: input.items.map((i) => ({ ...i, price: 11 })), subtotal: 11, total: 13.31, currency: "USD", itemErrors: [] };
    }),
    sendDraft: jest.fn(async (_ctx: unknown, _p: string, input: { items: { code: string; qty: number }[] }, orderId: string) => {
      portal.sends += 1;
      if (portal.fail) throw new Error("Elit: sin stock");
      await prisma.providerOrder.update({
        where: { id: orderId },
        data: { status: "CREATED", invidOrderNumber: `E-${portal.sends}`, items: input.items.map((i) => ({ ...i, name: "Producto", price: 11 })), total: 13.31 },
      });
    }),
  };
  const checkout = new V1CheckoutService(prisma as never, acting, cart, v1Cart, orders as never, approval, ordersApi);

  const principal = (over: Partial<ApiPrincipal> = {}): ApiPrincipal => ({
    clientId: "v1-commerce-client",
    clientName: "AcuStock",
    publicKey: "nodo_pk_x",
    scopes: ["cart:write", "orders:write", "orders:read"],
    rateLimitPerMinute: 120,
    tenantId: TENANT,
    tenantName: "TGS prueba",
    plan: "PRO",
    catalogTenantId: TENANT,
    config: {} as never,
    createdAt: new Date(),
    expiresAt: null,
    actingUserId: OWNER,
    ...over,
  });

  async function cleanup() {
    await prisma.apiOrderEvent.deleteMany({ where: { tenantId: TENANT } }).catch(() => undefined);
    await prisma.apiOrderState.deleteMany({ where: { tenantId: TENANT } });
    await prisma.apiOrderTracker.deleteMany({ where: { tenantId: TENANT } });
    await prisma.providerOrder.deleteMany({ where: { tenantId: TENANT } });
    await prisma.apiCartRef.deleteMany({ where: { tenantId: TENANT } });
    await prisma.orgCart.deleteMany({ where: { tenantId: TENANT } });
    await prisma.tenantProductOffer.deleteMany({ where: { tenantId: TENANT } });
    await prisma.providerSyncCache.deleteMany({ where: { provider: PROVIDER, externalId: { startsWith: "v1c-" } } });
    await prisma.tenantMembership.deleteMany({ where: { tenantId: TENANT } });
    await prisma.subscription.deleteMany({ where: { tenantId: TENANT } });
    await prisma.tenant.deleteMany({ where: { id: TENANT } });
    await prisma.user.deleteMany({ where: { id: { in: [OWNER, SELLER] } } });
  }

  beforeAll(async () => {
    await cleanup();
    await prisma.tenant.create({ data: { id: TENANT, name: "TGS prueba", type: "RETAILER", plan: "PRO" } });
    await prisma.subscription.create({
      data: { tenantId: TENANT, status: "ACTIVE", catalogApiAddon: true, nextBillingAt: new Date(Date.now() + 10 * 86_400_000) },
    });
    await prisma.user.create({ data: { id: OWNER, username: "v1c-dueno", email: "v1c-dueno@example.com" } });
    await prisma.user.create({ data: { id: SELLER, username: "v1c-vendedor", email: "v1c-vendedor@example.com" } });
    await prisma.tenantMembership.create({ data: { tenantId: TENANT, userId: OWNER, role: "OWNER" } });
    await prisma.tenantMembership.create({ data: { tenantId: TENANT, userId: SELLER, role: "SELLER" } });
    for (const [id, price] of [["v1c-1", 10], ["v1c-2", 50]] as const) {
      await prisma.providerSyncCache.create({ data: { provider: PROVIDER, externalId: id, name: `Producto ${id}`, brand: "ASUS", raw: { iva: 21 } } });
      await prisma.tenantProductOffer.create({ data: { tenantId: TENANT, provider: PROVIDER, externalId: id, price, ivaPercent: 21, stock: 5, currency: "USD" } });
    }
    // La web ya tenía otra línea del mismo distribuidor (sin referencia) y algo offline.
    await prisma.orgCart.create({
      data: {
        tenantId: TENANT,
        items: [
          { provider: PROVIDER, externalId: "v1c-2", name: "Producto v1c-2", price: "50", qty: 1, channel: "online", schemeId: null, by: { [SELLER]: 1 } },
          { provider: PROVIDER, externalId: "v1c-2", name: "Producto v1c-2", price: "50", qty: 4, channel: "offline", schemeId: null },
        ],
        schemes: [],
      },
    });
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it("sin cart:write o con la key atada a alguien que no es el dueño, no entra", async () => {
    await expect(v1Cart.get(principal({ scopes: ["orders:read"] }))).rejects.toMatchObject({ code: "insufficient_scope" });
    await expect(v1Cart.get(principal({ actingUserId: null }))).rejects.toMatchObject({ code: "acting_user_invalid" });
    await expect(v1Cart.get(principal({ actingUserId: SELLER }))).rejects.toMatchObject({ code: "acting_user_invalid" });
    await expect(v1Cart.get(principal({ tenantId: "otro" }))).rejects.toMatchObject({ code: "orders_unavailable" });
  });

  it("agrega por oferta con referencia; repetir la Idempotency-Key no suma dos veces", async () => {
    const offer = offerIdFor(PROVIDER, "v1c-1");
    const first = await v1Cart.add(principal(), { oferta: offer, cantidad: 2, referencia: "acu:vi:1", solicitado_por: "mariano", precio_visto: 10 }, "acu:add:1");
    expect(first.meta).toMatchObject({ repetido: false, linea: offer, ya_estaba_en_carrito: false });
    const again = await v1Cart.add(principal(), { oferta: offer, cantidad: 2, referencia: "acu:vi:1" }, "acu:add:1");
    expect(again.meta).toMatchObject({ repetido: true });

    await v1Cart.add(principal(), { distribuidor: PROVIDER, codigo: "v1c-2", cantidad: 1, referencia: "acu:vi:2", solicitado_por: "lucia" }, "acu:add:2");

    const view = await v1Cart.get(principal());
    const elit = view.data.distribuidores.find((x) => x.distribuidor.clave === PROVIDER)!;
    const l1 = elit.lineas.find((l) => l.codigo === "v1c-1")!;
    const l2 = elit.lineas.find((l) => l.codigo === "v1c-2")!;
    expect(l1).toMatchObject({ id: offer, cantidad: 2, costo_al_agregar: 10, costo_hoy: 10, sin_referencia: 0 });
    expect(l1.referencias).toMatchObject([{ referencia: "acu:vi:1", solicitado_por: "mariano", cantidad: 2, precio_visto: 10 }]);
    // Se sumó a la línea online que tenía la web; la offline no se tocó.
    expect(l2).toMatchObject({ cantidad: 2, sin_referencia: 1 });
    expect(l2.referencias).toMatchObject([{ referencia: "acu:vi:2", cantidad: 1 }]);
    expect(elit.unidades).toBe(4);

    const stored = await prisma.orgCart.findUniqueOrThrow({ where: { tenantId: TENANT } });
    const items = stored.items as Record<string, unknown>[];
    expect(items.find((i) => i.externalId === "v1c-2" && i.channel === "offline")).toMatchObject({ qty: 4 });
    // El autor de lo agregado es el dueño (la key compra en su nombre); lo del vendedor sigue a su nombre.
    expect(items.find((i) => i.externalId === "v1c-2" && i.channel === "online")).toMatchObject({ qty: 2, by: { [SELLER]: 1, [OWNER]: 1 } });
    expect(hub.emitToUsers).toHaveBeenCalled();
  });

  it("PATCH y DELETE por referencia mueven solo esas unidades", async () => {
    const view = await v1Cart.get(principal());
    const ref = view.data.distribuidores[0].lineas.find((l) => l.codigo === "v1c-1")!.referencias[0];
    const patched = await v1Cart.update(principal(), ref.id, 3);
    expect(patched.data.distribuidores[0].lineas.find((l) => l.codigo === "v1c-1")).toMatchObject({ cantidad: 3 });
    await expect(v1Cart.update(principal(), offerIdFor(PROVIDER, "nada"), 1)).rejects.toMatchObject({ code: "not_found" });
    const back = await v1Cart.update(principal(), ref.id, 2);
    expect(back.data.distribuidores[0].lineas.find((l) => l.codigo === "v1c-1")).toMatchObject({ cantidad: 2 });
  });

  it("cotiza en vivo y devuelve la firma; confirmar con otra firma da cart_changed", async () => {
    const quote = await checkout.quote(principal(), { distribuidor: PROVIDER });
    expect(quote.data.cotizacion).toMatch(/^cot_/);
    expect(quote.data.renglones).toEqual(
      expect.arrayContaining([expect.objectContaining({ codigo: "v1c-1", cantidad: 2, precio_unitario: 11 })])
    );
    // Cotizar de nuevo enseguida: frenado antes de llegar al portal.
    await expect(checkout.quote(principal(), { distribuidor: PROVIDER })).rejects.toMatchObject({ code: "too_soon" });
    expect(portal.quotes).toBe(1);

    await expect(
      checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion: "cot_otra", opciones: { warehouse: 9 } }, "acu:conf:1")
    ).rejects.toMatchObject({ code: "cart_changed" });
    await expect(checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion: quote.data.cotizacion, opciones: {} }, "acu:conf:1")).rejects.toMatchObject({
      code: "invalid_parameter",
    });
    await expect(checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion: quote.data.cotizacion }, undefined)).rejects.toMatchObject({
      code: "idempotency_key_required",
    });
    expect(portal.sends).toBe(0);
  });

  it("confirma una sola vez: la referencia viaja al pedido y repetir la clave no lo vuelve a mandar", async () => {
    const view = await v1Cart.get(principal());
    const lines = view.data.distribuidores[0].lineas.map((l) => ({ code: l.codigo, qty: l.cantidad }));
    const { cartSignature } = await import("./cart-lines");
    const cotizacion = cartSignature(PROVIDER, lines);

    const sent = await checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion, opciones: { warehouse: 9 } }, "acu:conf:2");
    expect(sent.status).toBe(201);
    expect(sent.body.data).toMatchObject({ estado: "enviado", numero_pedido_distribuidor: "E-1", idempotency_key: "acu:conf:2" });
    expect(sent.body.data.renglones).toEqual(
      expect.arrayContaining([
        { codigo: "v1c-1", cantidad: 2, referencia: "acu:vi:1", solicitado_por: "mariano" },
        { codigo: "v1c-2", cantidad: 1, referencia: "acu:vi:2", solicitado_por: "lucia" },
      ])
    );
    expect(portal.sends).toBe(1);

    const replay = await checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion, opciones: { warehouse: 9 } }, "acu:conf:2");
    expect(replay.status).toBe(200);
    expect(replay.body.meta.repetido).toBe(true);
    expect(portal.sends).toBe(1);

    // Las referencias que viajaron se consumen (el carrito lo concilia CartService al ver el pedido creado).
    await new Promise((r) => setTimeout(r, 300));
    expect(await prisma.apiCartRef.count({ where: { tenantId: TENANT } })).toBe(0);
    await cart.reconcileOrders(TENANT);
    const after = await v1Cart.get(principal());
    expect(after.data.distribuidores).toEqual([]);

    // GET /v1/pedidos/{id}: cada renglón trae sus referencias y el pedido dice que salió por la API.
    const order = await ordersApi.get(principal(), sent.body.data.id);
    expect(order).toMatchObject({ estado: "enviado", origen: "api", idempotency_key: "acu:conf:2" });
    expect(order.renglones.find((r) => r.codigo_distribuidor === "v1c-1")?.referencias).toEqual([{ referencia: "acu:vi:1", solicitado_por: "mariano", cantidad: 2 }]);
  });

  it("si el portal falla queda fallido, sin reintento; la misma clave devuelve el fallo", async () => {
    await v1Cart.add(principal(), { oferta: offerIdFor(PROVIDER, "v1c-1"), cantidad: 1, referencia: "acu:vi:3" }, "acu:add:3");
    const { cartSignature } = await import("./cart-lines");
    const cotizacion = cartSignature(PROVIDER, [{ code: "v1c-1", qty: 1 }]);
    portal.fail = true;
    // Otra confirmación del mismo distribuidor hace menos de 20 s: hay que esperar.
    await expect(checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion, opciones: { warehouse: 9 } }, "acu:conf:3")).rejects.toMatchObject({ code: "too_soon" });
    v1Cart.limits["lastPortalCall"].clear();

    const failed = await checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion, opciones: { warehouse: 9 } }, "acu:conf:3");
    expect(failed.body.data).toMatchObject({ estado: "fallido", error: "Elit: sin stock" });
    const sends = portal.sends;
    const replay = await checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion, opciones: { warehouse: 9 } }, "acu:conf:3");
    expect(replay.body.data.estado).toBe("fallido");
    expect(portal.sends).toBe(sends);
    // La referencia sigue en el carrito: no salió el pedido.
    expect(await prisma.apiCartRef.count({ where: { tenantId: TENANT, referencia: "acu:vi:3" } })).toBe(1);
    portal.fail = false;
  });

  it("con un pedido del mismo distribuidor todavía mandándose, otra clave no lo repite", async () => {
    const { cartSignature } = await import("./cart-lines");
    const cotizacion = cartSignature(PROVIDER, [{ code: "v1c-1", qty: 1 }]);
    const pending = await prisma.providerOrder.create({
      data: { userId: OWNER, tenantId: TENANT, provider: PROVIDER, status: "PENDING", paymentOption: "", items: [], addressSnapshot: {}, apiIdempotencyKey: "acu:conf:lento" },
    });
    v1Cart.limits["lastPortalCall"].clear();
    const sends = portal.sends;
    await expect(checkout.confirm(principal(), { distribuidor: PROVIDER, cotizacion, opciones: { warehouse: 9 } }, "acu:conf:4")).rejects.toMatchObject({
      code: "order_in_progress",
      details: { pedido: pending.id },
    });
    expect(portal.sends).toBe(sends);
    await prisma.providerOrder.delete({ where: { id: pending.id } });
  });
});
