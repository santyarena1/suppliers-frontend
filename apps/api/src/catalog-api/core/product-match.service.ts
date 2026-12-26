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
    const vinculadas = await this.linkedToAcuStock(query.acustock_id);
    const { view, groups, meta } = await this.catalog.allForKey(principal);
    const hits = matchProducts(groups(), { nombre: query.nombre, marca: query.marca, ean: query.ean, partNumber: query.part_number, codigos, vinculadas }, query.limite ?? 3);
    return {
      data: hits.map((hit) => ({
        producto: productView(hit.group, view.ctx),
        puntaje: hit.puntaje,
        motivo: hit.motivos[0].detalle,
        motivos: hit.motivos,
      })),
      meta: { ...meta, fichaAcuStock: query.acustock_id ? vinculadas.size > 0 : null },
    };
  }

  private async linkedToAcuStock(id: string | undefined): Promise<Set<string>> {
    const sourceId = id?.trim();
    if (!sourceId) return new Set();
    const links = await this.prisma.platformProductContentLink.findMany({
      where: { content: { source: "ACUSTOCK", sourceId } },
      select: { provider: true, externalId: true },
      take: 200,
    });
    return new Set(links.map((l) => `${l.provider}:${l.externalId}`));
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
