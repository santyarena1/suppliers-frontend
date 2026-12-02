import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import type { JwtPayload, UserRole } from "@nodo/shared";
import { PrismaService } from "../prisma/prisma.service";
import { Prisma } from "@prisma/client";
import { MailService } from "../mail/mail.service";
import { InboxService } from "../inbox/inbox.service";
import { TenantContextService } from "../tenants/tenant-context.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { GoogleTokenVerifier } from "./google-token.verifier";
import { isLocked, lockForFailure, minutesLeft } from "./login-lockout";
import { forgetSession } from "./jwt.strategy";
import {
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  RESEND_COOLDOWN_MS,
  RESET_PASSWORD,
  VERIFY_EMAIL,
  emailCodesEqual,
  generateEmailCode,
  hashEmailCode,
} from "./email-codes";

/**
 * Una sesión suplantada es una herramienta de diagnóstico, no una sesión de
 * trabajo: dura poco para que un token olvidado en un equipo deje de servir solo.
 */
const IMPERSONATION_EXPIRES_IN = "1h";
/** Tope total de una sesión «entrar como», aunque se renueve cada hora. */
const IMPERSONATION_MAX_HOURS = 4;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly tenantContext: TenantContextService,
    private readonly mail: MailService,
    private readonly google: GoogleTokenVerifier,
    private readonly config: ConfigService,
    @Optional() private readonly inbox?: InboxService
  ) {}

  async register(dto: RegisterDto) {
    const username = dto.username.trim();
    const email = dto.email.trim().toLowerCase();

    const matches = await this.prisma.user.findMany({
      where: {
        OR: [{ username }, { email: { equals: email, mode: "insensitive" } }],
      },
      take: 2,
    });
    if (matches.length) {
      const byUsername = matches.find((u) => u.username === username) ?? null;
      const byEmail = matches.find((u) => u.email.toLowerCase() === email) ?? null;
      const taken = () =>
        new ConflictException(byUsername ? "El nombre de usuario ya está en uso" : "El email ya está registrado");
      // Usuario de una cuenta y mail de otra: no hay nada que corregir.
      if (byUsername && byEmail && byUsername.id !== byEmail.id) throw taken();

      // Un alta que nunca se confirmó, con la misma contraseña, es de la misma
      // persona: se corrige el mail (o el usuario) y se manda el código de nuevo.
      // Así un mail mal escrito no deja el usuario tomado.
      const pending = (byUsername ?? byEmail)!;
      if (!(await this.isOwnPendingSignup(pending, dto.password))) throw taken();
      return this.retryPendingSignup(pending, username, email);
    }

    const passwordHash = await argon2.hash(dto.password);
    const user = await this.prisma.user.create({
      data: { username, email, passwordHash },
    });
    void this.inbox?.record({
      type: "SIGNUP",
      title: `${user.username} se registró`,
      contactName: user.username,
      contactEmail: user.email,
      userId: user.id,
      data: { Alta: "Usuario y contraseña" },
      notify: false,
    });
    await this.issueVerificationCode(user.id, user.email, user.username);
    return { id: user.id, username: user.username, email: user.email, needsVerification: true };
  }

  /** Alta sin confirmar, creada con usuario y contraseña, sin equipo, y la contraseña coincide. */
  private async isOwnPendingSignup(
    user: { id: string; emailVerifiedAt: Date | null; passwordHash: string | null; mustSetupAccount: boolean; googleId: string | null },
    password: string
  ): Promise<boolean> {
    if (user.emailVerifiedAt || !user.passwordHash || user.mustSetupAccount || user.googleId) return false;
    if (!(await argon2.verify(user.passwordHash, password))) return false;
    const memberships = await this.prisma.tenantMembership.count({ where: { userId: user.id } });
    return memberships === 0;
  }

  /**
   * Reintento de un alta sin confirmar: actualiza mail/usuario si cambiaron y
   * manda un código. Si cambió el mail, el código anterior deja de valer (se
   * mandó a otra casilla) pero la espera entre envíos se respeta igual.
   */
  private async retryPendingSignup(
    pending: { id: string; username: string; email: string },
    username: string,
    email: string
  ) {
    const emailChanged = pending.email.toLowerCase() !== email;
    const usernameChanged = pending.username !== username;
    let user = pending;
    if (emailChanged || usernameChanged) {
      const [updated] = await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: pending.id },
          data: { ...(emailChanged ? { email } : {}), ...(usernameChanged ? { username } : {}) },
        }),
        this.prisma.emailChallenge.updateMany({
          where: { userId: pending.id, purpose: VERIFY_EMAIL },
          data: { expiresAt: new Date() },
        }),
      ]);
      user = updated;
      this.logger.log(`Alta sin confirmar corregida: usuario ${pending.id}${emailChanged ? " (mail nuevo)" : ""}`);
    }
    try {
      await this.issueVerificationCode(user.id, user.email, user.username);
    } catch (err) {
      // Doble click en "Crear cuenta": la web lleva igual a la pantalla del código.
      if (isResendCooldown(err)) {
        throw new BadRequestException({
          message: "Ya te mandamos un código hace menos de un minuto. Revisá el mail o esperá para pedir otro.",
          code: "RESEND_COOLDOWN",
          details: { email: user.email },
        });
      }
      throw err;
    }
    return { id: user.id, username: user.username, email: user.email, needsVerification: true };
  }

  async login(dto: LoginDto) {
    // Usuario o email: con "@" se busca por email (sin distinguir mayúsculas).
    const identifier = dto.username.trim();
    const user = identifier.includes("@")
      ? await this.prisma.user.findFirst({ where: { email: { equals: identifier.toLowerCase(), mode: "insensitive" } } })
      : await this.prisma.user.findUnique({ where: { username: identifier } });
    if (!user) throw new UnauthorizedException("Usuario o contraseña incorrectos");
    if (!user.passwordHash) {
      throw new UnauthorizedException({
        message: "Esta cuenta entra con Google. Usá el botón de Google o creá una contraseña.",
        code: "GOOGLE_ACCOUNT",
      });
    }

    // Bloqueo por cuenta: frena la prueba de contraseñas aunque cambie la IP.
    if (isLocked(user.loginLockedUntil)) {
      throw new UnauthorizedException(
        `Demasiados intentos fallidos. Probá de nuevo en ${minutesLeft(user.loginLockedUntil!)} minutos, o entrá ya con «Olvidé mi contraseña» (te llega un código al mail).`
      );
    }

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) {
      const failed = user.failedLoginCount + 1;
      const lockMs = lockForFailure(failed);
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: failed, ...(lockMs ? { loginLockedUntil: new Date(Date.now() + lockMs) } : {}) },
      });
      if (lockMs) this.logger.warn(`Login bloqueado por intentos fallidos: usuario ${user.id} (${failed} fallos)`);
      throw new UnauthorizedException("Usuario o contraseña incorrectos");
    }
    if (user.failedLoginCount > 0 || user.loginLockedUntil) {
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, loginLockedUntil: null } });
    }

    this.assertAccountUsable(user);
    // Con la contraseña regenerada, confirmar el mail es parte de completar la cuenta.
    if (!user.mustSetupAccount) this.assertEmailVerified(user);

    const token = await this.jwt.signAsync(await this.payloadFor(user));
    return user.mustSetupAccount ? { token, mustSetupAccount: true } : { token };
  }

  async verifyEmail(email: string, code: string) {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.trim().toLowerCase(), mode: "insensitive" } },
    });
    if (!user || user.emailVerifiedAt) {
      throw new BadRequestException("Código inválido o vencido");
    }

    const challenge = await this.prisma.emailChallenge.findUnique({
      where: { userId_purpose: { userId: user.id, purpose: VERIFY_EMAIL } },
    });
    if (!challenge || challenge.attempts >= MAX_ATTEMPTS || challenge.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException("Código inválido o vencido");
    }

    const expected = hashEmailCode(code.trim(), this.pepper());
    if (!emailCodesEqual(challenge.codeHash, expected)) {
      await this.prisma.emailChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException("Código inválido o vencido");
    }

    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } }),
      this.prisma.emailChallenge.delete({ where: { id: challenge.id } }),
    ]);

    this.assertAccountUsable(user);
    const token = await this.jwt.signAsync(await this.payloadFor(user));
    return { token };
  }

  async resendVerification(email: string) {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.trim().toLowerCase(), mode: "insensitive" } },
    });
    // Misma respuesta siempre: no se enumera si el mail existe.
    if (!user || user.emailVerifiedAt) return { sent: true };
    await this.issueVerificationCode(user.id, user.email, user.username);
    return { sent: true };
  }

  /**
   * Manda un código para elegir contraseña nueva (también sirve para que una
   * cuenta creada con Google tenga contraseña). Siempre responde lo mismo: no
   * se puede usar para averiguar qué mails están registrados.
   */
  async forgotPassword(email: string) {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.trim().toLowerCase(), mode: "insensitive" } },
    });
    if (!user || !user.active) return { sent: true };
    try {
      await this.issueCode(user.id, user.email, RESET_PASSWORD, (code) =>
        this.mail.sendPasswordResetCode(user.email, user.username, code)
      );
    } catch (err) {
      // Cooldown o mail caído: la respuesta no cambia, queda en el log.
      this.logger.warn(`No se mandó el código de contraseña a ${user.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
    return { sent: true };
  }

  async resetPassword(email: string, code: string, password: string) {
    const invalid = () => new BadRequestException("Código inválido o vencido");
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.trim().toLowerCase(), mode: "insensitive" } },
    });
    if (!user) throw invalid();

    const challenge = await this.prisma.emailChallenge.findUnique({
      where: { userId_purpose: { userId: user.id, purpose: RESET_PASSWORD } },
    });
    if (!challenge || challenge.attempts >= MAX_ATTEMPTS || challenge.expiresAt.getTime() < Date.now()) {
      throw invalid();
    }
    const expected = hashEmailCode(code.trim(), this.pepper());
    if (!emailCodesEqual(challenge.codeHash, expected)) {
      await this.prisma.emailChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
      throw invalid();
    }
    this.assertAccountUsable(user);

    const passwordHash = await argon2.hash(password);
    const [updated] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          // Contraseña nueva: se cierran las otras sesiones y se levanta el bloqueo.
          sessionVersion: { increment: 1 },
          failedLoginCount: 0,
          loginLockedUntil: null,
          // Recibió el código en ese mail: el mail es suyo.
          ...(user.emailVerifiedAt ? {} : { emailVerifiedAt: new Date() }),
        },
      }),
      this.prisma.emailChallenge.delete({ where: { id: challenge.id } }),
    ]);
    forgetSession(user.id);
    const token = await this.jwt.signAsync(await this.payloadFor(updated));
    return { token };
  }

  async loginWithGoogle(idToken: string) {
    const profile = await this.google.verify(idToken);
    if (!profile.emailVerified) {
      throw new UnauthorizedException("Google no confirmó el email");
    }
    const email = profile.email.trim().toLowerCase();

    let user = await this.prisma.user.findUnique({ where: { googleId: profile.googleId } });
    if (!user) {
      user = await this.prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
      });
    }

    if (user) {
      this.assertAccountUsable(user);
      if (user.googleId && user.googleId !== profile.googleId) {
        throw new ConflictException("El email ya está registrado");
      }
      const data: Prisma.UserUpdateInput = {};
      if (!user.googleId) data.googleId = profile.googleId;
      if (!user.emailVerifiedAt) {
        // Cuenta con ese mail que nunca se confirmó: la contraseña la puso quien la
        // registró, que pudo no ser el dueño del mail. Google prueba que el mail es
        // de esta persona: la contraseña ajena se borra y se cierran las sesiones.
        data.emailVerifiedAt = new Date();
        data.passwordHash = null;
        data.sessionVersion = { increment: 1 };
      }
      if (Object.keys(data).length) {
        user = await this.prisma.user.update({ where: { id: user.id }, data });
        forgetSession(user.id);
      }
    } else {
      const username = await this.uniqueUsername(this.usernameFromEmail(email));
      user = await this.prisma.user.create({
        data: {
          username,
          email,
          googleId: profile.googleId,
          emailVerifiedAt: new Date(),
        },
      });
      void this.inbox?.record({
        type: "SIGNUP",
        title: `${user.username} se registró`,
        contactName: user.username,
        contactEmail: user.email,
        userId: user.id,
        data: { Alta: "Google" },
        notify: false,
      });
    }

    const token = await this.jwt.signAsync(await this.payloadFor(user));
    return { token };
  }

  /**
   * Emite un JWT nuevo para la misma persona (y la misma suplantación, si hay).
   * El token de entrada tiene que seguir siendo válido: esto alarga la sesión
   * mientras la pestaña está abierta, no revive una ya vencida.
   */
  async changePassword(userId: string, dto: { currentPassword?: string; newPassword: string }) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException("Usuario no encontrado");
    this.assertAccountUsable(user);
    // Con contraseña, hay que saber la actual. Una cuenta que entra con Google la crea sin eso.
    if (user.passwordHash) {
      const ok = dto.currentPassword ? await argon2.verify(user.passwordHash, dto.currentPassword) : false;
      if (!ok) throw new BadRequestException("La contraseña actual no es correcta");
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await argon2.hash(dto.newPassword),
        sessionVersion: { increment: 1 },
        failedLoginCount: 0,
        loginLockedUntil: null,
        mustSetupAccount: false,
      },
    });
    forgetSession(userId);
    const token = await this.jwt.signAsync(await this.payloadFor(updated));
    return { token };
  }

  async refresh(session: JwtPayload) {
    const user = await this.prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) throw new UnauthorizedException("Usuario no encontrado");
    this.assertAccountUsable(user);

    if (session.impersonatedBy) {
      // «Entrar como» no se estira para siempre: tope de horas desde que empezó, y
      // quien entró tiene que seguir siendo administrador de NODO.
      const started = session.impersonationStartedAt ?? 0;
      if (!started || Date.now() / 1000 - started > IMPERSONATION_MAX_HOURS * 3600) {
        throw new UnauthorizedException("La sesión como otro usuario venció: volvé a entrar desde Administración");
      }
      const admin = await this.prisma.user.findUnique({ where: { id: session.impersonatedBy }, select: { role: true, active: true } });
      if (!admin || admin.role !== "ROLE_ADMIN" || !admin.active) {
        throw new UnauthorizedException("Ya no podés entrar como otro usuario");
      }
    }
    const extra: Partial<JwtPayload> = session.impersonatedBy
      ? {
          impersonatedBy: session.impersonatedBy,
          impersonatedByUsername: session.impersonatedByUsername,
          impersonationStartedAt: session.impersonationStartedAt,
        }
      : {};
    const payload = await this.payloadFor(user, extra);
    const token = session.impersonatedBy
      ? await this.jwt.signAsync(payload, { expiresIn: IMPERSONATION_EXPIRES_IN })
      : await this.jwt.signAsync(payload);
    return { token };
  }

  /**
   * La sesión del superadmin guardada al usar «Entrar como»: firmada por nosotros,
   * sin vencer, sin cerrar (misma versión de sesión) y de alguien que sigue siendo admin.
   */
  async adminSessionStillValid(token: string): Promise<boolean> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      return false;
    }
    if (payload.impersonatedBy || payload.role !== "ROLE_ADMIN") return false;
    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId },
      select: { role: true, active: true, sessionVersion: true },
    });
    return Boolean(user && user.active && user.role === "ROLE_ADMIN" && user.sessionVersion === (payload.sv ?? 0));
  }

  /**
   * Emite un JWT fresco para un usuario ya autenticado (p. ej. después de crear
   * la organización en el onboarding, cuando el token viejo no traía tenant).
   */
  async issueTokenForUserId(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException("Usuario no encontrado");
    this.assertAccountUsable(user);
    const token = await this.jwt.signAsync(await this.payloadFor(user));
    return { token };
  }

  /**
   * Arma el contenido del token. La organización se resuelve acá, en el momento de
   * emitirlo, para que el resto de la plataforma no tenga que buscarla en cada pedido.
   */
  private async payloadFor(
    user: { id: string; username: string; email: string; role: UserRole; brandId: string | null; sessionVersion?: number },
    extra: Partial<JwtPayload> = {}
  ): Promise<JwtPayload> {
    const tenant = await this.tenantContext.forUser(user.id);
    return {
      sub: user.username,
      userId: user.id,
      role: user.role,
      email: user.email,
      sv: user.sessionVersion ?? 0,
      ...(user.brandId ? { brandId: user.brandId } : {}),
      ...(tenant
        ? {
            tenantId: tenant.tenantId,
            tenantName: tenant.tenantName,
            tenantType: tenant.tenantType,
            tenantRole: tenant.tenantRole,
            commercialTenantId: tenant.commercialTenantId,
          }
        : {}),
      ...extra,
    };
  }

  /**
   * Emite una sesión de `targetUserId` a nombre de un administrador, para poder
   * ver la plataforma exactamente como la ve esa persona.
   *
   * El token resultante lleva marcado quién lo pidió, así ninguna acción hecha
   * durante la suplantación aparece como si la hubiera hecho el usuario real.
   */
  async impersonate(targetUserId: string, admin: JwtPayload) {
    if (targetUserId === admin.userId) {
      throw new BadRequestException("Ya estás usando tu propia cuenta");
    }
    if (admin.impersonatedBy) {
      throw new BadRequestException("Volvé a tu cuenta antes de entrar como otro usuario");
    }

    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) throw new NotFoundException("Usuario no encontrado");
    // Que un administrador pueda volverse otro administrador borraría la
    // diferencia entre ambos en la auditoría.
    if (target.role === "ROLE_ADMIN") {
      throw new BadRequestException("No se puede entrar como otro administrador");
    }

    const payload = await this.payloadFor(target, {
      impersonatedBy: admin.userId,
      impersonatedByUsername: admin.sub,
      impersonationStartedAt: Math.floor(Date.now() / 1000),
    });

    const token = await this.jwt.signAsync(payload, { expiresIn: IMPERSONATION_EXPIRES_IN });

    await this.prisma.auditLogEntry.create({
      data: {
        entityType: "User",
        entityId: target.id,
        action: "IMPERSONATE",
        performedById: admin.userId,
        changes: { targetUsername: target.username, targetRole: target.role },
      },
    });

    return {
      token,
      user: {
        id: target.id,
        username: target.username,
        email: target.email,
        role: target.role,
        active: target.active,
        ...(target.brandId ? { brandId: target.brandId } : {}),
        tenantId: payload.tenantId ?? null,
        tenantName: payload.tenantName ?? null,
        tenantType: payload.tenantType ?? null,
        tenantRole: payload.tenantRole ?? null,
      },
    };
  }

  private assertAccountUsable(user: { active: boolean; endDate: Date | null }) {
    if (!user.active) throw new UnauthorizedException("La cuenta está desactivada");
    if (user.endDate && user.endDate.getTime() < Date.now()) {
      throw new UnauthorizedException("La cuenta venció");
    }
  }

  private assertEmailVerified(user: { email: string; emailVerifiedAt: Date | null }) {
    if (user.emailVerifiedAt) return;
    throw new ForbiddenException({
      message: "Tenés que confirmar tu email para entrar",
      code: "EMAIL_NOT_VERIFIED",
      details: { email: user.email },
    });
  }

  private async issueVerificationCode(userId: string, email: string, username: string) {
    await this.issueCode(userId, email, VERIFY_EMAIL, (code) => this.mail.sendVerificationCode(email, username, code));
  }

  /** Código de 6 dígitos por mail para un propósito, con vencimiento, intentos y espera entre reenvíos. */
  private async issueCode(userId: string, _email: string, purpose: string, send: (code: string) => Promise<void>) {
    const existing = await this.prisma.emailChallenge.findUnique({
      where: { userId_purpose: { userId, purpose } },
    });
    if (existing && Date.now() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS) {
      throw new BadRequestException({
        message: "Esperá un minuto para reenviar el código",
        code: "RESEND_COOLDOWN",
      });
    }

    const code = generateEmailCode();
    const data = {
      codeHash: hashEmailCode(code, this.pepper()),
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
      attempts: 0,
      lastSentAt: new Date(),
    };
    await this.prisma.emailChallenge.upsert({
      where: { userId_purpose: { userId, purpose } },
      create: { userId, purpose, ...data },
      update: data,
    });
    await send(code);
  }

  private pepper(): string {
    return this.config.get<string>("EMAIL_CODE_PEPPER")?.trim() || this.config.get<string>("JWT_SECRET") || "nodo";
  }

  private usernameFromEmail(email: string): string {
    const local = email.split("@")[0] ?? "nodo";
    const cleaned = local.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
    return cleaned.length >= 3 ? cleaned : `nodo${cleaned}`.padEnd(3, "0").slice(0, 32);
  }

  private async uniqueUsername(base: string): Promise<string> {
    const stem = base.slice(0, 32) || "nodo";
    let candidate = stem;
    let n = 1;
    while (await this.prisma.user.findUnique({ where: { username: candidate } })) {
      n += 1;
      const suffix = String(n);
      candidate = `${stem.slice(0, Math.max(1, 32 - suffix.length))}${suffix}`;
    }
    return candidate;
  }
}

function isResendCooldown(err: unknown): boolean {
  if (!(err instanceof BadRequestException)) return false;
  const body = err.getResponse();
  return typeof body === "object" && body !== null && (body as { code?: unknown }).code === "RESEND_COOLDOWN";
}
