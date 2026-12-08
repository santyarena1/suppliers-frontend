import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { CRON_TZ, shouldRunScheduledJob } from "../common/cron-window";
import { CatalogTreeService } from "./catalog-tree.service";
import { CompletionAgentService } from "./completion-agent.service";

/**
 * - Cada hora: ubica en el árbol los productos nuevos.
 * - Todos los días 7:10 (después de las fichas de AcuStock de las 6:30): todo de nuevo
 *   (clasificación, contenido por EAN/PN y cola de pendientes).
 * - Domingo 7:30: el agente completa la cola hasta el tope de la semana y avisa.
 */
@Injectable()
export class CatalogTreeSchedulerService {
  private readonly logger = new Logger(CatalogTreeSchedulerService.name);

  constructor(
    private readonly tree: CatalogTreeService,
    private readonly agent: CompletionAgentService
  ) {}

  @Cron("40 * * * *", { timeZone: CRON_TZ })
  async hourly() {
    if (!shouldRunScheduledJob()) return;
    await this.safe("nuevos", () => this.tree.refreshAll({ onlyUnclassified: true }));
  }

  @Cron("10 7 * * *", { timeZone: CRON_TZ })
  async daily() {
    if (!shouldRunScheduledJob()) return;
    await this.safe("diaria", () => this.tree.refreshAll());
  }

  @Cron("30 7 * * 0", { timeZone: CRON_TZ })
  async weekly() {
    if (!shouldRunScheduledJob()) return;
    await this.safe("agente", () => this.agent.run("weekly"));
  }

  private async safe(what: string, fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (err) {
      this.logger.error(`Árbol (${what}) falló: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
