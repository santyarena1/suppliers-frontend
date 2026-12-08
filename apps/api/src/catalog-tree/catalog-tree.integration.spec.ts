/**
 * Integración contra Postgres real (INTEGRATION_DB=postgresql://...): clasificación,
 * vínculos por EAN, cola de pendientes y aplicar lo que completa el agente.
 */
import { PrismaClient } from "@prisma/client";
import { CatalogTreeService } from "./catalog-tree.service";
import { NODO_SOURCE } from "./supplement";

const url = process.env.INTEGRATION_DB;
const d = url ? describe : describe.skip;

d("CatalogTreeService (integración)", () => {
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  const images = { setProductImage: jest.fn().mockResolvedValue({}) };
  const tree = new CatalogTreeService(prisma as never, images as never);
  let tenantId = "";

  beforeAll(async () => {
    await prisma.$executeRawUnsafe(`TRUNCATE "CatalogGap", "PlatformProductContentLink", "PlatformProductContent", "TenantProductOffer", "ProviderSyncCache" CASCADE`);
    const t = await prisma.tenant.upsert({ where: { name: "Comercio árbol" }, create: { name: "Comercio árbol", type: "RETAILER" }, update: {} });
    tenantId = t.id;
    const fichas = [
      { provider: "ELIT", externalId: "MB1", name: "MB MSI PRO B840M-E", category: "Hardware", subcategory: "Motherboards", ean: "4711377000001", brand: "MSI" },
      { provider: "AIR", externalId: "MB1-AIR", name: "MOTHER MSI PRO B840M-E", category: "MOTHERS", subcategory: null, ean: "04711377000001", brand: "MSI" },
      { provider: "AIR", externalId: "GPU9", name: "Placa de Video Gigabyte RTX 5060 8G", category: null, subcategory: null, ean: null, brand: "GIGABYTE" },
      { provider: "LIST_X", externalId: "K1", name: "Cuchillo de rescate plegable", category: "", subcategory: null, ean: null, brand: null },
    ];
    for (const f of fichas) {
      await prisma.providerSyncCache.create({ data: { ...f, raw: {}, description: null } });
      await prisma.tenantProductOffer.create({ data: { tenantId, provider: f.provider, externalId: f.externalId, price: 100, stock: 5 } });
    }
    const content = await prisma.platformProductContent.create({
      data: {
        source: "ACUSTOCK",
        sourceId: "acu-1",
        name: "Motherboard MSI PRO B840M-E",
        ean: "4711377000001",
        brand: "MSI",
        category: ["Componentes de PC", "Motherboards"],
        descriptionHtml: "<p>" + "Motherboard para procesadores AMD con socket AM5 y memoria DDR5. ".repeat(2) + "</p>",
        specs: [{ group: null, name: "Socket", value: "AM5" }],
        images: [{ url: "https://x/1.jpg", alt: null }],
      },
    });
    await prisma.platformProductContentLink.create({ data: { contentId: content.id, provider: "ELIT", externalId: "MB1", matchedBy: "SUPPLIER_CODE" } });
  });

  afterAll(() => prisma.$disconnect());

  it("ubica, vincula por EAN y arma la cola", async () => {
    const r = await tree.refreshAll();
    expect(r.skipped).toBe(false);
    const rows = await prisma.providerSyncCache.findMany({ select: { externalId: true, treeCode: true, treeVia: true, category: true } });
    const by = Object.fromEntries(rows.map((x) => [x.externalId, x]));
    expect(by.MB1).toMatchObject({ treeCode: "comp.mobo", treeVia: "acustock", category: "Hardware" });
    // El mismo EAN en Air recibe la ficha de AcuStock y su categoría.
    expect(by["MB1-AIR"]).toMatchObject({ treeCode: "comp.mobo", treeVia: "acustock", category: "MOTHERS" });
    expect(by.GPU9.treeCode).toBe("comp.gpu");
    expect(by.K1.treeCode).toBeNull();
    const link = await prisma.platformProductContentLink.findUnique({ where: { provider_externalId: { provider: "AIR", externalId: "MB1-AIR" } } });
    expect(link?.matchedBy).toBe("EAN");

    const gaps = await prisma.catalogGap.findMany();
    const g = Object.fromEntries(gaps.map((x) => [x.externalId, x]));
    expect(g.MB1.missing).toEqual(["specs"]);
    expect(g.MB1.missingSpecs).toEqual(["Formato", "Tipo de memoria"]);
    expect(g.GPU9.missing).toEqual(expect.arrayContaining(["photo", "description", "specs"]));
    expect(g.K1.missing).toContain("category");
  });

  it("aplica lo que completa el agente sin pisar al distribuidor", async () => {
    const res = await tree.applyCompletion({
      provider: "AIR",
      externalId: "GPU9",
      confidence: 0.92,
      description: "Placa de video para jugar en Full HD con trazado de rayos y DLSS 4. Pensada para equipos gamer de gama media.",
      specs: [
        { name: "Modelo de chip", value: "GeForce RTX 5060" },
        { name: "Memoria", value: "8 GB" },
      ],
      images: ["https://www.gigabyte.com/foto.png"],
    });
    expect(res).toMatchObject({ description: true, specs: 2, photo: true, review: false });
    expect(images.setProductImage).toHaveBeenCalled();
    const sup = await prisma.platformProductContent.findUnique({ where: { source_sourceId: { source: NODO_SOURCE, sourceId: "AIR:GPU9" } } });
    expect(sup?.descriptionHtml).toMatch(/^<p>Placa de video/);
    const ficha = await prisma.providerSyncCache.findUnique({ where: { provider_externalId: { provider: "AIR", externalId: "GPU9" } } });
    expect(ficha?.category).toBeNull();

    // Poco segura: queda para revisar.
    const low = await tree.applyCompletion({ provider: "LIST_X", externalId: "K1", confidence: 0.5, treeCode: "hogar.otros" });
    expect(low.review).toBe(true);
    const gap = await prisma.catalogGap.findUnique({ where: { provider_externalId: { provider: "LIST_X", externalId: "K1" } } });
    expect(gap?.status).toBe("REVIEW");

    // Al rearmar la cola, lo de NODO cuenta.
    await tree.rebuildGaps();
    const g9 = await prisma.catalogGap.findUnique({ where: { provider_externalId: { provider: "AIR", externalId: "GPU9" } } });
    expect(g9?.missing).not.toContain("description");
    expect(g9?.missing).not.toContain("specs");
  });

  it("la categoría a mano queda fija", async () => {
    await tree.setManualCategory("LIST_X", "K1", "hogar.otros");
    await tree.classify();
    const k = await prisma.providerSyncCache.findUnique({ where: { provider_externalId: { provider: "LIST_X", externalId: "K1" } } });
    expect(k).toMatchObject({ treeCode: "hogar.otros", treeVia: "manual", treeLocked: true });
  });
});
