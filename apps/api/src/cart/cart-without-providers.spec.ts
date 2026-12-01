import { cartWithoutProviders } from "./cart.service";

describe("cartWithoutProviders", () => {
  const demo = new Set(["LIST_DEMO_NORTE", "LIST_DEMO_SUR"]);

  it("saca solo los renglones de esos distribuidores", () => {
    const lines = [
      { provider: "LIST_DEMO_SUR", externalId: "a" },
      { provider: "ELIT", externalId: "b" },
      { provider: "LIST_DEMO_NORTE", externalId: "c" },
    ];
    expect(cartWithoutProviders(lines, demo)).toEqual([{ provider: "ELIT", externalId: "b" }]);
  });

  it("con algo que no es una lista devuelve vacío", () => {
    expect(cartWithoutProviders(null, demo)).toEqual([]);
    expect(cartWithoutProviders({}, demo)).toEqual([]);
  });

  it("deja los renglones sin distribuidor", () => {
    expect(cartWithoutProviders([null, { externalId: "x" }], demo)).toEqual([null, { externalId: "x" }]);
  });
});
