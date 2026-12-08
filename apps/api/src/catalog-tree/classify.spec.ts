import { classifyProduct, normalizeTreeKey, translationKeys, treePath, NODE_BY_CODE } from "./classify";
import { SPEC_TEMPLATES } from "./spec-templates.data";
import { TREE_NODES } from "./tree.data";
import { PROVIDER_TRANSLATIONS } from "./translations.data";

describe("árbol de categorías de NODO", () => {
  it("cada nodo tiene padre válido y código único", () => {
    const codes = new Set<string>();
    for (const n of TREE_NODES) {
      expect(codes.has(n.code)).toBe(false);
      codes.add(n.code);
      if (n.parent) expect(NODE_BY_CODE.has(n.parent)).toBe(true);
    }
  });

  it("las plantillas y traducciones apuntan a nodos que existen", () => {
    for (const t of SPEC_TEMPLATES) for (const c of t.codes) expect(NODE_BY_CODE.has(c)).toBe(true);
    for (const map of Object.values(PROVIDER_TRANSLATIONS)) for (const c of Object.values(map)) expect(NODE_BY_CODE.has(c)).toBe(true);
  });

  it("toda hoja del árbol con productos tiene ficha técnica", () => {
    const withTemplate = new Set(SPEC_TEMPLATES.flatMap((t) => t.codes));
    const leaves = TREE_NODES.filter((n) => !TREE_NODES.some((m) => m.parent === n.code));
    const missing = leaves.filter((n) => !withTemplate.has(n.code)).map((n) => n.code);
    expect(missing.sort()).toEqual(["imp.comercio", "imp.papel", "serv.servicios"]);
  });

  it("arma la ruta desde la raíz", () => {
    expect(treePath("comp.alm.ssd")).toEqual(["Componentes de PC", "Almacenamiento", "Discos SSD"]);
  });

  it("normaliza y prueba de lo más específico a lo más general", () => {
    expect(normalizeTreeKey("  Placas  de VIDEO ")).toBe("placas de video");
    expect(translationKeys("Hardware", "Motherboards")).toEqual(["hardware > motherboards", "motherboards", "hardware"]);
  });
});

describe("classifyProduct", () => {
  it("usa la traducción del distribuidor", () => {
    expect(classifyProduct({ provider: "ELIT", category: "Hardware", subcategory: "Motherboards", name: "MB MSI PRO B840M" })).toEqual({ code: "comp.mobo", via: "translation" });
  });

  it("el nombre que empieza con el tipo le gana a una traducción genérica", () => {
    expect(classifyProduct({ provider: "AIR", category: "MOUSE", name: "MOUSE GAMER RAZER DEATHADDER" })?.code).toBe("peri.mouse");
    expect(classifyProduct({ provider: "AIR", category: "FUENTES DE ALIMENTACION", name: "FUENTE 850W XPG KYBER 80 PLUS GOLD" })?.code).toBe("comp.psu");
  });

  it("detecta por nombre cuando no hay categoría", () => {
    expect(classifyProduct({ provider: "LIST_X", name: "Placa de Video GIGABYTE RTX 5060 Ti 8G" })?.code).toBe("comp.gpu");
    expect(classifyProduct({ provider: "LIST_X", name: "Memoria Sodimm Kingston 16GB DDR5" })?.code).toBe("comp.ram.notebook");
  });

  it("separa refrigeración líquida, combos y access points", () => {
    expect(classifyProduct({ provider: "LIST_X", name: "Cooler CPU ASUS ROG STRIX LC III 360 ARGB" })?.code).toBe("comp.refri.agua");
    expect(classifyProduct({ provider: "LIST_X", name: "Teclado + Mouse Genius KM-8200" })?.code).toBe("peri.combos");
  });

  it("un cooler de CPU no es un procesador", () => {
    expect(classifyProduct({ provider: "AIR", category: "CPU COOLERS", name: "CPU COOLER COOLER MASTER HYPER 212 FLOW ARGB BK" })?.code).toBe("comp.refri.cpu");
    expect(classifyProduct({ provider: "AIR", name: "CPU INTEL CORE I7-12700F ALDERLAKE S1700 BOX" })?.code).toBe("comp.cpu");
    expect(classifyProduct({ provider: "AIR", name: "CPU AMD RYZEN 5 8600G AM5 65W TRAY SIN COOLER" })?.code).toBe("comp.cpu");
    expect(classifyProduct({ provider: "AIR", name: "CPU AMD RYZEN 7 5700X AM4 WITH WRAITH STEALTH COOLER" })?.code).toBe("comp.cpu");
  });

  it("los power banks van a cargadores, no a UPS", () => {
    expect(classifyProduct({ provider: "LIST_DEERTECH", category: "Carga", subcategory: "Power banks", name: "Baseus 20000mAh" })?.code).toBe("acc.cargadores");
  });

  it("devuelve null si no hay forma de ubicarlo", () => {
    expect(classifyProduct({ provider: "LIST_X", category: "", name: "Cuchillo de rescate plegable" })).toBeNull();
  });
});
