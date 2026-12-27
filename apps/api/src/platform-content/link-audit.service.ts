import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import { cronsAreGloballyEnabled } from "../common/cron-window";
import { PrismaService } from "../prisma/prisma.service";
import { nameConflict } from "./name-conflict";

/** Se espera un rato después de arrancar: no competir con el arranque ni con las importaciones. */
const START_DELAY_MS = 3 * 60_000;
const PAGE = 1_000;
/** Se listan todos (son pocos): así se puede revisar uno por uno. */
const SAMPLE = 1_000;

export interface LinkConflict {
  id: string;
  provider: string;
  externalId: string;
  matchedBy: string;
  contentSourceId: string;
  contentName: string;
  rowName: string;
  reason: string;
}

/**
 * Revisa los vínculos entre fichas de AcuStock y fichas de distribuidor
 * (PlatformProductContentLink) y encuentra los que unen productos distintos
 * (nombres que no coinciden en tamaño, capacidad, medida o modelo) y los borra,
 * dejando cada uno en el log. La importación y el enlace automático ya no los
 * vuelven a crear (content-match.ts, CatalogTreeService.linkByIdentity). Los
 * vinculados a mano (NAME) no se tocan.
 */
@Injectable()
export class LinkAuditService implements OnApplicationBootstrap {
  private readonly logger = new Logger(LinkAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (!cronsAreGloballyEnabled()) return;
    setTimeout(() => {
      this.prune().catch((err: unknown) => this.logger.warn(`Revisión de vínculos de fichas: ${String(err)}`));
    }, START_DELAY_MS).unref();
  }

  /** Borra los vínculos que unen productos distintos y deja la lista en el log. */
  async prune() {
    const { total, conflicts } = await this.find();
    const byKind: Record<string, number> = {};
    for (const c of conflicts) byKind[c.matchedBy] = (byKind[c.matchedBy] ?? 0) + 1;
    this.logger.log(`Vínculos de fichas revisados: ${total}, con nombres que no coinciden (se borran): ${conflicts.length} ${JSON.stringify(byKind)}`);
    for (const c of conflicts.slice(0, SAMPLE)) {
      this.logger.log(`Vínculo borrado [${c.matchedBy}] ${c.provider} ${c.externalId} «${c.rowName}» ↔ AcuStock ${c.contentSourceId} «${c.contentName}»: ${c.reason}`);
    }
    for (let i = 0; i < conflicts.length; i += PAGE) {
      await this.prisma.platformProductContentLink.deleteMany({ where: { id: { in: conflicts.slice(i, i + PAGE).map((c) => c.id) } } });
    }
    return { total, removed: conflicts.length, byKind };
  }

  /** Todos los vínculos con nombres incompatibles. Los cargados a mano (NAME) no se revisan. */
  async find(): Promise<{ total: number; conflicts: LinkConflict[] }> {
    const conflicts: LinkConflict[] = [];
    let total = 0;
    let cursor: string | undefined;
    for (;;) {
      const links = await this.prisma.platformProductContentLink.findMany({
        where: { matchedBy: { not: "NAME" } },
        select: { id: true, provider: true, externalId: true, matchedBy: true, content: { select: { sourceId: true, name: true } } },
        orderBy: { id: "asc" },
        take: PAGE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (!links.length) break;
      cursor = links[links.length - 1].id;
      total += links.length;
      const rows = await this.prisma.providerSyncCache.findMany({
        where: { OR: links.map((l) => ({ provider: l.provider, externalId: l.externalId })) },
        select: { provider: true, externalId: true, name: true },
      });
      const nameOf = new Map(rows.map((r) => [`${r.provider}|${r.externalId}`, r.name]));
      for (const l of links) {
        const rowName = nameOf.get(`${l.provider}|${l.externalId}`);
        if (!rowName) continue;
        const reason = nameConflict(l.content.name, rowName);
        if (reason) {
          conflicts.push({
            id: l.id,
            provider: l.provider,
            externalId: l.externalId,
            matchedBy: l.matchedBy,
            contentSourceId: l.content.sourceId,
            contentName: l.content.name,
            rowName,
            reason,
          });
        }
      }
      if (links.length < PAGE) break;
    }
    return { total, conflicts };
  }
}
