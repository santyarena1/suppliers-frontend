import { mapDeertechCatalog } from "./deertech.mapper";

const BASE = "https://deertech-precios.deertech.workers.dev/";

describe("catálogo de Deertech", () => {
  const payload = {
    productos: [
      {
        marca: "AKG", cat: "Auriculares", sub: "Vincha", sku: "AKGN9HYBRIDBLKAM", nombre: "AKG N9 Hybrid Negro",
        ean: "1200130008405", feats: ["Bluetooth", "Viajes"], foto: "fotos/AKGN9HYBRIDBLKAM.jpg",
        precio: 312396, stockDep: 19, stockOfi: 14, stockZF: 0, stock: 33, uxb: 4,
        lista: 475479.34, oferta: 312396, ofertaHasta: "31/12/2026",
      },
      { marca: "JBL", sku: "JBLQTUM", nombre: "JBL Quantum", precio: 1000, stockDep: 2, stockOfi: 1, stockZF: 5000, stock: 5003 },
      { marca: "JBL", sku: "JBLZF", nombre: "Solo en tránsito", precio: 1000, stockDep: 0, stockOfi: 0, stockZF: 40, stock: 40 },
      { marca: "JBL", sku: "SINPRECIO", nombre: "Consultar", precio: null, stock: 2 },
      { marca: "JBL", sku: "AKGN9HYBRIDBLKAM", nombre: "Repetido", precio: 1 },
    ],
  };
  const items = mapDeertechCatalog(payload, BASE);

  it("deja afuera lo que no tiene precio y los SKU repetidos", () => {
    expect(items.map((i) => i.externalId)).toEqual(["AKGN9HYBRIDBLKAM", "JBLQTUM", "JBLZF"]);
  });

  it("precio en pesos sin IVA, con el IVA aparte", () => {
    const [akg] = items;
    expect(akg.price).toBe(312396);
    expect(akg.finalPrice).toBeCloseTo(312396 * 1.21, 2);
    expect(akg.currency).toBe("ARS");
    expect(akg.ivaPercent).toBe(21);
    expect(akg.imageUrl).toBe(`${BASE}fotos/AKGN9HYBRIDBLKAM.jpg`);
    expect(akg.ean).toBe("1200130008405");
    expect(akg.raw).toMatchObject({ precioLista: 475479.34, ofertaHasta: "31/12/2026", unidadesPorCaja: 4 });
  });

  it("el stock en tránsito no cuenta como stock para entregar", () => {
    const quantum = items[1];
    expect(quantum.stock).toBe(3);
    expect(quantum.raw).toMatchObject({ stockTransito: 5000 });
    const zf = items[2];
    expect(zf.stock).toBe(0);
    expect(zf.stockStatus).toBe("En tránsito (40 u.)");
  });

  it("una respuesta rota no devuelve nada", () => {
    expect(mapDeertechCatalog({ error: "x" }, BASE)).toEqual([]);
    expect(mapDeertechCatalog(null, BASE)).toEqual([]);
  });
});
