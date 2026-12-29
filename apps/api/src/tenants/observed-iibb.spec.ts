import { BadRequestException } from "@nestjs/common";
import { learnedIibb } from "../pricing/learned-iibb";
import { TenantVisibilityService } from "./tenant-visibility.service";

/** Prisma mínimo: solo el upsert que toca este caso. */
function prismaFalso() {
  const upsert = jest.fn(async ({ update }: { update: Record<string, unknown> }) => ({
    provider: "NEW_BYTES",
    priceChannel: "API",
    manualIibbPercent: null,
    manualPerceptionsPercent: null,
    learnedIibbPercent: update.learnedIibbPercent,
    learnedIibbAt: update.learnedIibbAt,
    acceptsOffline: false,
    acceptsScheme: false,
    offlineIvaAdjustment: null,
    schemeIvaAdjustment: null,
    schemeDiscountPercent: null,
  }));
  const findUnique = jest.fn(async () => ({ provider: "NEW_BYTES", learnedIibbPercent: 7 }));
  return { prisma: { providerSyncConfig: { upsert, findUnique } }, upsert };
}

function servicio() {
  const { prisma, upsert } = prismaFalso();
  // El servicio solo usa this.prisma; alcanza con inyectar el doble.
  return { svc: new TenantVisibilityService(prisma as never), upsert };
}

describe("recordObservedIibb", () => {
  it("guarda la percepción que cotizó el portal y la devuelve", async () => {
    const { svc, upsert } = servicio();

    const purchase = await svc.recordObservedIibb("t1", "NEW_BYTES", 3);

    expect(purchase.learnedIibbPercent).toBe(3);
    expect(purchase.learnedIibbAt).toEqual(expect.any(String));
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId_provider: { tenantId: "t1", provider: "NEW_BYTES" } },
      }),
    );
  });

  it("un % que no es redondo está mal calculado: se conserva el que había", async () => {
    const { svc, upsert } = servicio();
    const purchase = await svc.recordObservedIibb("t1", "NEW_BYTES", 7.7);
    expect(purchase.learnedIibbPercent).toBe(7);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("acepta medios y cuartos, y corrige el resto de redondeo", async () => {
    const { svc } = servicio();
    expect((await svc.recordObservedIibb("t1", "NEW_BYTES", 2.5)).learnedIibbPercent).toBe(2.5);
    expect((await svc.recordObservedIibb("t1", "NEW_BYTES", 3.004)).learnedIibbPercent).toBe(3);
  });

  it("los % raros que ya estaban guardados no se usan", () => {
    expect(learnedIibb(7.7)).toBeNull();
    expect(learnedIibb("3.21")).toBeNull();
    expect(learnedIibb("7.00")).toBe(7);
    expect(learnedIibb(null)).toBeNull();
  });

  it("acepta 0: es el portal diciendo que no cobra percepción", async () => {
    const { svc } = servicio();
    const purchase = await svc.recordObservedIibb("t1", "NEW_BYTES", 0);
    expect(purchase.learnedIibbPercent).toBe(0);
  });

  it("rechaza porcentajes imposibles en vez de guardar basura", async () => {
    const { svc } = servicio();
    await expect(svc.recordObservedIibb("t1", "NEW_BYTES", -1)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(svc.recordObservedIibb("t1", "NEW_BYTES", 150)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(svc.recordObservedIibb("t1", "NEW_BYTES", Number.NaN)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
