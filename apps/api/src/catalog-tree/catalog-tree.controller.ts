import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { Roles } from "../common/decorators/roles.decorator";
import { RolesGuard } from "../common/guards/roles.guard";
import { CatalogTreeService, type Completion } from "./catalog-tree.service";
import { CompletionAgentService } from "./completion-agent.service";
import { treePath } from "./classify";
import { TREE_NODES } from "./tree.data";
import { SPEC_TEMPLATES } from "./spec-templates.data";

const MAX_IMPORT = 500;

/** Árbol de NODO, cola de pendientes y agente que completa el catálogo. Solo superadmin. */
@UseGuards(RolesGuard)
@Roles("ROLE_ADMIN")
@Controller("admin/catalog-tree")
export class CatalogTreeAdminController {
  constructor(
    private readonly tree: CatalogTreeService,
    private readonly agent: CompletionAgentService
  ) {}

  @Get("summary")
  summary() {
    return this.tree.summary();
  }

  @Get("nodes")
  nodes() {
    return { nodes: TREE_NODES.map((n) => ({ ...n, path: treePath(n.code) })), templates: SPEC_TEMPLATES };
  }

  @Get("gaps")
  gaps(
    @Query("status") status?: string,
    @Query("kind") kind?: string,
    @Query("treeCode") treeCode?: string,
    @Query("provider") provider?: string,
    @Query("take") take?: string,
    @Query("skip") skip?: string
  ) {
    return this.tree.listGaps({ status, kind, treeCode, provider, take: take ? Number(take) : undefined, skip: skip ? Number(skip) : undefined });
  }

  /** Reclasifica, vincula contenido y rearma la cola (en segundo plano). */
  @Post("refresh")
  refresh() {
    void this.tree.refreshAll();
    return { started: true };
  }

  @Post("agent/run")
  runAgent(@Body() body: { budgetUsd?: number; maxItems?: number }) {
    const budgetUsd = body?.budgetUsd != null ? Number(body.budgetUsd) : undefined;
    if (budgetUsd != null && !(budgetUsd > 0 && budgetUsd <= 100)) throw new BadRequestException("Tope entre 0 y 100 USD");
    return this.agent.run("manual", { budgetUsd, maxItems: body?.maxItems ? Number(body.maxItems) : undefined });
  }

  /** Carga de fichas completadas afuera (revisadas): mismas reglas que el agente. */
  @Post("completions")
  async importCompletions(@Body() body: { items?: Completion[] }) {
    const items = Array.isArray(body?.items) ? body.items : [];
    if (!items.length || items.length > MAX_IMPORT) throw new BadRequestException(`Entre 1 y ${MAX_IMPORT} productos por carga`);
    const totals = { products: 0, categories: 0, descriptions: 0, specs: 0, photos: 0, review: 0 };
    for (const c of items) {
      if (!c?.provider || !c?.externalId) continue;
      const r = await this.tree.applyCompletion(c);
      totals.products++;
      if (r.category) totals.categories++;
      if (r.description) totals.descriptions++;
      totals.specs += r.specs;
      if (r.photo) totals.photos++;
      if (r.review) totals.review++;
    }
    return totals;
  }

  @Patch("gaps/:provider/:externalId")
  setStatus(@Param("provider") provider: string, @Param("externalId") externalId: string, @Body() body: { status?: string }) {
    const s = body?.status;
    if (s !== "PENDING" && s !== "SKIPPED" && s !== "DONE") throw new BadRequestException("Estado inválido");
    return this.tree.setGapStatus(provider, externalId, s);
  }

  /** Aprueba lo que el agente dejó para revisar (aplica con confianza total). */
  @Post("gaps/:provider/:externalId/approve")
  approve(@Param("provider") provider: string, @Param("externalId") externalId: string, @Body() body: Partial<Completion>) {
    return this.tree.applyCompletion({ ...body, provider, externalId, confidence: 1 });
  }

  @Patch("products/:provider/:externalId/category")
  async setCategory(@Param("provider") provider: string, @Param("externalId") externalId: string, @Body() body: { code?: string | null }) {
    try {
      await this.tree.setManualCategory(provider, externalId, body?.code ?? null);
      return { ok: true };
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : "No se pudo");
    }
  }

  @Patch("agent/settings")
  async settings(@Body() body: { enabled?: boolean; weeklyBudgetUsd?: number }) {
    return this.tree.saveAgentSettings(body);
  }
}
