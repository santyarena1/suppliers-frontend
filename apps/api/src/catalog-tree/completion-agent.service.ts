import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import axios from "axios";
import { PrismaService } from "../prisma/prisma.service";
import { CatalogSettingsService } from "../catalog/catalog-settings.service";
import { CatalogTreeService, type Completion } from "./catalog-tree.service";
import { treePath } from "./classify";
import { templateFor } from "./gaps";
import { TREE_NODES } from "./tree.data";

/** USD por millón de tokens (entrada, salida). Lo que no figura se estima caro. */
const PRICES: Record<string, [number, number]> = {
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-4.1-mini": [0.4, 1.6],
  "gpt-4.1-nano": [0.1, 0.4],
  "gpt-4.1": [2, 8],
  "gpt-4o": [2.5, 10],
};
const BATCH = 5;
const MAX_ATTEMPTS = 3;
/** No reintentar lo que se probó hace menos que esto. */
const RETRY_AFTER_MS = 6 * 24 * 3_600_000;

const LEAVES = TREE_NODES.filter((n) => !TREE_NODES.some((m) => m.parent === n.code)).map((n) => `${n.code} = ${treePath(n.code).join(" > ")}`);

const SYSTEM = `Sos el catalogador de NODO, una plataforma B2B de tecnología en Argentina.
Completás fichas de productos de informática. Reglas:
- Respondé solo JSON válido: { "items": [ ... ] }, un objeto por producto, con la misma "key".
- Solo datos técnicos que conocés con certeza para ESE modelo exacto (por el nombre, la marca y el número de parte). Si no estás seguro de un dato, no lo pongas. Nunca inventes.
- Los nombres de los datos técnicos son exactamente las etiquetas pedidas; los valores, cortos, con la unidad pedida. En las opciones cerradas usá una de las opciones.
- Descripción: castellano neutro de Argentina, 2 o 3 párrafos cortos, para vender el producto a un comercio. Sin precios, stock, garantía, envíos ni nombres de distribuidores. Sin exagerar.
- shortDescription: una línea (máx. 160 caracteres).
- treeCode: solo si te lo piden; uno de la lista.
- confidence: 0 a 1, qué tan seguro estás de que el producto es el que creés y de los datos.`;

interface AgentItem {
  key: string;
  treeCode?: string | null;
  confidence?: number;
  description?: string | null;
  shortDescription?: string | null;
  specs?: { name: string; value: string }[];
}

/**
 * Agente que completa el catálogo: toma la cola de pendientes por prioridad y,
 * con la IA de NODO, completa descripción, datos técnicos y categoría. Lo que
 * está seguro se aplica solo; lo dudoso queda para revisar. Corta al llegar al
 * tope de gasto de la semana.
 */
@Injectable()
export class CompletionAgentService {
  private readonly logger = new Logger(CompletionAgentService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly settings: CatalogSettingsService,
    private readonly tree: CatalogTreeService
  ) {}

  get model() {
    return this.config.get<string>("CATALOG_AGENT_MODEL") ?? "gpt-4.1-mini";
  }

  async run(kind: "weekly" | "manual", opts: { budgetUsd?: number; maxItems?: number } = {}) {
    if (this.running) return { started: false as const, reason: "already_running" };
    const cfg = await this.prisma.catalogEnrichmentSettings.findUnique({ where: { id: "default" } });
    if (kind === "weekly" && cfg && !cfg.agentEnabled) return { started: false as const, reason: "disabled" };
    const apiKey = await this.settings.readOpenAiKey();
    if (!apiKey) return { started: false as const, reason: "no_key" };
    const budget = opts.budgetUsd ?? cfg?.agentWeeklyBudgetUsd ?? 10;
    const run = await this.prisma.catalogCompletionRun.create({ data: { kind } });
    this.running = true;
    void this.execute(run.id, apiKey, budget, opts.maxItems ?? 100_000)
      .catch(async (err) => {
        this.logger.error(`Agente de catálogo falló: ${err instanceof Error ? err.message : String(err)}`);
        await this.prisma.catalogCompletionRun.update({ where: { id: run.id }, data: { status: "FAILED", finishedAt: new Date(), error: String(err).slice(0, 500) } });
      })
      .finally(() => (this.running = false));
    return { started: true as const, runId: run.id };
  }

  private async execute(runId: string, apiKey: string, budget: number, maxItems: number) {
    const stats = { processed: 0, categories: 0, descriptions: 0, specs: 0, photos: 0, review: 0, failed: 0, calls: 0 };
    let cost = 0;
    const tried = new Set<string>();
    while (cost < budget && stats.processed < maxItems) {
      const gaps = await this.prisma.catalogGap.findMany({
        where: {
          status: "PENDING",
          attempts: { lt: MAX_ATTEMPTS },
          OR: [{ lastAttemptAt: null }, { lastAttemptAt: { lt: new Date(Date.now() - RETRY_AFTER_MS) } }],
          missing: { hasSome: ["description", "specs", "category"] },
        },
        orderBy: { priority: "desc" },
        take: 100,
      });
      const todo = gaps.filter((g) => !tried.has(`${g.provider}|${g.externalId}`));
      if (!todo.length) break;
      for (let i = 0; i < todo.length && cost < budget && stats.processed < maxItems; i += BATCH) {
        const batch = todo.slice(i, i + BATCH);
        batch.forEach((g) => tried.add(`${g.provider}|${g.externalId}`));
        try {
          const { items, usd } = await this.ask(apiKey, batch);
          cost += usd;
          stats.calls++;
          for (const g of batch) {
            const it = items.find((x) => x.key === `${g.provider}|${g.externalId}`);
            stats.processed++;
            if (!it) {
              await this.prisma.catalogGap.update({ where: { id: g.id }, data: { attempts: { increment: 1 }, lastAttemptAt: new Date() } });
              continue;
            }
            const res = await this.tree.applyCompletion({
              provider: g.provider,
              externalId: g.externalId,
              confidence: Number(it.confidence ?? 0),
              treeCode: g.missing.includes("category") ? it.treeCode ?? null : null,
              description: g.missing.includes("description") ? it.description ?? null : null,
              shortDescription: it.shortDescription ?? null,
              specs: Array.isArray(it.specs) ? it.specs : [],
            } satisfies Completion);
            if (res.category) stats.categories++;
            if (res.description) stats.descriptions++;
            stats.specs += res.specs;
            if (res.review) stats.review++;
          }
        } catch (err) {
          stats.failed += batch.length;
          this.logger.warn(`Lote del agente falló: ${err instanceof Error ? err.message : String(err)}`);
          if (stats.failed > 50 && stats.failed > stats.processed) throw err;
        }
        await this.prisma.catalogCompletionRun.update({ where: { id: runId }, data: { stats: stats as Prisma.InputJsonValue, estCostUsd: cost } });
      }
    }
    await this.tree.rebuildGaps();
    const summary =
      `Completé ${stats.descriptions} descripciones, ${stats.specs} datos técnicos y ${stats.categories} categorías ` +
      `en ${stats.processed} productos. ${stats.review} quedaron para revisar. Gasto estimado: USD ${cost.toFixed(2)}.`;
    await this.prisma.catalogCompletionRun.update({
      where: { id: runId },
      data: { status: "DONE", finishedAt: new Date(), stats: stats as Prisma.InputJsonValue, estCostUsd: cost, summary },
    });
    await this.notifyAdmins("Catálogo: corrida semanal del agente", summary);
    this.logger.log(summary);
  }

  private async ask(apiKey: string, batch: { provider: string; externalId: string; name: string; brand: string | null; treeCode: string | null; missing: string[]; missingSpecs: string[] }[]) {
    const products = await this.prisma.providerSyncCache.findMany({
      where: { OR: batch.map((g) => ({ provider: g.provider, externalId: g.externalId })) },
      select: { provider: true, externalId: true, partNumber: true, ean: true, category: true, subcategory: true, description: true, longDescription: true },
    });
    const info = new Map(products.map((p) => [`${p.provider}|${p.externalId}`, p]));
    const needTree = batch.some((g) => g.missing.includes("category"));
    const payload = batch.map((g) => {
      const p = info.get(`${g.provider}|${g.externalId}`);
      const tpl = templateFor(g.treeCode);
      const wanted = tpl
        ? tpl.fields.map((f) => ({ label: f.label, type: f.type, ...(f.unit ? { unit: f.unit } : {}), ...(f.options ? { options: f.options } : {}) }))
        : [];
      return {
        key: `${g.provider}|${g.externalId}`,
        name: g.name,
        brand: g.brand,
        partNumber: p?.partNumber ?? null,
        ean: p?.ean ?? null,
        distributorCategory: [p?.category, p?.subcategory].filter(Boolean).join(" > ") || null,
        distributorText: (p?.longDescription || p?.description || "").replace(/<[^>]+>/g, " ").slice(0, 600) || null,
        category: g.treeCode ? treePath(g.treeCode).join(" > ") : null,
        needs: g.missing.filter((m) => m !== "photo"),
        specsWanted: wanted,
      };
    });
    const prompt =
      (needTree ? `Categorías posibles (treeCode = ruta):\n${LEAVES.join("\n")}\n\n` : "") +
      `Productos:\n${JSON.stringify(payload)}`;
    const baseUrl = (this.config.get<string>("OPENAI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, "");
    const { data } = await axios.post(
      `${baseUrl}/chat/completions`,
      { model: this.model, temperature: 0.2, response_format: { type: "json_object" }, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }] },
      { headers: { Authorization: `Bearer ${apiKey}` }, timeout: 90_000 }
    );
    const [pin, pout] = PRICES[this.model] ?? [2, 8];
    const usd = ((data?.usage?.prompt_tokens ?? 4000) * pin + (data?.usage?.completion_tokens ?? 2000) * pout) / 1_000_000;
    const parsed = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as { items?: AgentItem[] };
    return { items: Array.isArray(parsed.items) ? parsed.items : [], usd };
  }

  /** Aviso a la organización de cada superadmin. */
  async notifyAdmins(title: string, body: string) {
    const admins = await this.prisma.tenantMembership.findMany({
      where: { active: true, user: { role: "ROLE_ADMIN" } },
      select: { tenantId: true },
    });
    const tenants = [...new Set(admins.map((a) => a.tenantId))];
    if (!tenants.length) return;
    await this.prisma.orgNotification.createMany({
      data: tenants.map((t) => ({ toTenantId: t, kind: "SYSTEM" as const, title, body, landingKey: "catalog-agent" })),
    });
  }
}
