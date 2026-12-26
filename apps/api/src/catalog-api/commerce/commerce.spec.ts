import "reflect-metadata";
import { addUnits, allocateRefs, cartSignature, draftLines, findMainLine, lineIdOf, setUnits } from "./cart-lines";
import { buildCheckoutInput, supportsCheckout } from "./checkout-input";
import { PORTAL_GAP_MS, WriteLimits, CART_WRITES_PER_MINUTE } from "./write-limits";
import { confirmationState } from "./v1-checkout.service";
import { actingUserFor } from "../manage/catalog-api-manage.service";
import { parseScopes } from "../manage/config-input";
import { offerIdFor } from "../core/ids";

const LINE = { provider: "ELIT", externalId: "123", name: "Mouse", price: "10" };

describe("carrito v1: líneas del carrito del local", () => {
  it("agrega una línea nueva en la parte principal (online, sin esquema)", () => {
    const items = addUnits([], LINE, 2, 1000);
    expect(items).toEqual([{ ...LINE, qty: 2, addedAt: 1000, channel: "online", schemeId: null }]);
  });

  it("suma a la línea que ya estaba y refresca el precio, sin perder lo que guardó la web", () => {
    const prev = [{ ...LINE, price: "9", qty: 1, addedAt: 5, channel: "online", schemeId: null, by: { u1: 1 }, taxes: [{ kind: "iva" }] }];
    const [line] = addUnits(prev, { ...LINE, price: "10" }, 3) as Record<string, unknown>[];
    expect(line).toMatchObject({ qty: 4, price: "10", addedAt: 5, by: { u1: 1 }, taxes: [{ kind: "iva" }] });
  });

  it("no toca líneas de esquemas ni offline del mismo producto", () => {
    const prev = [
      { ...LINE, qty: 5, channel: "offline", schemeId: null },
      { ...LINE, qty: 7, channel: "online", schemeId: "sch_1" },
    ];
    const next = addUnits(prev, LINE, 1) as Record<string, unknown>[];
    expect(next).toHaveLength(3);
    expect(next.slice(0, 2)).toEqual(prev);
    expect(draftLines(next, "ELIT")).toEqual([{ code: "123", qty: 1, name: "Mouse" }]);
  });

  it("setUnits cambia la cantidad, 0 saca la línea y null si no estaba", () => {
    const items = addUnits([], LINE, 2);
    expect(setUnits(items, "ELIT", "123", 5)).toMatchObject([{ qty: 5 }]);
    expect(setUnits(items, "ELIT", "123", 0)).toEqual([]);
    expect(setUnits(items, "ELIT", "999", 1)).toBeNull();
    expect(findMainLine(items, "ELIT", "123")).not.toBeNull();
  });

  it("el id de la línea es el de la oferta de /v1/offers", () => {
    expect(lineIdOf(LINE)).toBe(offerIdFor("ELIT", "123"));
  });

  it("la firma no depende del orden pero sí de cantidades y distribuidor", () => {
    const a = cartSignature("ELIT", [{ code: "1", qty: 1 }, { code: "2", qty: 3 }]);
    expect(cartSignature("ELIT", [{ code: "2", qty: 3 }, { code: "1", qty: 1 }])).toBe(a);
    expect(cartSignature("ELIT", [{ code: "1", qty: 2 }, { code: "2", qty: 3 }])).not.toBe(a);
    expect(cartSignature("AIR", [{ code: "1", qty: 1 }, { code: "2", qty: 3 }])).not.toBe(a);
    expect(a).toMatch(/^cot_[0-9A-Za-z]{24}$/);
  });

  it("reparte las unidades entre referencias de la más vieja a la más nueva", () => {
    const refs = [
      { id: "b", qty: 2, createdAt: new Date(2000) },
      { id: "a", qty: 3, createdAt: new Date(1000) },
    ];
    expect(allocateRefs(6, refs)).toMatchObject({ refs: [{ id: "a", effective: 3 }, { id: "b", effective: 2 }], sinReferencia: 1 });
    // Alguien bajó la cantidad en la web: la última referencia queda con menos.
    expect(allocateRefs(4, refs)).toMatchObject({ refs: [{ id: "a", effective: 3 }, { id: "b", effective: 1 }], sinReferencia: 0 });
  });
});

describe("pedidos v1: opciones de cada distribuidor", () => {
  const lines = [{ code: "123", qty: 2, name: "Mouse" }];

  it("valida con el DTO de la pantalla de checkout", async () => {
    await expect(buildCheckoutInput("draft", "ELIT", lines, {})).rejects.toMatchObject({ code: "invalid_parameter" });
    await expect(buildCheckoutInput("draft", "ELIT", lines, { warehouse: 9 })).resolves.toEqual({ items: lines, warehouse: 9 });
    await expect(buildCheckoutInput("preview", "ELIT", lines, undefined)).resolves.toEqual({ items: lines });
  });

  it("no acepta productos ni campos desconocidos en opciones", async () => {
    await expect(buildCheckoutInput("draft", "ELIT", lines, { warehouse: 9, items: [] })).rejects.toMatchObject({ code: "invalid_parameter" });
    await expect(buildCheckoutInput("draft", "ELIT", lines, { warehouse: 9, background: false })).rejects.toMatchObject({ code: "invalid_parameter" });
    await expect(buildCheckoutInput("draft", "ELIT", lines, { warehouse: 9, otra: 1 })).rejects.toMatchObject({ code: "invalid_parameter" });
    await expect(buildCheckoutInput("draft", "ELIT", lines, [1])).rejects.toMatchObject({ code: "invalid_parameter" });
  });

  it("Air cotiza con los valores por defecto de la pantalla", async () => {
    await expect(buildCheckoutInput("preview", "AIR", lines, {})).resolves.toMatchObject({ pago: "01", entrega: "01" });
  });

  it("los distribuidores sin checkout directo no se confirman desde la API", async () => {
    expect(supportsCheckout("MASNET")).toBe(false);
    expect(supportsCheckout("NEW_BYTES")).toBe(true);
    await expect(buildCheckoutInput("draft", "MASNET" as never, lines, {})).rejects.toMatchObject({ code: "provider_not_orderable" });
  });

  it("estado de la confirmación según el pedido", () => {
    expect(confirmationState({ status: "PENDING", approvalStatus: "NOT_REQUIRED" })).toBe("enviando");
    expect(confirmationState({ status: "CREATED", approvalStatus: "NOT_REQUIRED" })).toBe("enviado");
    expect(confirmationState({ status: "FAILED", approvalStatus: "NOT_REQUIRED" })).toBe("fallido");
    expect(confirmationState({ status: "PENDING_APPROVAL", approvalStatus: "PENDING_APPROVAL" })).toBe("pendiente_aprobacion");
  });
});

describe("límites de escritura", () => {
  it("cotizar y confirmar: uno cada 20 s por distribuidor, por separado", () => {
    const limits = new WriteLimits();
    limits.portalCall("cotizar", "t", "ELIT", 0);
    expect(() => limits.portalCall("cotizar", "t", "ELIT", 1000)).toThrow(expect.objectContaining({ code: "too_soon" }));
    expect(() => limits.portalCall("confirmar", "t", "ELIT", 1000)).not.toThrow();
    expect(() => limits.portalCall("cotizar", "t", "AIR", 1000)).not.toThrow();
    expect(() => limits.portalCall("cotizar", "t", "ELIT", PORTAL_GAP_MS)).not.toThrow();
  });

  it("carrito: tope de cambios por minuto por key", () => {
    const limits = new WriteLimits();
    for (let i = 0; i < CART_WRITES_PER_MINUTE; i++) limits.cartWrite("k");
    expect(() => limits.cartWrite("k")).toThrow(expect.objectContaining({ code: "rate_limited" }));
  });
});

describe("claves con carrito y pedidos", () => {
  const owner = { userId: "dueño", tenantRole: "OWNER" as const };
  const admin = { userId: "admin", tenantRole: "ADMIN" as const };

  it("sin permisos de escritura no se ata a nadie", () => {
    expect(actingUserFor(owner, ["catalog:read", "orders:read"], null)).toBeNull();
  });

  it("solo el dueño da cart:write / orders:write y la key queda a su nombre", () => {
    expect(actingUserFor(owner, ["orders:write"], null)).toBe("dueño");
    expect(() => actingUserFor(admin, ["cart:write"], null)).toThrow(/Solo el dueño/);
  });

  it("otro integrante puede guardar la key sin sumar permisos de escritura", () => {
    const current = { scopes: ["cart:write", "catalog:read"], actingUserId: "dueño" };
    expect(actingUserFor(admin, ["cart:write"], current)).toBe("dueño");
    expect(() => actingUserFor(admin, ["cart:write", "orders:write"], current)).toThrow(/Solo el dueño/);
    expect(actingUserFor(admin, ["catalog:read"], current)).toBeNull();
  });

  it("los permisos de carrito y pedidos son solo para The Gamer Shop", () => {
    expect(() => parseScopes(["cart:write"], false)).toThrow();
    expect(() => parseScopes(["orders:write"], false)).toThrow();
    expect(parseScopes(["cart:write", "orders:write"], true)).toEqual(["cart:write", "orders:write"]);
  });
});
