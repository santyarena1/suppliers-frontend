import { ForbiddenException } from "@nestjs/common";
import { TenantsService } from "./tenants.service";

function setup(opts: { role?: string; targetPlatformRole?: string; elsewhere?: number } = {}) {
  const prisma = {
    tenantMembership: {
      findUnique: jest.fn().mockResolvedValue({ id: "m1", tenantId: "t1", userId: "u2", role: opts.role ?? "SELLER" }),
      count: jest.fn().mockResolvedValue(opts.elsewhere ?? 0),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({ role: opts.targetPlatformRole ?? "ROLE_USER" }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  return { prisma, service: new TenantsService(prisma as never) };
}

const owner = { tenantId: "t1", tenantRole: "OWNER", userId: "u1", permissions: ["team.manage"] } as never;
const admin = { tenantId: "t1", tenantType: "RETAILER", tenantRole: "ADMIN", userId: "u3", permissions: ["team.manage"] } as never;

describe("TenantsService.resetOwnMemberPassword", () => {
  it("la contraseña que regenera el dueño es temporal: el miembro tiene que completar la cuenta", async () => {
    const { prisma, service } = setup();
    const out = await service.resetOwnMemberPassword(owner, "m1");
    expect(out.generatedPassword).toEqual(expect.any(String));
    expect(prisma.user.update.mock.calls[0][0]).toMatchObject({
      where: { id: "u2" },
      data: { mustSetupAccount: true, sessionVersion: { increment: 1 } },
    });
  });

  it("un administrador no puede resetear la clave de otro administrador (solo el dueño)", async () => {
    const { prisma, service } = setup({ role: "ADMIN" });
    await expect(service.resetOwnMemberPassword(admin, "m1")).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("nunca resetea a un administrador de NODO ni a alguien que está en otro comercio", async () => {
    for (const opts of [{ targetPlatformRole: "ROLE_ADMIN" }, { elsewhere: 1 }]) {
      const { prisma, service } = setup(opts);
      await expect(service.resetOwnMemberPassword(owner, "m1")).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    }
  });
});

describe("TenantsService: roles que solo da el dueño", () => {
  it("un administrador no suma ni asciende a nadie a administrador", async () => {
    const { service } = setup();
    await expect(
      service.createOwnMember(admin, { username: "x", email: "x@x.com", role: "ADMIN" } as never)
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateOwnMember(admin, "m1", { role: "ADMIN" } as never)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
