import * as argon2 from "argon2";
import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { hashEmailCode } from "./email-codes";

const pepper = "pepper-test";

function makeService(opts?: {
  user?: Record<string, unknown> | null;
  users?: Record<string, unknown>[];
  challenge?: Record<string, unknown> | null;
  memberships?: number;
  signAsync?: jest.Mock;
  forUser?: jest.Mock;
  mail?: { sendVerificationCode?: jest.Mock; sendPasswordResetCode?: jest.Mock };
  google?: { verify?: jest.Mock };
}) {
  const users = opts?.users;
  const prisma = {
    user: {
      findUnique: jest.fn().mockImplementation(({ where }: { where: { id?: string; username?: string; googleId?: string } }) => {
        const pool = users ?? (opts?.user ? [opts.user] : []);
        const hit = pool.find(
          (u) =>
            (where.id != null && u.id === where.id) ||
            (where.username != null && u.username === where.username) ||
            (where.googleId != null && u.googleId === where.googleId)
        );
        return Promise.resolve(hit ?? null);
      }),
      findFirst: jest.fn().mockResolvedValue(opts?.user ?? null),
      findMany: jest.fn().mockImplementation(({ where }: { where: { OR: [{ username: string }, { email: { equals: string } }] } }) => {
        const pool = users ?? (opts?.user ? [opts.user] : []);
        const [{ username }, { email }] = where.OR;
        return Promise.resolve(
          pool.filter((u) => u.username === username || String(u.email).toLowerCase() === email.equals.toLowerCase())
        );
      }),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: "u-new", role: "ROLE_USER", brandId: null, active: true, endDate: null, ...data })),
      update: jest.fn().mockImplementation(({ where, data }) => Promise.resolve({ ...(opts?.user ?? {}), id: where.id, ...data })),
    },
    emailChallenge: {
      findUnique: jest.fn().mockResolvedValue(opts?.challenge ?? null),
      upsert: jest.fn().mockResolvedValue({ id: "c1" }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      delete: jest.fn().mockResolvedValue({}),
    },
    tenantMembership: { count: jest.fn().mockResolvedValue(opts?.memberships ?? 0) },
    $transaction: jest.fn().mockImplementation(async (ops: unknown) => {
      if (Array.isArray(ops)) return Promise.all(ops);
      return ops;
    }),
    auditLogEntry: { create: jest.fn().mockResolvedValue({}) },
  };
  const jwt = { signAsync: opts?.signAsync ?? jest.fn().mockResolvedValue("nuevo.jwt") };
  const tenantContext = { forUser: opts?.forUser ?? jest.fn().mockResolvedValue(null) };
  const mail = {
    sendVerificationCode: opts?.mail?.sendVerificationCode ?? jest.fn().mockResolvedValue(undefined),
    sendPasswordResetCode: opts?.mail?.sendPasswordResetCode ?? jest.fn().mockResolvedValue(undefined),
  };
  const google = { verify: opts?.google?.verify ?? jest.fn() };
  const config = { get: jest.fn((key: string) => (key === "EMAIL_CODE_PEPPER" ? pepper : undefined)) };
  return {
    service: new AuthService(
      prisma as never,
      jwt as never,
      tenantContext as never,
      mail as never,
      google as never,
      config as never
    ),
    prisma,
    jwt,
    tenantContext,
    mail,
    google,
  };
}

const session = {
  sub: "ana",
  userId: "u1",
  role: "ROLE_USER" as const,
  email: "ana@nodo.test",
};

const dbUser = {
  id: "u1",
  username: "ana",
  email: "ana@nodo.test",
  role: "ROLE_USER",
  brandId: null,
  active: true,
  endDate: null,
  passwordHash: "hash",
  emailVerifiedAt: new Date("2026-01-01"),
  googleId: null,
};

describe("AuthService.refresh", () => {
  it("emite un JWT nuevo si la cuenta sigue activa", async () => {
    const { service, jwt, tenantContext } = makeService({ user: dbUser });
    const out = await service.refresh(session);
    expect(out.token).toBe("nuevo.jwt");
    expect(tenantContext.forUser).toHaveBeenCalledWith("u1");
    expect(jwt.signAsync).toHaveBeenCalledTimes(1);
    expect(jwt.signAsync.mock.calls[0][1]).toBeUndefined();
  });

  it("mantiene la suplantación y el TTL corto", async () => {
    const { service, jwt } = makeService({ users: [dbUser, { id: "admin-1", role: "ROLE_ADMIN", active: true }] });
    await service.refresh({
      ...session,
      impersonatedBy: "admin-1",
      impersonatedByUsername: "admin",
      impersonationStartedAt: Math.floor(Date.now() / 1000) - 600,
    });
    expect(jwt.signAsync.mock.calls[0][0]).toMatchObject({
      impersonatedBy: "admin-1",
      impersonatedByUsername: "admin",
    });
    expect(jwt.signAsync.mock.calls[0][1]).toEqual({ expiresIn: "1h" });
  });

  it("la suplantación no se renueva pasado el tope, ni si quien entró dejó de ser admin", async () => {
    const old = { ...session, impersonatedBy: "admin-1", impersonatedByUsername: "admin" };
    const vencida = makeService({ users: [dbUser, { id: "admin-1", role: "ROLE_ADMIN", active: true }] });
    await expect(
      vencida.service.refresh({ ...old, impersonationStartedAt: Math.floor(Date.now() / 1000) - 5 * 3600 })
    ).rejects.toThrow("venció");
    const degradado = makeService({ users: [dbUser, { id: "admin-1", role: "ROLE_USER", active: true }] });
    await expect(
      degradado.service.refresh({ ...old, impersonationStartedAt: Math.floor(Date.now() / 1000) - 60 })
    ).rejects.toThrow("Ya no podés");
  });

  it("rechaza si la cuenta está desactivada", async () => {
    const { service } = makeService({ user: { ...dbUser, active: false } });
    await expect(service.refresh(session)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rechaza si el usuario ya no existe", async () => {
    const { service } = makeService({ user: null });
    await expect(service.refresh(session)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe("AuthService.register", () => {
  it("crea la cuenta sin JWT y manda el código", async () => {
    const { service, prisma, mail, jwt } = makeService({ user: null });
    const out = await service.register({ username: "ana", email: "Ana@Nodo.test", password: "password123" });
    expect(out).toMatchObject({ username: "ana", email: "ana@nodo.test", needsVerification: true });
    expect(prisma.user.create).toHaveBeenCalled();
    expect(mail.sendVerificationCode).toHaveBeenCalledWith("ana@nodo.test", "ana", expect.stringMatching(/^\d{6}$/));
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it("si ya existe sin verificar, reenvía el código", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service, prisma } = makeService({
      user: { ...dbUser, passwordHash, emailVerifiedAt: null },
    });
    const out = await service.register({ username: "ana", email: "ana@nodo.test", password: "password123" });
    expect(out.needsVerification).toBe(true);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it("alta sin confirmar con la misma contraseña: corrige el mail y manda el código al nuevo", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service, prisma, mail } = makeService({
      user: { ...dbUser, email: "ana@nodo.tset", passwordHash, emailVerifiedAt: null, mustSetupAccount: false },
    });
    const out = await service.register({ username: "ana", email: "ana@nodo.test", password: "password123" });
    expect(out).toMatchObject({ email: "ana@nodo.test", needsVerification: true });
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { email: "ana@nodo.test" } }));
    expect(prisma.emailChallenge.updateMany).toHaveBeenCalled();
    expect(mail.sendVerificationCode).toHaveBeenCalledWith("ana@nodo.test", "ana", expect.stringMatching(/^\d{6}$/));
  });

  it("alta sin confirmar con otra contraseña: el usuario sigue tomado", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service, prisma } = makeService({
      user: { ...dbUser, email: "ana@nodo.tset", passwordHash, emailVerifiedAt: null, mustSetupAccount: false },
    });
    await expect(service.register({ username: "ana", email: "ana@nodo.test", password: "otraclave1" })).rejects.toThrow(
      "El nombre de usuario ya está en uso"
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("alta sin confirmar con equipo: no se corrige", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service } = makeService({
      user: { ...dbUser, email: "ana@nodo.tset", passwordHash, emailVerifiedAt: null, mustSetupAccount: false },
      memberships: 1,
    });
    await expect(service.register({ username: "ana", email: "ana@nodo.test", password: "password123" })).rejects.toBeInstanceOf(
      ConflictException
    );
  });

  it("doble click: RESEND_COOLDOWN con el mail para ir a la pantalla del código", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service } = makeService({
      user: { ...dbUser, passwordHash, emailVerifiedAt: null, mustSetupAccount: false },
      challenge: { id: "c1", lastSentAt: new Date() },
    });
    try {
      await service.register({ username: "ana", email: "ana@nodo.test", password: "password123" });
      throw new Error("expected cooldown");
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException);
      expect((err as BadRequestException).getResponse()).toMatchObject({
        code: "RESEND_COOLDOWN",
        details: { email: "ana@nodo.test" },
      });
    }
  });

  it("rechaza un email ya verificado", async () => {
    const { service } = makeService({ user: dbUser });
    await expect(service.register({ username: "otra", email: "ana@nodo.test", password: "password123" })).rejects.toBeInstanceOf(
      ConflictException
    );
  });
});

describe("AuthService.login", () => {
  it("exige el mail confirmado", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service } = makeService({ user: { ...dbUser, passwordHash, emailVerifiedAt: null } });
    await expect(service.login({ username: "ana", password: "password123" })).rejects.toBeInstanceOf(ForbiddenException);
    try {
      await service.login({ username: "ana", password: "password123" });
      throw new Error("expected deny");
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect((err as ForbiddenException).getResponse()).toMatchObject({
        code: "EMAIL_NOT_VERIFIED",
        details: { email: "ana@nodo.test" },
      });
    }
  });

  it("una cuenta solo Google no entra con contraseña", async () => {
    const { service } = makeService({ user: { ...dbUser, passwordHash: null, googleId: "g1" } });
    await expect(service.login({ username: "ana", password: "x" })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("el quinto fallo seguido bloquea la cuenta 15 minutos", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service, prisma } = makeService({ user: { ...dbUser, passwordHash, failedLoginCount: 4, loginLockedUntil: null } });
    await expect(service.login({ username: "ana", password: "mala" })).rejects.toBeInstanceOf(UnauthorizedException);
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(data.failedLoginCount).toBe(5);
    expect(data.loginLockedUntil.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
  });

  it("bloqueada, no entra ni con la contraseña correcta", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service } = makeService({
      user: { ...dbUser, passwordHash, failedLoginCount: 5, loginLockedUntil: new Date(Date.now() + 10 * 60_000) },
    });
    await expect(service.login({ username: "ana", password: "password123" })).rejects.toThrow(/Demasiados intentos/);
  });
});

describe("AuthService.verifyEmail", () => {
  it("acepta el código y emite JWT", async () => {
    const code = "123456";
    const { service, jwt, prisma } = makeService({
      user: { ...dbUser, emailVerifiedAt: null },
      challenge: {
        id: "c1",
        codeHash: hashEmailCode(code, pepper),
        attempts: 0,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const out = await service.verifyEmail("ana@nodo.test", code);
    expect(out.token).toBe("nuevo.jwt");
    expect(jwt.signAsync).toHaveBeenCalledTimes(1);
    expect(prisma.emailChallenge.delete).toHaveBeenCalledWith({ where: { id: "c1" } });
  });

  it("rechaza un código vencido", async () => {
    const { service } = makeService({
      user: { ...dbUser, emailVerifiedAt: null },
      challenge: {
        id: "c1",
        codeHash: hashEmailCode("123456", pepper),
        attempts: 0,
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await expect(service.verifyEmail("ana@nodo.test", "123456")).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("AuthService.loginWithGoogle", () => {
  it("crea la cuenta verificada si no existía", async () => {
    const { service, prisma, jwt } = makeService({
      user: null,
      google: {
        verify: jest.fn().mockResolvedValue({
          googleId: "g-1",
          email: "ana@gmail.com",
          emailVerified: true,
        }),
      },
    });
    const out = await service.loginWithGoogle("id-token-de-google-que-es-largo");
    expect(out.token).toBe("nuevo.jwt");
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: "ana@gmail.com",
        googleId: "g-1",
        emailVerifiedAt: expect.any(Date),
      }),
    });
    expect(jwt.signAsync).toHaveBeenCalled();
  });

  it("vincula Google a una cuenta ya existente por email", async () => {
    const existing = { ...dbUser, googleId: null, emailVerifiedAt: null };
    const { service, prisma } = makeService({
      user: existing,
      google: {
        verify: jest.fn().mockResolvedValue({
          googleId: "g-1",
          email: "ana@nodo.test",
          emailVerified: true,
        }),
      },
    });
    await service.loginWithGoogle("id-token-de-google-que-es-largo");
    // Cuenta sin confirmar: la contraseña la pudo poner otro (registro previo con el mail ajeno).
    // Al probar Google que el mail es suyo, esa contraseña se borra y se cierran las sesiones.
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { googleId: "g-1", emailVerifiedAt: expect.any(Date), passwordHash: null, sessionVersion: { increment: 1 } },
    });
  });

  it("vincula Google a una cuenta ya confirmada sin tocar su contraseña", async () => {
    const existing = { ...dbUser, googleId: null };
    const { service, prisma } = makeService({
      user: existing,
      google: { verify: jest.fn().mockResolvedValue({ googleId: "g-1", email: "ana@nodo.test", emailVerified: true }) },
    });
    await service.loginWithGoogle("id-token-de-google-que-es-largo");
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { googleId: "g-1" } });
  });

  it("rechaza si Google no confirmó el mail", async () => {
    const { service } = makeService({
      google: {
        verify: jest.fn().mockResolvedValue({
          googleId: "g-1",
          email: "ana@gmail.com",
          emailVerified: false,
        }),
      },
    });
    await expect(service.loginWithGoogle("id-token-de-google-que-es-largo")).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe("AuthService.forgotPassword", () => {
  it("manda el código si la cuenta existe y responde igual que si no", async () => {
    const { service, mail, prisma } = makeService({ user: dbUser });
    await expect(service.forgotPassword("ANA@nodo.test")).resolves.toEqual({ sent: true });
    expect(mail.sendPasswordResetCode).toHaveBeenCalledWith("ana@nodo.test", "ana", expect.stringMatching(/^\d{6}$/));
    expect(prisma.emailChallenge.upsert.mock.calls[0][0].create.purpose).toBe("RESET_PASSWORD");

    const none = makeService({ user: null });
    await expect(none.service.forgotPassword("nadie@nodo.test")).resolves.toEqual({ sent: true });
    expect(none.mail.sendPasswordResetCode).not.toHaveBeenCalled();
  });

  it("cuenta desactivada: no manda nada y responde igual", async () => {
    const { service, mail } = makeService({ user: { ...dbUser, active: false } });
    await expect(service.forgotPassword("ana@nodo.test")).resolves.toEqual({ sent: true });
    expect(mail.sendPasswordResetCode).not.toHaveBeenCalled();
  });

  it("con el reenvío en espera o el mail caído, la respuesta no cambia", async () => {
    const recent = { id: "c1", lastSentAt: new Date(), attempts: 0, expiresAt: new Date(Date.now() + 60_000), codeHash: "x" };
    const { service, mail } = makeService({ user: dbUser, challenge: recent });
    await expect(service.forgotPassword("ana@nodo.test")).resolves.toEqual({ sent: true });
    expect(mail.sendPasswordResetCode).not.toHaveBeenCalled();

    const down = makeService({ user: dbUser, mail: { sendPasswordResetCode: jest.fn().mockRejectedValue(new Error("resend")) } });
    await expect(down.service.forgotPassword("ana@nodo.test")).resolves.toEqual({ sent: true });
  });
});

describe("AuthService.resetPassword", () => {
  const challenge = (purpose: string) => ({
    id: "c1",
    purpose,
    codeHash: hashEmailCode("123456", pepper),
    attempts: 0,
    expiresAt: new Date(Date.now() + 10 * 60_000),
    lastSentAt: new Date(),
  });

  it("cambia la contraseña, cierra sesiones, levanta el bloqueo y entra", async () => {
    const { service, prisma } = makeService({
      user: { ...dbUser, failedLoginCount: 5, loginLockedUntil: new Date(Date.now() + 60_000) },
      challenge: challenge("RESET_PASSWORD"),
    });
    await expect(service.resetPassword("ana@nodo.test", "123456", "nuevaClave123")).resolves.toEqual({ token: "nuevo.jwt" });
    expect(prisma.emailChallenge.findUnique.mock.calls[0][0].where.userId_purpose.purpose).toBe("RESET_PASSWORD");
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ sessionVersion: { increment: 1 }, failedLoginCount: 0, loginLockedUntil: null });
    const argon2 = await import("argon2");
    expect(await argon2.verify(data.passwordHash, "nuevaClave123")).toBe(true);
    expect(prisma.emailChallenge.delete).toHaveBeenCalled();
  });

  it("una cuenta creada con Google puede crearse una contraseña", async () => {
    const { service, prisma } = makeService({
      user: { ...dbUser, passwordHash: null, googleId: "g1" },
      challenge: challenge("RESET_PASSWORD"),
    });
    await expect(service.resetPassword("ana@nodo.test", "123456", "nuevaClave123")).resolves.toEqual({ token: "nuevo.jwt" });
    expect(prisma.user.update.mock.calls[0][0].data.passwordHash).toEqual(expect.any(String));
  });

  it("confirma el mail si no estaba confirmado", async () => {
    const { service, prisma } = makeService({ user: { ...dbUser, emailVerifiedAt: null }, challenge: challenge("RESET_PASSWORD") });
    await service.resetPassword("ana@nodo.test", "123456", "nuevaClave123");
    expect(prisma.user.update.mock.calls[0][0].data.emailVerifiedAt).toEqual(expect.any(Date));
  });

  it("un código incorrecto suma un intento y no cambia nada", async () => {
    const { service, prisma } = makeService({ user: dbUser, challenge: challenge("RESET_PASSWORD") });
    await expect(service.resetPassword("ana@nodo.test", "654321", "nuevaClave123")).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.emailChallenge.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { attempts: { increment: 1 } } });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("sin código de este propósito (solo el de verificar email) no sirve", async () => {
    // findUnique por (userId, RESET_PASSWORD) no encuentra nada: el de VERIFY_EMAIL no cuenta.
    const { service, prisma } = makeService({ user: dbUser, challenge: null });
    await expect(service.resetPassword("ana@nodo.test", "123456", "nuevaClave123")).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("mail inexistente → mismo error que código inválido", async () => {
    const { service } = makeService({ user: null });
    await expect(service.resetPassword("nadie@nodo.test", "123456", "nuevaClave123")).rejects.toThrow("Código inválido o vencido");
  });

  it("cuenta desactivada no puede cambiar la contraseña", async () => {
    const { service, prisma } = makeService({ user: { ...dbUser, active: false }, challenge: challenge("RESET_PASSWORD") });
    await expect(service.resetPassword("ana@nodo.test", "123456", "nuevaClave123")).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

describe("AuthService.login por email", () => {
  it("con @ busca por email sin distinguir mayúsculas", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("password123");
    const { service, prisma } = makeService({ user: { ...dbUser, passwordHash } });
    await expect(service.login({ username: "ANA@Nodo.test", password: "password123" })).resolves.toEqual({ token: "nuevo.jwt" });
    expect(prisma.user.findFirst.mock.calls[0][0].where.email).toEqual({ equals: "ana@nodo.test", mode: "insensitive" });
  });

  it("cuenta solo Google: responde con código para que la web ofrezca Google o crear contraseña", async () => {
    const { service } = makeService({ user: { ...dbUser, passwordHash: null, googleId: "g1" } });
    await expect(service.login({ username: "ana", password: "x" })).rejects.toMatchObject({
      response: { code: "GOOGLE_ACCOUNT" },
    });
  });
});

describe("AuthService.login · contraseña regenerada", () => {
  it("entra igual (aunque el mail no esté confirmado) y avisa que falta completar la cuenta", async () => {
    const argon2 = await import("argon2");
    const passwordHash = await argon2.hash("temporal-123");
    const user = { ...dbUser, passwordHash, emailVerifiedAt: null, mustSetupAccount: true, failedLoginCount: 0, loginLockedUntil: null };
    const { service } = makeService({ user });
    await expect(service.login({ username: "ana", password: "temporal-123" })).resolves.toEqual({
      token: "nuevo.jwt",
      mustSetupAccount: true,
    });
  });
});

describe("AuthService.changePassword", () => {
  it("con la contraseña actual correcta la cambia, cierra sesiones y devuelve token", async () => {
    const hash = await argon2.hash("Vieja12345");
    const { service, prisma } = makeService({ user: { id: "u1", username: "damian", passwordHash: hash, active: true, endDate: null, role: "ROLE_USER", mustSetupAccount: true } });
    const out = await service.changePassword("u1", { currentPassword: "Vieja12345", newPassword: "Nueva12345" });
    expect(out.token).toBe("nuevo.jwt");
    expect(prisma.user.update.mock.calls[0][0].data).toMatchObject({ sessionVersion: { increment: 1 }, mustSetupAccount: false });
  });

  it("con la actual incorrecta → 400 y no cambia nada", async () => {
    const hash = await argon2.hash("Vieja12345");
    const { service, prisma } = makeService({ user: { id: "u1", passwordHash: hash, active: true, endDate: null, role: "ROLE_USER" } });
    await expect(service.changePassword("u1", { currentPassword: "otra", newPassword: "Nueva12345" })).rejects.toThrow("La contraseña actual no es correcta");
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("una cuenta que entra con Google crea su contraseña sin la actual", async () => {
    const { service, prisma } = makeService({ user: { id: "u1", passwordHash: null, googleId: "g1", active: true, endDate: null, role: "ROLE_USER" } });
    await service.changePassword("u1", { newPassword: "Nueva12345" });
    expect(prisma.user.update).toHaveBeenCalled();
  });
});
