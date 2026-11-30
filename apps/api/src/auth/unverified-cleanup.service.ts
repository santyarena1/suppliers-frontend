import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import type { Prisma } from "@prisma/client";
import { CRON_TZ, cronsAreGloballyEnabled } from "../common/cron-window";
import { PrismaService } from "../prisma/prisma.service";

/** Un alta sin confirmar el mail se libera a las 48 h: usuario y mail quedan disponibles otra vez. */
export const UNVERIFIED_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * Solo cuentas que nunca pudieron entrar: sin mail confirmado, con contraseña
 * (las de Google llegan confirmadas), sin Google, sin cuenta a completar, rol
 * común, no creadas por la plataforma y sin nada colgado de ellas. Si cualquiera
 * de esas relaciones existe, la cuenta no se toca.
 */
export function abandonedSignupWhere(now: Date): Prisma.UserWhereInput {
  return {
    emailVerifiedAt: null,
    passwordHash: { not: null },
    googleId: null,
    mustSetupAccount: false,
    role: "ROLE_USER",
    managedByPlatform: false,
    brandId: null,
    createdAt: { lt: new Date(now.getTime() - UNVERIFIED_TTL_MS) },
    memberships: { none: {} },
    savedCredentials: { none: {} },
    cartItems: { none: {} },
    providerOrders: { none: {} },
    ordersCreated: { none: {} },
    ordersApproved: { none: {} },
    favorites: { none: {} },
    notifications: { none: {} },
    accesses: { none: {} },
    auditLogs: { none: {} },
    managedAccounts: { none: {} },
    productManagerScopes: { none: {} },
    chatMessages: { none: {} },
    chatReads: { none: {} },
    chatPins: { none: {} },
    chatReactions: { none: {} },
    chatThreadsAsDistro: { none: {} },
    chatThreadsAsStore: { none: {} },
    tgsSettingsSaved: { none: {} },
    newsCreated: { none: {} },
    joinRequests: { none: {} },
  };
}

/**
 * Limpieza diaria (04:40 AR) de registros abandonados. Así un mail mal escrito
 * no deja el nombre de usuario tomado para siempre. Los códigos de mail se
 * borran en cascada.
 */
@Injectable()
export class UnverifiedCleanupService {
  private readonly logger = new Logger(UnverifiedCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron("40 4 * * *", { timeZone: CRON_TZ })
  async run(now = new Date()) {
    if (!cronsAreGloballyEnabled()) return;
    try {
      const { count } = await this.prisma.user.deleteMany({ where: abandonedSignupWhere(now) });
      if (count) this.logger.log(`Registros sin confirmar borrados (más de 48 h): ${count}`);
    } catch (err) {
      this.logger.error(`No se pudieron borrar los registros sin confirmar: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
