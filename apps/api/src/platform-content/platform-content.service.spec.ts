import { HttpException } from "@nestjs/common";
import { DAILY_COPY_LIMIT, DAILY_VIEW_LIMIT, PlatformContentService } from "./platform-content.service";

const CONTENT = {
  id: "c1",
  source: "ACUSTOCK",
  name: "Placa RTX 5060",
  images: [{ url: "https://a.com/1.jpg", alt: null }],
  shortDescription: "8 GB",
  descriptionHtml: "<p>Para jugar.</p>",
  specs: [{ group: "Memoria", name: "Capacidad", value: "8 GB" }],
  warrantyMonths: 36,
};

function setup(opts: { linked?: boolean; seenToday?: number; alreadySeen?: boolean; copiesToday?: number; extra?: unknown }) {
  const prisma = {
    platformProductContentLink: {
      findUnique: jest.fn().mockResolvedValue(opts.linked === false ? null : { content: CONTENT }),
    },
    platformProductContent: {
      findUnique: jest.fn().mockResolvedValue(opts.extra ?? null),
    },
    platformContentAccess: {
      findUnique: jest.fn().mockResolvedValue(opts.alreadySeen ? { id: "a1" } : null),
      count: jest.fn().mockImplementation(({ where }: { where: { copied?: boolean } }) =>
        Promise.resolve(where.copied ? (opts.copiesToday ?? 0) : (opts.seenToday ?? 0))
      ),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const service = new PlatformContentService(prisma as never, {} as never, { get: () => "a".repeat(64) } as never);
  return { service, prisma };
}

describe("PlatformContentService.forProduct", () => {
  it("muestra la ficha y registra la vista mientras no llega al tope", async () => {
    const { service, prisma } = setup({ seenToday: 10 });

    const r = await service.forProduct("ELIT", "1", "u1");

    expect(r.limited).toBe(false);
    expect(r.content?.specs).toHaveLength(1);
    expect(r.content?.images[0].url).toMatch(/^\/img-proxy\?t=/);
    expect(JSON.stringify(r.content)).not.toContain("a.com");
    expect(prisma.platformContentAccess.createMany).toHaveBeenCalledTimes(1);
  });

  it("pasado el tope diario no devuelve contenido", async () => {
    const { service, prisma } = setup({ seenToday: DAILY_VIEW_LIMIT });

    const r = await service.forProduct("ELIT", "1", "u1");

    expect(r).toEqual({ content: null, limited: true });
    expect(prisma.platformContentAccess.createMany).not.toHaveBeenCalled();
  });

  it("una ficha ya vista hoy se sigue viendo aunque el usuario esté en el tope", async () => {
    const { service } = setup({ seenToday: DAILY_VIEW_LIMIT, alreadySeen: true });

    expect((await service.forProduct("ELIT", "1", "u1")).content).not.toBeNull();
  });

  it("sin usuario o sin vínculo no devuelve contenido", async () => {
    expect((await setup({}).service.forProduct("ELIT", "1", undefined)).content).toBeNull();
    expect((await setup({ linked: false }).service.forProduct("ELIT", "1", "u1")).content).toBeNull();
  });
});

describe("PlatformContentService.forProduct con lo que completó NODO", () => {
  const EXTRA = {
    source: "NODO",
    shortDescription: null,
    descriptionHtml: "<p>Otra descripción.</p>",
    specs: [
      { group: null, name: "capacidad", value: "16 GB" },
      { group: null, name: "Consumo", value: "145 W" },
      { group: null, name: "Largo", value: "240 mm", estimated: true },
    ],
    images: [],
  };

  it("solo llena lo que falta: la ficha de AcuStock manda", async () => {
    const r = await setup({ extra: EXTRA }).service.forProduct("ELIT", "1", "u1");
    expect(r.content?.descriptionHtml).toBe("<p>Para jugar.</p>");
    expect(r.content?.specs.map((x) => `${x.name}=${x.value}`)).toEqual(["Capacidad=8 GB", "Consumo=145 W"]);
  });

  it("sin ficha de AcuStock muestra la de NODO", async () => {
    const r = await setup({ linked: false, extra: EXTRA }).service.forProduct("ELIT", "1", "u1");
    expect(r.content?.source).toBe("NODO");
    expect(r.content?.descriptionHtml).toBe("<p>Otra descripción.</p>");
    expect(r.content?.specs).toHaveLength(2);
  });
});

describe("PlatformContentService.copyText", () => {
  it("devuelve el texto y marca la copia", async () => {
    const { service, prisma } = setup({ alreadySeen: true });

    const r = await service.copyText("ELIT", "1", "u1");

    expect(r.text).toContain("Capacidad: 8 GB");
    expect(prisma.platformContentAccess.update).toHaveBeenCalledWith(expect.objectContaining({ data: { copied: true } }));
  });

  it("corta con 429 al llegar al tope de copias", async () => {
    const { service } = setup({ alreadySeen: true, copiesToday: DAILY_COPY_LIMIT });

    await expect(service.copyText("ELIT", "1", "u1")).rejects.toBeInstanceOf(HttpException);
  });
});
