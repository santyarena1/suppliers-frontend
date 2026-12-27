import { matchProducts, nameScore, normCode, MATCH_SCORES } from "./product-match";
import { parseCodes } from "./product-match.service";
import type { ProductGroup } from "./projection";
import type { CatalogRow } from "./catalog-row";

function row(over: Partial<CatalogRow>): CatalogRow {
  return {
    offerId: `off_${over.provider}_${over.externalId}`,
    provider: "ELIT",
    externalId: "1",
    groupKey: "g",
    productId: "prd_x",
    sku: null,
    partNumber: null,
    ean: null,
    name: "",
    brand: null,
    ...over,
  } as CatalogRow;
}

function group(productId: string, rows: CatalogRow[]): ProductGroup {
  return { productId, rows: rows.map((r) => ({ row: r, price: 0 })), lead: rows[0], minPrice: 0, updatedAt: new Date(), searchText: "" } as unknown as ProductGroup;
}

const RTX = group("prd_rtx", [
  row({ provider: "ELIT", externalId: "18636", sku: "MSI-4060", partNumber: "RTX 4060 VENTUS 2X BLACK 8G OC", ean: "4719072995516", name: "Placa de video MSI GeForce RTX 4060 Ventus 2X Black 8GB OC", brand: "MSI" }),
  row({ provider: "NEW_BYTES", externalId: "108613", name: "VGA MSI RTX 4060 VENTUS 2X 8G", brand: "MSI" }),
]);
const RTX_TI = group("prd_rtxti", [
  row({ provider: "AIR", externalId: "A-77", partNumber: "RTX 4060 Ti VENTUS 2X 8G", name: "Placa de video MSI GeForce RTX 4060 Ti Ventus 2X 8GB", brand: "MSI" }),
]);
const MOUSE = group("prd_mouse", [row({ provider: "ELIT", externalId: "555", name: "Mouse Logitech G203 Lightsync negro", brand: "Logitech" })]);
const ALL = [MOUSE, RTX_TI, RTX];
const base = { codigos: [] as [string, string][], vinculadas: new Set<string>() };

describe("GET /v1/products/match", () => {
  it("el código de un distribuidor lleva al producto, con su motivo", () => {
    const [hit] = matchProducts(ALL, { ...base, codigos: [["new_bytes", "108613"]] }, 3);
    expect(hit.group.productId).toBe("prd_rtx");
    expect(hit.puntaje).toBe(MATCH_SCORES.codigo_distribuidor);
    expect(hit.motivos[0]).toMatchObject({ motivo: "codigo_distribuidor", detalle: "mismo código NEW_BYTES 108613" });
  });

  it("el código del distribuidor también se compara con su SKU y part number", () => {
    expect(matchProducts(ALL, { ...base, codigos: [["ELIT", "msi-4060"]] }, 1)[0].group.productId).toBe("prd_rtx");
    // El código de un distribuidor no sirve para otro.
    expect(matchProducts(ALL, { ...base, codigos: [["AIR", "18636"]] }, 1)).toEqual([]);
  });

  it("EAN (con o sin ceros, con guiones) y part number con marca", () => {
    expect(matchProducts(ALL, { ...base, ean: "4-719072-995516" }, 1)[0]).toMatchObject({ puntaje: MATCH_SCORES.ean });
    const pn = matchProducts(ALL, { ...base, partNumber: "rtx4060-ventus-2x-black-8g-oc", marca: "msi" }, 1)[0];
    expect(pn).toMatchObject({ puntaje: MATCH_SCORES.part_number_marca });
    expect(matchProducts(ALL, { ...base, partNumber: "RTX 4060 VENTUS 2X BLACK 8G OC", marca: "ASUS" }, 1)[0].puntaje).toBe(MATCH_SCORES.part_number);
  });

  it("la ficha que NODO ya vinculó al producto de AcuStock gana, y varias señales suman un poco", () => {
    const [hit] = matchProducts(ALL, { ...base, vinculadas: new Set(["ELIT:18636"]), ean: "4719072995516", nombre: "MSI RTX 4060 Ventus 2X Black 8GB OC" }, 3);
    expect(hit.group.productId).toBe("prd_rtx");
    expect(hit.motivos.map((m) => m.motivo)).toEqual(["ficha_acustock", "ean", "nombre"]);
    expect(hit.puntaje).toBe(Math.min(100, MATCH_SCORES.ficha_acustock + 2 * 2));
  });

  it("por nombre: el más parecido primero, nunca con puntaje de código, y lo que no se parece no sale", () => {
    const hits = matchProducts(ALL, { ...base, nombre: "Placa de Video MSI RTX 4060 Ventus 2X 8GB OC", marca: "MSI" }, 3);
    expect(hits.map((h) => h.group.productId)).toEqual(["prd_rtx", "prd_rtxti"]);
    expect(hits[0].puntaje).toBeLessThanOrEqual(55);
    expect(hits[0].motivos[0].detalle).toMatch(/nombre parecido .* misma marca/);
    expect(matchProducts(ALL, { ...base, nombre: "Teclado mecánico Redragon" }, 3)).toEqual([]);
  });

  it("un vínculo de NODO con nombre que no coincide (AA ≠ AAA) no cuenta y queda como aviso", () => {
    const aaa = group("prd_aaa", [row({ provider: "NEW_BYTES", externalId: "119975", name: "Pila recargable Trust USB-C AAA x2", brand: "Trust" })]);
    const [hit] = matchProducts([aaa], { ...base, vinculadas: new Set(["NEW_BYTES:119975"]), nombreAcuStock: "PILAS AA RECARGABLES USB-C TRUST X2" }, 3);
    expect(hit).toMatchObject({ puntaje: 0, motivos: [] });
    expect(hit.avisos[0]).toMatch(/AA ≠ AAA/);
    const [ok] = matchProducts([aaa], { ...base, vinculadas: new Set(["NEW_BYTES:119975"]), nombreAcuStock: "PILAS AAA RECARGABLES USB-C TRUST X2" }, 3);
    expect(ok).toMatchObject({ puntaje: MATCH_SCORES.ficha_acustock, avisos: [] });
  });

  it("nameScore pesa doble las palabras con números (modelos)", () => {
    expect(nameScore("rtx 4060", "placa rtx 4060 msi").score).toBeGreaterThan(nameScore("rtx 4060", "placa rtx 3060 msi").score);
  });

  it("normaliza códigos y lee la lista de códigos", () => {
    expect(normCode(" ab-12_3.4/5 ")).toBe("AB12345");
    expect(parseCodes("elit:123, NEW_BYTES:A:9")).toEqual([["ELIT", "123"], ["NEW_BYTES", "A:9"]]);
    expect(() => parseCodes("123")).toThrow();
    expect(parseCodes(undefined)).toEqual([]);
  });
});
