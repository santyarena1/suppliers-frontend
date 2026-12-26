import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import type { Provider } from "@nodo/shared";
import { AirCheckoutDraftDto, AirCheckoutPreviewDto } from "../../providers/dto/air-checkout.dto";
import { DistecnaCheckoutDraftDto, DistecnaCheckoutPreviewDto } from "../../providers/dto/distecna-checkout.dto";
import { ElitCheckoutDraftDto, ElitCheckoutPreviewDto } from "../../providers/dto/elit-checkout.dto";
import { GrupoNucleoCheckoutDraftDto, GrupoNucleoCheckoutPreviewDto } from "../../providers/dto/grupo-nucleo-checkout.dto";
import { InvidCheckoutDraftDto, InvidCheckoutPreviewDto } from "../../providers/dto/invid-checkout.dto";
import { NewBytesCheckoutDraftDto, NewBytesCheckoutPreviewDto } from "../../providers/dto/new-bytes-checkout.dto";
import { NewTreeCheckoutDraftDto, NewTreeCheckoutPreviewDto } from "../../providers/dto/new-tree-checkout.dto";
import { PolytechCheckoutDraftDto, PolytechCheckoutPreviewDto } from "../../providers/dto/polytech-checkout.dto";
import { SolutionBoxCheckoutDraftDto, SolutionBoxCheckoutPreviewDto } from "../../providers/dto/solution-box-checkout.dto";
import { Errors } from "../core/api-error";
import type { DraftLine } from "./cart-lines";

type DtoClass = new () => object;

/**
 * Lo que valida cada pantalla de checkout de la web, reusado tal cual: las
 * `opciones` de la API son los mismos campos (depósito, forma de pago, entrega…).
 * Los distribuidores sin checkout directo (listas, Masnet, Microglobal…) no están.
 */
export const CHECKOUT_DTOS: Partial<Record<Provider, { preview: DtoClass; draft: DtoClass }>> = {
  INVID: { preview: InvidCheckoutPreviewDto, draft: InvidCheckoutDraftDto },
  NEW_BYTES: { preview: NewBytesCheckoutPreviewDto, draft: NewBytesCheckoutDraftDto },
  ELIT: { preview: ElitCheckoutPreviewDto, draft: ElitCheckoutDraftDto },
  AIR: { preview: AirCheckoutPreviewDto, draft: AirCheckoutDraftDto },
  NEW_TREE: { preview: NewTreeCheckoutPreviewDto, draft: NewTreeCheckoutDraftDto },
  SOLUTION_BOX: { preview: SolutionBoxCheckoutPreviewDto, draft: SolutionBoxCheckoutDraftDto },
  GRUPO_NUCLEO: { preview: GrupoNucleoCheckoutPreviewDto, draft: GrupoNucleoCheckoutDraftDto },
  DISTECNA: { preview: DistecnaCheckoutPreviewDto, draft: DistecnaCheckoutDraftDto },
  POLYTECH: { preview: PolytechCheckoutPreviewDto, draft: PolytechCheckoutDraftDto },
};

/** Lo que arma NODO y no se acepta en `opciones`: los productos salen del carrito y el envío lo maneja NODO. */
const RESERVED = new Set(["items", "background"]);

/** Air sin opciones cotiza con los valores por defecto de la pantalla (ver ProvidersController.airPreview). */
const PREVIEW_DEFAULTS: Partial<Record<Provider, Record<string, unknown>>> = {
  AIR: { sucursal: "", vendedor: "", pago: "01", entrega: "01" },
};

/**
 * Lo que la pantalla exige para confirmar y el DTO no llega a exigir (el campo
 * hereda `@IsOptional` de la cotización): son los chequeos de cada `submitDraft`,
 * que el envío de la API (el de la aprobación) no repite.
 */
const DRAFT_GUARDS: Partial<Record<Provider, (input: Record<string, unknown>) => string | null>> = {
  ELIT: (i) => (i.warehouse == null ? "Elegí el depósito de Elit (`opciones.warehouse`)." : null),
  NEW_BYTES: (i) => (i.medioDePagoId == null ? "Elegí la forma de pago de New Bytes (`opciones.medioDePagoId`)." : null),
  AIR: (i) => {
    if (!i.vendedor) return "Elegí un vendedor de Air (`opciones.vendedor`).";
    if (!i.sucursal) return "Elegí una sucursal de Air (`opciones.sucursal`).";
    if (!i.pago || !i.entrega) return "Elegí forma de pago y entrega de Air (`opciones.pago`, `opciones.entrega`).";
    if (i.entrega === "05") return "Drop Shipping de Air pide una dirección cargada en el portal: usá retiro o transporte.";
    return null;
  },
};

export function supportsCheckout(provider: string): provider is Provider {
  return Object.prototype.hasOwnProperty.call(CHECKOUT_DTOS, provider);
}

/**
 * Arma y valida el pedido para el distribuidor: los productos del carrito más
 * las `opciones`. Devuelve el objeto plano que reciben `preview` y `approveDraft`.
 */
export async function buildCheckoutInput(
  kind: "preview" | "draft",
  provider: Provider,
  lines: DraftLine[],
  opciones: unknown
): Promise<Record<string, unknown>> {
  const dtos = CHECKOUT_DTOS[provider];
  if (!dtos) throw Errors.providerNotOrderable(`Los pedidos a ${provider} no se confirman desde NODO (es un pedido offline).`);
  if (opciones != null && (typeof opciones !== "object" || Array.isArray(opciones))) {
    throw Errors.invalidParameter("`opciones` tiene que ser un objeto.");
  }
  const raw = { ...(opciones as Record<string, unknown> | undefined) };
  const reserved = Object.keys(raw).filter((k) => RESERVED.has(k));
  if (reserved.length) throw Errors.invalidParameter(`\`opciones\` no puede traer ${reserved.join(", ")}: los productos salen del carrito.`);

  const plain = { ...(kind === "preview" ? PREVIEW_DEFAULTS[provider] : {}), ...raw, items: lines };
  const instance = plainToInstance(kind === "preview" ? dtos.preview : dtos.draft, plain);
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length) {
    const problems = errors.flatMap((e) => [
      ...Object.values(e.constraints ?? {}),
      ...(e.children ?? []).flatMap((c) => Object.values(c.constraints ?? {}).map((m) => `${e.property}: ${m}`)),
    ]);
    throw Errors.invalidParameter(`Las opciones no sirven para ${provider}.`, { errors: problems.length ? problems : errors.map((e) => e.property) });
  }
  // Objeto plano (sin las clases del DTO): se guarda tal cual en ProviderOrder.draftInput.
  const input = JSON.parse(JSON.stringify(instance)) as Record<string, unknown>;
  const problem = kind === "draft" ? DRAFT_GUARDS[provider]?.(input) : null;
  if (problem) throw Errors.invalidParameter(problem);
  return input;
}
