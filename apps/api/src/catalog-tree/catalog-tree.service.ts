import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { normalizeBrandKey, normalizeEan, normalizePartNumber } from "../catalog/catalog-enrichment";
import { ACUSTOCK_SOURCE } from "../platform-content/platform-content.service";
import { ImageSyncService } from "../images/image-sync.service";
import { classifyProduct, NODE_BY_CODE, normalizeTreeKey } from "./classify";
import { codeFromAcuStockPath, computeGap, gapPriority, templateFor } from "./gaps";
import { NODO_SOURCE, supplementSourceId, textToHtml, type SpecRow } from "./supplement";
import { nameConflict } from "../platform-content/name-conflict";

const PAGE = 5_000;
const WRITE_CHUNK = 1_000;
/** Vínculos que arma NODO solo (el de AcuStock por código de proveedor siempre gana). */
export const AUTO_LINK_KINDS = ["EAN", "PN", "MASTER"] as const;
/** Una descripción más corta que esto no cuenta (suele ser el nombre repetido). */
const MIN_DESCRIPTION = 60;

/** Lo que devuelve el agente (o una carga revisada) para un producto. */
export interface Completion {
  provider: string;
  externalId: string;
  /** 0–1: qué tan seguro está de los datos. */
  confidence: number;
  treeCode?: string | null;
  description?: string | null;
  shortDescription?: string | null;
  specs?: { name: string; value: string }[];
  images?: string[];
  sources?: string[];
}

export interface ApplyResult {
  category: boolean;
  description: boolean;
  specs: number;
  photo: boolean;
  review: boolean;
}

/** Umbrales: arriba se aplica solo; abajo queda para revisar. */
const MIN_CATEGORY = 0.7;
const MIN_DESCRIPTION_CONF = 0.6;
const MIN_SPECS_VISIBLE = 0.8;
const MIN_PHOTO = 0.85;

@Injectable()
export class CatalogTreeService {
  private readonly logger = new Logger(CatalogTreeService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImageSyncService
  ) {}

  /** Clasificación + vínculos por EAN/PN/grupo + cola de pendientes. */
  async refreshAll(opts: { onlyUnclassified?: boolean } = {}) {
    if (this.running) return { skipped: true as const };
    this.running = true;
    try {
      const links = opts.onlyUnclassified ? null : await this.linkByIdentity();
      const classified = await this.classify(opts);
      const gaps = opts.onlyUnclassified ? null : await this.rebuildGaps();
      return { skipped: false as const, classified, links, gaps };
    } finally {
      this.running = false;
    }
  }

  /* ───────────── Clasificación ───────────── */

  async classify(opts: { onlyUnclassified?: boolean } = {}) {
    const acuPath = new Map<string, string[]>();
    const contentRows = await this.prisma.platformProductContentLink.findMany({
      where: { content: { source: ACUSTOCK_SOURCE } },
      select: { provider: true, externalId: true, content: { select: { category: true } } },
    });
    for (const r of contentRows) acuPath.set(`${r.provider}|${r.externalId}`, r.content.category);

    let cursor: string | undefined;
    const stats = { scanned: 0, changed: 0, byVia: {} as Record<string, number>, none: 0 };
    for (;;) {
      const rows = await this.prisma.providerSyncCache.findMany({
        where: { treeLocked: false, ...(opts.onlyUnclassified ? { treeVia: null } : {}) },
        select: { id: true, provider: true, externalId: true, category: true, subcategory: true, name: true, treeCode: true, treeVia: true },
        orderBy: { id: "asc" },
        take: PAGE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (!rows.length) break;
      cursor = rows[rows.length - 1].id;
      const updates: { id: string; code: string | null; via: string }[] = [];
      for (const r of rows) {
        stats.scanned++;
        // Si el agente ya lo ubicó, solo lo cambia una fuente más confiable (AcuStock).
        const fromAcu = codeFromAcuStockPath(acuPath.get(`${r.provider}|${r.externalId}`) ?? null);
        let code: string | null = null;
        let via = "none";
        if (fromAcu) {
          code = fromAcu;
          via = "acustock";
        } else if (r.treeVia === "ai" && r.treeCode && NODE_BY_CODE.has(r.treeCode)) {
          code = r.treeCode;
          via = "ai";
        } else {
          const c = classifyProduct({ provider: r.provider, category: r.category, subcategory: r.subcategory, name: r.name });
          if (c) {
            code = c.code;
            via = c.via;
          }
        }
        if (!code) stats.none++;
        stats.byVia[via] = (stats.byVia[via] ?? 0) + 1;
        if (code !== r.treeCode || via !== r.treeVia) updates.push({ id: r.id, code, via });
      }
      for (let i = 0; i < updates.length; i += WRITE_CHUNK) {
        const chunk = updates.slice(i, i + WRITE_CHUNK);
        // SQL directo: no mueve updatedAt (la ficha del distribuidor no cambió).
        await this.prisma.$executeRaw`
          UPDATE "ProviderSyncCache" AS c
          SET "treeCode" = v.code, "treeVia" = v.via
          FROM (SELECT unnest(${chunk.map((u) => u.id)}::text[]) AS id,
                       unnest(${chunk.map((u) => u.code)}::text[]) AS code,
                       unnest(${chunk.map((u) => u.via)}::text[]) AS via) v
          WHERE c.id = v.id AND NOT c."treeLocked"`;
      }
      stats.changed += updates.length;
    }
    this.logger.log(`Árbol: ${stats.scanned} fichas, ${stats.changed} cambiaron, ${stats.none} sin ubicar`);
    return stats;
  }

  /** El superadmin pone la categoría a mano (o la libera con null). */
  async setManualCategory(provider: string, externalId: string, code: string | null) {
    if (code && !NODE_BY_CODE.has(code)) throw new Error("Categoría inexistente");
    await this.prisma.providerSyncCache.update({
      where: { provider_externalId: { provider, externalId } },
      data: code ? { treeCode: code, treeVia: "manual", treeLocked: true } : { treeLocked: false, treeVia: null },
    });
  }

  /* ───────────── Contenido de AcuStock en más fichas ───────────── */

  /**
   * AcuStock vincula su ficha a los códigos de distribuidor que conoce. El mismo
   * producto en otro distribuidor (mismo EAN, misma marca + número de parte o el
   * mismo grupo de NODO) también la recibe. Solo si hay un único candidato.
   */
  async linkByIdentity() {
    const contents = await this.prisma.platformProductContent.findMany({
      where: { source: ACUSTOCK_SOURCE },
      select: { id: true, ean: true, partNumber: true, brand: true, name: true },
    });
    const contentName = new Map(contents.map((c) => [c.id, c.name]));
    const byEan = new Map<string, Set<string>>();
    const byPn = new Map<string, Set<string>>();
    const add = (m: Map<string, Set<string>>, k: string | null, id: string) => {
      if (!k) return;
      const s = m.get(k) ?? new Set<string>();
      s.add(id);
      m.set(k, s);
    };
    for (const c of contents) {
      add(byEan, c.ean ? normalizeEan(c.ean) : null, c.id);
      const pn = c.partNumber ? normalizePartNumber(c.partNumber) : null;
      if (pn && pn.length >= 5 && c.brand) add(byPn, `${normalizeBrandKey(c.brand)}|${pn}`, c.id);
    }

    const links = await this.prisma.platformProductContentLink.findMany({ select: { provider: true, externalId: true, contentId: true } });
    const linked = new Map(links.map((l) => [`${l.provider}|${l.externalId}`, l.contentId]));

    // Grupos de NODO (CatalogMaster): si los vinculados del grupo coinciden en un contenido, el resto lo recibe.
    const members = await this.prisma.catalogMasterMember.findMany({ select: { masterId: true, provider: true, externalId: true } });
    const masterContent = new Map<string, Set<string>>();
    const masterOf = new Map<string, string>();
    for (const m of members) {
      const key = `${m.provider}|${m.externalId}`;
      masterOf.set(key, m.masterId);
      const c = linked.get(key);
      if (c) add(masterContent, m.masterId, c);
    }

    const fresh: { contentId: string; provider: string; externalId: string; matchedBy: string }[] = [];
    let cursor: string | undefined;
    for (;;) {
      const rows = await this.prisma.providerSyncCache.findMany({
        select: { id: true, provider: true, externalId: true, ean: true, partNumber: true, brand: true, name: true },
        orderBy: { id: "asc" },
        take: PAGE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (!rows.length) break;
      cursor = rows[rows.length - 1].id;
      for (const r of rows) {
        const key = `${r.provider}|${r.externalId}`;
        if (linked.has(key)) continue;
        const one = (s: Set<string> | undefined) => (s && s.size === 1 ? [...s][0] : null);
        const ean = r.ean ? normalizeEan(r.ean) : null;
        const pn = r.partNumber ? normalizePartNumber(r.partNumber) : null;
        const viaEan = one(ean ? byEan.get(ean) : undefined);
        const viaPn = one(pn && pn.length >= 5 && r.brand ? byPn.get(`${normalizeBrandKey(r.brand)}|${pn}`) : undefined);
        const master = masterOf.get(key);
        const viaMaster = one(master ? masterContent.get(master) : undefined);
        const hit = viaEan ? { c: viaEan, k: "EAN" } : viaPn ? { c: viaPn, k: "PN" } : viaMaster ? { c: viaMaster, k: "MASTER" } : null;
        // Mismo EAN o grupo pero el nombre dice otro tamaño, capacidad o modelo: no se vincula.
        if (hit && nameConflict(contentName.get(hit.c) ?? "", r.name ?? "")) continue;
        if (hit) fresh.push({ contentId: hit.c, provider: r.provider, externalId: r.externalId, matchedBy: hit.k });
      }
    }
    for (let i = 0; i < fresh.length; i += WRITE_CHUNK) {
      await this.prisma.platformProductContentLink.createMany({ data: fresh.slice(i, i + WRITE_CHUNK), skipDuplicates: true });
    }
    const byKind: Record<string, number> = {};
    for (const f of fresh) byKind[f.matchedBy] = (byKind[f.matchedBy] ?? 0) + 1;
    this.logger.log(`Contenido por EAN/PN/grupo: ${fresh.length} fichas nuevas`);
    return { created: fresh.length, byKind };
  }

  /* ───────────── Cola de pendientes ───────────── */

  async rebuildGaps() {
    type Row = {
      provider: string;
      externalId: string;
      name: string;
      brand: string | null;
      treeCode: string | null;
      hasImage: boolean;
      descLen: number;
      offers: bigint;
      inStock: boolean;
      contentId: string | null;
    };
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT c.provider, c."externalId", c.name, c.brand, c."treeCode",
             (coalesce(c."imageUrl", '') <> '') AS "hasImage",
             greatest(length(coalesce(c.description, '')), length(coalesce(c."longDescription", ''))) AS "descLen",
             count(DISTINCT o."tenantId") AS offers,
             bool_or(o.stock IS NULL OR o.stock > 0) AS "inStock",
             l."contentId"
      FROM "ProviderSyncCache" c
      JOIN "TenantProductOffer" o ON o.provider = c.provider AND o."externalId" = c."externalId" AND o.active
      LEFT JOIN "PlatformProductContentLink" l ON l.provider = c.provider AND l."externalId" = c."externalId"
      -- Las listas de demostración no son catálogo real: no entran a la cola.
      WHERE left(c.provider, 10) <> 'LIST_DEMO_'
      GROUP BY c.id, l."contentId"`;

    const contentIds = [...new Set(rows.map((r) => r.contentId).filter((x): x is string => !!x))];
    const contents = new Map<string, { img: boolean; desc: boolean; specs: string[] }>();
    for (let i = 0; i < contentIds.length; i += WRITE_CHUNK) {
      const chunk = await this.prisma.platformProductContent.findMany({
        where: { id: { in: contentIds.slice(i, i + WRITE_CHUNK) } },
        select: { id: true, images: true, descriptionHtml: true, shortDescription: true, specs: true },
      });
      for (const c of chunk) contents.set(c.id, this.contentFacts(c));
    }
    const supplements = new Map<string, { img: boolean; desc: boolean; specs: string[] }>();
    const sup = await this.prisma.platformProductContent.findMany({
      where: { source: NODO_SOURCE },
      select: { sourceId: true, images: true, descriptionHtml: true, shortDescription: true, specs: true },
    });
    for (const s of sup) supplements.set(s.sourceId, this.contentFacts(s));

    const existing = await this.prisma.catalogGap.findMany({ select: { provider: true, externalId: true, status: true } });
    const statusOf = new Map(existing.map((g) => [`${g.provider}|${g.externalId}`, g.status]));
    const seen = new Set<string>();

    const upserts: Prisma.CatalogGapCreateManyInput[] = [];
    const done: string[] = [];
    const count = { active: rows.length, pending: 0, complete: 0, byKind: {} as Record<string, number> };
    for (const r of rows) {
      const key = `${r.provider}|${r.externalId}`;
      seen.add(key);
      const c = r.contentId ? contents.get(r.contentId) : undefined;
      const s = supplements.get(supplementSourceId(r.provider, r.externalId));
      const gap = computeGap({
        treeCode: r.treeCode,
        hasPhoto: r.hasImage || Boolean(c?.img) || Boolean(s?.img),
        hasDescription: Number(r.descLen) >= MIN_DESCRIPTION || Boolean(c?.desc) || Boolean(s?.desc),
        specNames: [...(c?.specs ?? []), ...(s?.specs ?? [])],
      });
      const prev = statusOf.get(key);
      if (!gap.missing.length) {
        count.complete++;
        if (prev && prev !== "DONE") done.push(key);
        continue;
      }
      count.pending++;
      for (const k of gap.missing) count.byKind[k] = (count.byKind[k] ?? 0) + 1;
      upserts.push({
        provider: r.provider,
        externalId: r.externalId,
        name: r.name.slice(0, 300),
        brand: r.brand,
        treeCode: r.treeCode,
        missing: gap.missing,
        missingSpecs: gap.missingSpecs,
        priority: gapPriority({ offers: Number(r.offers), inStock: Boolean(r.inStock), treeCode: r.treeCode, missing: gap.missing }),
        // Lo que un humano dejó para revisar o descartó no vuelve solo a la cola.
        status: prev === "REVIEW" || prev === "SKIPPED" ? prev : "PENDING",
      });
    }

    for (let i = 0; i < upserts.length; i += WRITE_CHUNK) {
      const chunk = upserts.slice(i, i + WRITE_CHUNK);
      await this.prisma.$executeRaw`
        INSERT INTO "CatalogGap" (id, provider, "externalId", name, brand, "treeCode", missing, "missingSpecs", priority, status, "updatedAt")
        SELECT gen_random_uuid()::text, v.provider, v."externalId", v.name, v.brand, v."treeCode",
               string_to_array(v.missing, '|'), CASE WHEN v."missingSpecs" = '' THEN ARRAY[]::text[] ELSE string_to_array(v."missingSpecs", '|') END,
               v.priority, v.status, now()
        FROM (SELECT unnest(${chunk.map((g) => g.provider)}::text[]) AS provider,
                     unnest(${chunk.map((g) => g.externalId)}::text[]) AS "externalId",
                     unnest(${chunk.map((g) => g.name)}::text[]) AS name,
                     unnest(${chunk.map((g) => g.brand ?? null)}::text[]) AS brand,
                     unnest(${chunk.map((g) => g.treeCode ?? null)}::text[]) AS "treeCode",
                     unnest(${chunk.map((g) => (g.missing as string[]).join("|"))}::text[]) AS missing,
                     unnest(${chunk.map((g) => (g.missingSpecs as string[]).join("|"))}::text[]) AS "missingSpecs",
                     unnest(${chunk.map((g) => g.priority ?? 0)}::int[]) AS priority,
                     unnest(${chunk.map((g) => g.status ?? "PENDING")}::text[]) AS status) v
        ON CONFLICT (provider, "externalId") DO UPDATE SET
          name = EXCLUDED.name, brand = EXCLUDED.brand, "treeCode" = EXCLUDED."treeCode",
          missing = EXCLUDED.missing, "missingSpecs" = EXCLUDED."missingSpecs",
          priority = EXCLUDED.priority, status = EXCLUDED.status, "updatedAt" = now()`;
    }
    // Completos: quedan como hechos (sirve para el resumen). Inactivos: afuera.
    for (let i = 0; i < done.length; i += WRITE_CHUNK) {
      const chunk = done.slice(i, i + WRITE_CHUNK);
      await this.prisma.$executeRaw`
        UPDATE "CatalogGap" SET status = 'DONE', missing = ARRAY[]::text[], "missingSpecs" = ARRAY[]::text[], "updatedAt" = now()
        WHERE (provider || '|' || "externalId") = ANY(${chunk}::text[])`;
    }
    const gone = existing.map((g) => `${g.provider}|${g.externalId}`).filter((k) => !seen.has(k));
    for (let i = 0; i < gone.length; i += WRITE_CHUNK) {
      await this.prisma.$executeRaw`DELETE FROM "CatalogGap" WHERE (provider || '|' || "externalId") = ANY(${gone.slice(i, i + WRITE_CHUNK)}::text[])`;
    }
    this.logger.log(`Pendientes: ${count.pending} de ${count.active} activos`);
    return count;
  }

  private contentFacts(c: { images: unknown; descriptionHtml: string | null; shortDescription: string | null; specs: unknown }) {
    const text = (c.descriptionHtml ?? "").replace(/<[^>]+>/g, " ").trim();
    return {
      img: Array.isArray(c.images) && c.images.length > 0,
      desc: text.length >= MIN_DESCRIPTION || (c.shortDescription ?? "").length >= MIN_DESCRIPTION,
      specs: Array.isArray(c.specs) ? (c.specs as SpecRow[]).filter((s) => s?.name && s?.value).map((s) => s.name) : [],
    };
  }

  /* ───────────── Aplicar lo que completa el agente ───────────── */

  async applyCompletion(c: Completion, opts: { photoSource?: "serper_pick" | "agent" } = {}): Promise<ApplyResult> {
    const out: ApplyResult = { category: false, description: false, specs: 0, photo: false, review: false };
    const product = await this.prisma.providerSyncCache.findUnique({
      where: { provider_externalId: { provider: c.provider, externalId: c.externalId } },
      select: { id: true, imageUrl: true, treeCode: true, treeVia: true, treeLocked: true },
    });
    if (!product) return out;
    const conf = Math.max(0, Math.min(1, Number(c.confidence) || 0));
    const review: Record<string, unknown> = {};

    // Categoría: solo si no tiene una más confiable.
    if (c.treeCode && NODE_BY_CODE.has(c.treeCode) && !product.treeLocked) {
      const weak = !product.treeCode || ["name", "category", "none", null].includes(product.treeVia);
      if (weak && c.treeCode !== product.treeCode) {
        if (conf >= MIN_CATEGORY) {
          await this.prisma.providerSyncCache.update({ where: { id: product.id }, data: { treeCode: c.treeCode, treeVia: "ai" } });
          out.category = true;
        } else review.treeCode = c.treeCode;
      }
    }
    const code = out.category ? c.treeCode! : product.treeCode;

    // Descripción y datos técnicos: al contenido de NODO de esta ficha.
    const sourceId = supplementSourceId(c.provider, c.externalId);
    const current = await this.prisma.platformProductContent.findUnique({ where: { source_sourceId: { source: NODO_SOURCE, sourceId } } });
    const specs: SpecRow[] = Array.isArray(current?.specs) ? [...(current!.specs as unknown as SpecRow[])] : [];
    const have = new Set(specs.map((s) => normalizeTreeKey(s.name)));
    const tpl = templateFor(code);
    const groupOf = new Map((tpl?.fields ?? []).map((f) => [normalizeTreeKey(f.label), f.group ?? null]));
    for (const s of c.specs ?? []) {
      const name = String(s.name ?? "").trim().slice(0, 120);
      const value = String(s.value ?? "").trim().slice(0, 500);
      if (!name || !value || have.has(normalizeTreeKey(name))) continue;
      have.add(normalizeTreeKey(name));
      specs.push({ group: groupOf.get(normalizeTreeKey(name)) ?? null, name, value, ...(conf < MIN_SPECS_VISIBLE ? { estimated: true } : {}) });
      out.specs++;
    }
    let descriptionHtml = current?.descriptionHtml ?? null;
    let shortDescription = current?.shortDescription ?? null;
    const desc = (c.description ?? "").trim();
    if (desc.length >= MIN_DESCRIPTION && !descriptionHtml) {
      if (conf >= MIN_DESCRIPTION_CONF) {
        descriptionHtml = /<\/?(p|ul|li|br|h\d)\b/i.test(desc) ? desc.slice(0, 20_000) : textToHtml(desc.slice(0, 20_000));
        shortDescription = (c.shortDescription ?? "").trim().slice(0, 1000) || null;
        out.description = true;
      } else review.description = desc;
    }
    if (out.description || out.specs) {
      const p = await this.prisma.providerSyncCache.findUnique({ where: { id: product.id }, select: { name: true, brand: true, ean: true, partNumber: true } });
      const data = {
        name: p!.name,
        brand: p!.brand,
        ean: p!.ean,
        partNumber: p!.partNumber,
        category: code ? [code] : [],
        shortDescription,
        descriptionHtml,
        specs: specs as unknown as Prisma.InputJsonValue,
        sourceUpdatedAt: new Date(),
      };
      await this.prisma.platformProductContent.upsert({
        where: { source_sourceId: { source: NODO_SOURCE, sourceId } },
        create: { source: NODO_SOURCE, sourceId, images: [], ...data },
        update: data,
      });
    }

    // Foto: se baja y se guarda como asset propio (nunca un link ajeno).
    const photo = (c.images ?? []).find((u) => /^https?:\/\//i.test(u));
    if (photo && !product.imageUrl) {
      if (conf >= MIN_PHOTO) {
        try {
          await this.images.setProductImage(product.id, photo, opts.photoSource ?? "agent");
          out.photo = true;
        } catch {
          review.images = c.images;
        }
      } else review.images = c.images;
    }

    out.review = Object.keys(review).length > 0;
    await this.prisma.catalogGap.updateMany({
      where: { provider: c.provider, externalId: c.externalId },
      data: {
        attempts: { increment: 1 },
        lastAttemptAt: new Date(),
        ...(out.review ? { status: "REVIEW", proposal: { ...review, confidence: conf, sources: c.sources ?? [] } as Prisma.InputJsonValue } : {}),
      },
    });
    return out;
  }

  /* ───────────── Lectura ───────────── */

  async summary() {
    const cfg = await this.prisma.catalogEnrichmentSettings.findUnique({ where: { id: "default" } });
    const [byStatus, byKind, byVia, runs] = await Promise.all([
      this.prisma.catalogGap.groupBy({ by: ["status"], _count: true }),
      this.prisma.$queryRaw<{ kind: string; n: bigint }[]>`
        SELECT unnest(missing) AS kind, count(*) AS n FROM "CatalogGap" WHERE status IN ('PENDING','REVIEW') GROUP BY 1`,
      this.prisma.$queryRaw<{ via: string | null; n: bigint }[]>`
        SELECT c."treeVia" AS via, count(DISTINCT c.id) AS n
        FROM "ProviderSyncCache" c JOIN "TenantProductOffer" o ON o.provider = c.provider AND o."externalId" = c."externalId" AND o.active
        GROUP BY 1`,
      this.prisma.catalogCompletionRun.findMany({ orderBy: { startedAt: "desc" }, take: 10 }),
    ]);
    return {
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count])),
      missing: Object.fromEntries(byKind.map((r) => [r.kind, Number(r.n)])),
      classification: Object.fromEntries(byVia.map((r) => [r.via ?? "none", Number(r.n)])),
      runs,
      agent: { enabled: cfg?.agentEnabled ?? true, weeklyBudgetUsd: cfg?.agentWeeklyBudgetUsd ?? 10 },
    };
  }

  listGaps(opts: { status?: string; kind?: string; treeCode?: string; provider?: string; take?: number; skip?: number }) {
    const take = Math.min(Math.max(opts.take ?? 50, 1), 500);
    return this.prisma.catalogGap.findMany({
      where: {
        status: opts.status ?? "PENDING",
        ...(opts.kind ? { missing: { has: opts.kind } } : {}),
        ...(opts.treeCode ? { treeCode: opts.treeCode } : {}),
        ...(opts.provider ? { provider: opts.provider } : {}),
      },
      orderBy: [{ priority: "desc" }, { name: "asc" }],
      take,
      skip: opts.skip ?? 0,
    });
  }

  async setGapStatus(provider: string, externalId: string, status: "PENDING" | "SKIPPED" | "DONE") {
    await this.prisma.catalogGap.update({
      where: { provider_externalId: { provider, externalId } },
      data: { status, ...(status !== "SKIPPED" ? { proposal: Prisma.DbNull } : {}) },
    });
  }

  async saveAgentSettings(body: { enabled?: boolean; weeklyBudgetUsd?: number }) {
    const data: { agentEnabled?: boolean; agentWeeklyBudgetUsd?: number } = {};
    if (typeof body.enabled === "boolean") data.agentEnabled = body.enabled;
    if (body.weeklyBudgetUsd != null) {
      const v = Number(body.weeklyBudgetUsd);
      if (!(v >= 0 && v <= 200)) throw new Error("Tope entre 0 y 200 USD");
      data.agentWeeklyBudgetUsd = v;
    }
    const row = await this.prisma.catalogEnrichmentSettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
    return { enabled: row.agentEnabled, weeklyBudgetUsd: row.agentWeeklyBudgetUsd };
  }
}
