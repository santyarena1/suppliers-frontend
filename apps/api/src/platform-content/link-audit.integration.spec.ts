// Revisión de vínculos de fichas contra Postgres. Se salta sin INTEGRATION_DB.
import { PrismaClient } from "@prisma/client";
import { LinkAuditService } from "./link-audit.service";

const url = process.env.INTEGRATION_DB;
const d = url ? describe : describe.skip;

d("LinkAuditService contra Postgres", () => {
  const prisma = new PrismaClient({ datasources: { db: { url: url ?? "postgresql://skip@localhost/skip" } } });
  const audit = new LinkAuditService(prisma as never);
  const ids = ["la-aa", "la-aaa"];

  async function cleanup() {
    await prisma.platformProductContent.deleteMany({ where: { source: "ACUSTOCK", sourceId: { in: ids } } });
    await prisma.providerSyncCache.deleteMany({ where: { provider: "NEW_BYTES", externalId: { in: ["la-1", "la-2", "la-3"] } } });
  }

  beforeAll(async () => {
    await cleanup();
    await prisma.providerSyncCache.createMany({
      data: [
        { provider: "NEW_BYTES", externalId: "la-1", name: "Pila recargable Trust USB-C AAA x2", raw: {} },
        { provider: "NEW_BYTES", externalId: "la-2", name: "Pila recargable Trust USB-C AA x2", raw: {} },
        { provider: "NEW_BYTES", externalId: "la-3", name: "Pila Trust AAA manual", raw: {} },
      ],
    });
    // AA mal vinculada a la ficha de AAA (por código); la AA bien; un vínculo a mano (NAME) nunca se revisa.
    await prisma.platformProductContent.create({
      data: { source: "ACUSTOCK", sourceId: "la-aa", name: "PILAS AA RECARGABLES USB-C TRUST X2", category: [], links: { create: [
        { provider: "NEW_BYTES", externalId: "la-1", matchedBy: "SUPPLIER_CODE" },
        { provider: "NEW_BYTES", externalId: "la-2", matchedBy: "EAN" },
        { provider: "NEW_BYTES", externalId: "la-3", matchedBy: "NAME" },
      ] } },
    });
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it("borra solo el vínculo que une productos distintos", async () => {
    await audit.prune();
    const left = await prisma.platformProductContentLink.findMany({ where: { content: { sourceId: "la-aa" } }, select: { externalId: true } });
    expect(left.map((l) => l.externalId).sort()).toEqual(["la-2", "la-3"]);
  });

  it("encuentra solo el vínculo que une productos distintos", async () => {
    await prisma.platformProductContentLink.create({ data: { contentId: (await prisma.platformProductContent.findFirstOrThrow({ where: { sourceId: "la-aa" } })).id, provider: "NEW_BYTES", externalId: "la-1", matchedBy: "SUPPLIER_CODE" } });
    const { conflicts } = await audit.find();
    const mine = conflicts.filter((c) => c.contentSourceId === "la-aa");
    expect(mine).toEqual([expect.objectContaining({ externalId: "la-1", matchedBy: "SUPPLIER_CODE", reason: "AA ≠ AAA" })]);
  });
});
