import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Res, UseFilters, UseGuards, UseInterceptors } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { ApiBasicAuth, ApiHeader, ApiOperation, ApiParam, ApiProperty, ApiPropertyOptional, ApiSecurity, ApiTags } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import type { FastifyReply } from "fastify";
import { Public } from "../../common/decorators/public.decorator";
import { SkipEnvelope } from "../../common/decorators/skip-envelope.decorator";
import { ApiKeyGuard } from "../auth/api-key.guard";
import { ApiScopes, CurrentApiClient, type ApiPrincipal } from "../auth/api-principal";
import { Errors } from "../core/api-error";
import { IDEMPOTENCY_KEY_PATTERN, V1CheckoutService } from "../commerce/v1-checkout.service";
import { V1CartService } from "../commerce/v1-cart.service";
import { CommonErrors } from "./v1-catalog.controller";
import { V1ExceptionFilter } from "./v1-exception.filter";
import { V1UsageInterceptor } from "./v1-usage.interceptor";

/** Tope de unidades por pedido a la API (una línea o una referencia). */
const MAX_QTY = 999;

export class AddCartItemV1Dto {
  @ApiPropertyOptional({ description: "Id de la oferta (`off_…`, de GET /v1/offers). O si no, `distribuidor` + `codigo`." })
  @IsOptional()
  @IsString()
  @Matches(/^off_[0-9A-Za-z]{10,40}$/)
  oferta?: string;

  @ApiPropertyOptional({ description: "Clave del distribuidor (`ELIT`, `NEW_BYTES`…). Va con `codigo`." })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  distribuidor?: string;

  @ApiPropertyOptional({ description: "Código del producto en el distribuidor. Va con `distribuidor`." })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  codigo?: string;

  @ApiProperty({ minimum: 1, maximum: MAX_QTY })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  cantidad!: number;

  @ApiPropertyOptional({ description: "Para qué es: texto libre que viaja al pedido. AcuStock: `acu:vi:<id del renglón de venta>`.", example: "acu:vi:48211" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referencia?: string;

  @ApiPropertyOptional({ description: "Quién lo pidió (usuario de AcuStock). Viaja al pedido.", example: "mariano" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  solicitado_por?: string;

  @ApiPropertyOptional({ description: "Costo unitario neto en USD que vio quien agregó (solo se informa)." })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  precio_visto?: number;
}

export class UpdateCartItemV1Dto {
  @ApiProperty({ minimum: 0, maximum: MAX_QTY, description: "Línea (`off_…`): unidades totales, 1 o más. Referencia (uuid): sus unidades; 0 la saca." })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_QTY)
  cantidad!: number;
}

export class QuoteV1Dto {
  @ApiProperty({ description: "Clave del distribuidor (`ELIT`, `NEW_BYTES`, `INVID`, `AIR`, `NEW_TREE`, `SOLUTION_BOX`, `GRUPO_NUCLEO`, `DISTECNA`, `POLYTECH`)." })
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  distribuidor!: string;

  @ApiPropertyOptional({ description: "Opciones del distribuidor: los mismos campos que la pantalla de checkout (depósito, forma de pago, entrega…). Ver la guía." })
  @IsOptional()
  @IsObject()
  opciones?: Record<string, unknown>;
}

export class ConfirmV1Dto extends QuoteV1Dto {
  @ApiProperty({ description: "La `cotizacion` que devolvió POST /v1/pedidos/cotizar. Si el carrito cambió, responde 409 `cart_changed`." })
  @IsString()
  @MaxLength(80)
  cotizacion!: string;

  @ApiPropertyOptional({ description: "Nota para el pedido (si el distribuidor la acepta y `opciones` no trae `notes`)." })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notas?: string;
}

function idempotencyHeader(raw: string | undefined): string | null {
  const key = raw?.trim();
  if (!key) return null;
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) throw Errors.idempotencyKeyRequired();
  return key;
}

/**
 * Carrito compartido del comercio (el mismo que se ve en NODO). Solo para la
 * organización habilitada (The Gamer Shop) y con `cart:write`. La key arma el
 * carrito en nombre del dueño.
 */
@ApiTags("Carrito")
@ApiSecurity("ApiKey")
@ApiSecurity("ApiSecret")
@ApiBasicAuth("Basic")
@Public()
@SkipEnvelope()
@SkipThrottle()
@UseGuards(ApiKeyGuard)
@UseFilters(V1ExceptionFilter)
@UseInterceptors(V1UsageInterceptor)
@ApiScopes("cart:write")
@Controller("v1/carrito")
export class V1CartController {
  constructor(private readonly cart: V1CartService) {}

  @Get()
  @ApiOperation({
    summary: "El carrito, agrupado por distribuidor",
    description: "Solo la parte principal de cada distribuidor (online, sin esquemas). Cada línea trae el costo al agregar, el de hoy y sus referencias.",
  })
  @CommonErrors()
  get(@CurrentApiClient() principal: ApiPrincipal) {
    return this.cart.get(principal);
  }

  @Post("items")
  @HttpCode(200)
  @ApiOperation({
    summary: "Agregar un producto",
    description: "Suma unidades a la línea del producto (o la crea) y guarda la referencia. Con `Idempotency-Key`, repetir el pedido no suma dos veces.",
  })
  @ApiHeader({ name: "Idempotency-Key", required: false })
  @CommonErrors()
  add(@CurrentApiClient() principal: ApiPrincipal, @Body() dto: AddCartItemV1Dto, @Headers("idempotency-key") key?: string) {
    return this.cart.add(principal, dto, idempotencyHeader(key));
  }

  @Patch("items/:id")
  @ApiOperation({ summary: "Cambiar cantidad", description: "`id` = línea (`off_…`) o referencia (uuid de `referencias[].id`)." })
  @ApiParam({ name: "id" })
  @CommonErrors()
  update(@CurrentApiClient() principal: ApiPrincipal, @Param("id") id: string, @Body() dto: UpdateCartItemV1Dto) {
    return this.cart.update(principal, id, dto.cantidad);
  }

  @Delete("items/:id")
  @ApiOperation({ summary: "Sacar", description: "Línea (`off_…`): sale entera con sus referencias. Referencia (uuid): salen solo sus unidades." })
  @ApiParam({ name: "id" })
  @CommonErrors()
  remove(@CurrentApiClient() principal: ApiPrincipal, @Param("id") id: string) {
    return this.cart.remove(principal, id);
  }
}

/**
 * Cotizar y confirmar pedidos con lo que hay en el carrito de un distribuidor.
 * Solo The Gamer Shop y con `orders:write`. Cada llamada es una acción de una
 * persona: NODO no reintenta, y repetir la Idempotency-Key no repite el pedido.
 */
@ApiTags("Pedidos")
@ApiSecurity("ApiKey")
@ApiSecurity("ApiSecret")
@ApiBasicAuth("Basic")
@Public()
@SkipEnvelope()
@SkipThrottle()
@UseGuards(ApiKeyGuard)
@UseFilters(V1ExceptionFilter)
@UseInterceptors(V1UsageInterceptor)
@ApiScopes("orders:write")
@Controller("v1/pedidos")
export class V1CheckoutController {
  constructor(private readonly checkout: V1CheckoutService) {}

  @Post("cotizar")
  @HttpCode(200)
  @ApiOperation({
    summary: "Cotizar en vivo el carrito de un distribuidor",
    description: "Pregunta al portal el precio y stock de hoy. Devuelve `cotizacion` (firma de lo cotizado) para confirmar. Una cada 20 s por distribuidor.",
  })
  @CommonErrors()
  quote(@CurrentApiClient() principal: ApiPrincipal, @Body() dto: QuoteV1Dto) {
    return this.checkout.quote(principal, dto);
  }

  @Post()
  @ApiOperation({
    summary: "Confirmar el pedido",
    description:
      "Manda al portal lo cotizado. 201 enviado/fallido, 202 si el portal sigue trabajando (consultá con la misma Idempotency-Key o GET /v1/pedidos/{id}), 200 si la clave ya se usó.",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Única por pedido, 8 a 120 caracteres (letras, números y : _ - .)." })
  @CommonErrors()
  async confirm(
    @CurrentApiClient() principal: ApiPrincipal,
    @Body() dto: ConfirmV1Dto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    const result = await this.checkout.confirm(principal, dto, key);
    reply.status(result.status);
    return result.body;
  }
}
