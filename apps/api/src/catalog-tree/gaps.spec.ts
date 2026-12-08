import { codeFromAcuStockPath, computeGap, descendantCodes, gapPriority, templateFor } from "./gaps";

describe("ruta de AcuStock → árbol", () => {
  it("encuentra la hoja exacta", () => {
    expect(codeFromAcuStockPath(["Componentes de PC", "Almacenamiento", "Discos SSD"])).toBe("comp.alm.ssd");
  });
  it("si la hoja no existe, usa el padre", () => {
    expect(codeFromAcuStockPath(["Componentes de PC", "Almacenamiento", "Algo nuevo"])).toBe("comp.alm");
  });
  it("lo que no está en el árbol no se ubica", () => {
    expect(codeFromAcuStockPath(["No publicar en la web"])).toBeNull();
    expect(codeFromAcuStockPath([])).toBeNull();
  });
});

describe("qué le falta a un producto", () => {
  it("marca todo lo que falta", () => {
    expect(computeGap({ treeCode: null, hasPhoto: false, hasDescription: false, specNames: [] })).toEqual({
      missing: ["photo", "description", "category"],
      missingSpecs: [],
    });
  });
  it("pide los datos obligatorios de la ficha de su categoría", () => {
    const g = computeGap({ treeCode: "comp.mobo", hasPhoto: true, hasDescription: true, specNames: ["socket"] });
    expect(g.missing).toEqual(["specs"]);
    expect(g.missingSpecs).toEqual(["Formato", "Tipo de memoria"]);
  });
  it("completo no tiene faltantes", () => {
    const tpl = templateFor("comp.cpu")!;
    const names = tpl.fields.map((f) => f.label);
    expect(computeGap({ treeCode: "comp.cpu", hasPhoto: true, hasDescription: true, specNames: names }).missing).toEqual([]);
  });
});

describe("prioridad y ramas", () => {
  it("lo que ven más comercios y tiene stock va primero", () => {
    const a = gapPriority({ offers: 8, inStock: true, treeCode: "comp.gpu", missing: ["photo"] });
    const b = gapPriority({ offers: 1, inStock: false, treeCode: "acc.varios", missing: ["specs"] });
    expect(a).toBeGreaterThan(b);
  });
  it("una rama incluye a sus hijas", () => {
    expect(descendantCodes("comp.alm")).toEqual(expect.arrayContaining(["comp.alm", "comp.alm.ssd", "comp.alm.hdd"]));
  });
});
