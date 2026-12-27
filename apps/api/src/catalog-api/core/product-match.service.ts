import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import type { ApiPrincipal } from "../auth/api-principal";
import { Errors } from "./api-error";
import { CatalogQueryService } from "./catalog-query.service";
import { matchProducts } from "./product-match";
import { productView } from "./projection";

export interface MatchQuery {
  nombre?: string;
  marca?: string;
  ean?: string;
  part_number?: string;
  /** `ELIT:12345,NEW_BYTES:9876` */
  codigos?: string;
  /** Id del producto en AcuStock: usa el cruce que NODO ya hizo al importar sus fichas. */
  acustock_id?: string;
  limite?: number;
}

const MAX_CODES = 20;

/** `GET /v1/products/match`: los `prd_…` más parecidos a un producto de otro sistema. */
@Injectable()
export class ProductMatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogQueryService
  ) {}

  async match(principal: ApiPrincipal, query: MatchQuery) {
    const codigos = parseCodes(query.codigos);
    if (!query.nombre?.trim() && !query.ean?.trim() && !query.part_number?.trim() && codigos.length === 0 && !query.acustock_id?.trim()) {
      throw Errors.invalidParameter("Mandá al menos uno: `nombre`, `ean`, `part_number`, `codigos` o `acustock_id`.");
    }
    const { vinculadas, nombreAcuStock } = await this.linkedToAcuStock(query.acustock_id);
    const { view, groups, meta } = await this.catalog.allForKey(principal);
    const hits = matchProducts(groups(), { nombre: query.nombre, marca: query.marca, ean: query.ean, partNumber: query.part_number, codigos, vinculadas, nombreAcuStock }, query.limite ?? 3);
    return {
      data: hits.map((hit) => ({
        producto: productView(hit.group, view.ctx),
        puntaje: hit.puntaje,
        motivo: hit.motivos[0]?.detalle ?? null,
        motivos: hit.motivos,
        avisos: hit.avisos,
      })),
      meta: { ...meta, fichaAcuStock: query.acustock_id ? vinculadas.size > 0 : null },
    };
  }

  private async linkedToAcuStock(id: string | undefined): Promise<{ vinculadas: Set<string>; nombreAcuStock?: string }> {
    const sourceId = id?.trim();
    if (!sourceId) return { vinculadas: new Set() };
    const content = await this.prisma.platformProductContent.findUnique({
      where: { source_sourceId: { source: "ACUSTOCK", sourceId } },
      select: { name: true, links: { select: { provider: true, externalId: true }, take: 200 } },
    });
    if (!content) return { vinculadas: new Set() };
    return { vinculadas: new Set(content.links.map((l) => `${l.provider}:${l.externalId}`)), nombreAcuStock: content.name };
  }
}

/** `ELIT:12345,NEW_BYTES:9876` → pares. El código puede tener `:` (se corta en el primero). */
export function parseCodes(raw: string | undefined): [string, string][] {
  if (!raw?.trim()) return [];
  const out: [string, string][] = [];
  for (const part of raw.split(",")) {
    const i = part.indexOf(":");
    const provider = part.slice(0, i).trim().toUpperCase();
    const code = part.slice(i + 1).trim();
    if (i <= 0 || !/^[A-Z0-9_]{2,40}$/.test(provider) || !code) {
      throw Errors.invalidParameter("`codigos` va como DISTRIBUIDOR:código separados por coma, ej. ELIT:12345,NEW_BYTES:9876.");
    }
    out.push([provider, code]);
  }
  if (out.length > MAX_CODES) throw Errors.invalidParameter(`Hasta ${MAX_CODES} códigos por consulta.`);
  return out;
}
