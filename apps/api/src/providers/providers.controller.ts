import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Query, Req, UseGuards, UseInterceptors } from "@nestjs/common";
import { atCheckout, PORTAL_SHIPPING_READERS, type PortalShippingOptions } from "./portal-shipping-options";
import { AuthGuard } from "@nestjs/passport";
import { SkipThrottle } from "@nestjs/throttler";
import type { FastifyRequest } from "fastify";
import { isProviderKey, type Provider } from "@nodo/shared";
import { CurrentTenant, CurrentTenantOrNone } from "../common/decorators/current-tenant.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RolesGuard } from "../common/guards/roles.guard";
import { CredentialsService } from "../credentials/credentials.service";
import { commercialId, type TenantContext } from "../tenants/tenant-context.service";
import { assertPermission } from "../tenants/tenant-roles";
import { TenantGuard } from "../tenants/tenant.guard";
import { CostSensitive } from "../pricing/cost-visibility";
import { SalePriced, SalePricingInterceptor } from "../pricing/sale-pricing.interceptor";
import { RequiresActiveSubscription, RequiresCapability } from "../tenants/entitlements";
import { ProvidersService } from "./providers.service";
import { isPcStep } from "../platform-content/pc-specs";
import { InvidAccountService } from "./invid-account.service";
import { forgetSharedPreviews, sharedPreview } from "./shared-preview";
import { InvidOrderService } from "./invid-order.service";
import { NewBytesAccountService } from "./new-bytes-account.service";
import { NewBytesOrderService } from "./new-bytes-order.service";
import { GrupoNucleoOrderService } from "./grupo-nucleo-order.service";
import { AirAccountService } from "./air-account.service";
import { AirOrderService } from "./air-order.service";
import { ElitAccountService } from "./elit-account.service";
import { ElitOrderService } from "./elit-order.service";
import { NewTreeAccountService } from "./new-tree-account.service";
import { NewTreeOrderService } from "./new-tree-order.service";
import { SolutionBoxAccountService } from "./solution-box-account.service";
import { SolutionBoxOrderService } from "./solution-box-order.service";
import { DistecnaOrderService } from "./distecna-order.service";
import { PolytechOrderService } from "./polytech-order.service";
import { SolutionBoxCheckoutDraftDto, SolutionBoxCheckoutPreviewDto } from "./dto/solution-box-checkout.dto";
import { DistecnaCheckoutDraftDto, DistecnaCheckoutPreviewDto } from "./dto/distecna-checkout.dto";
import { PolytechCheckoutDraftDto, PolytechCheckoutPreviewDto } from "./dto/polytech-checkout.dto";
import { NewTreeCheckoutDraftDto, NewTreeCheckoutPreviewDto } from "./dto/new-tree-checkout.dto";
import { OrderApprovalService } from "../orders/order-approval.service";
import type { OrderAuthor } from "./provider-draft";
import { UpdateProviderConfigDto } from "./dto/update-config.dto";
import { InvidCheckoutDraftDto, InvidCheckoutPreviewDto } from "./dto/invid-checkout.dto";
import {
  NewBytesCheckoutCartDto,
  NewBytesCheckoutDraftDto,
  NewBytesCheckoutPreviewDto,
  NewBytesCheckoutShippingDto,
} from "./dto/new-bytes-checkout.dto";
import { GrupoNucleoCheckoutDraftDto, GrupoNucleoCheckoutPreviewDto } from "./dto/grupo-nucleo-checkout.dto";
import { AirCheckoutDraftDto, AirCheckoutPreviewDto } from "./dto/air-checkout.dto";
import { ElitCheckoutDraftDto, ElitCheckoutPreviewDto } from "./dto/elit-checkout.dto";
import { ElitPaymentOperationDto } from "./dto/elit-payment.dto";
import { AccountPortalCache, wantsRefresh } from "./account-portal-cache";
import { parseIncludeOutOfStock } from "./catalog-stock";

function assertProvider(value: string): Provider {
  if (!isProviderKey(value)) {
    throw new BadRequestException(`Proveedor inválido: ${value}`);
  }
  return value;
}

// `RolesGuard` deja pasar todo lo que no declare `@Roles`, así que sumarlo acá no
// restringe nada por sí solo: habilita marcar endpoints sueltos.
// Modo vendedor: las rutas con `@SalePriced` llevan precio de venta (y sin costo para el Vendedor).
@UseGuards(AuthGuard("jwt"), RolesGuard, TenantGuard)
@UseInterceptors(SalePricingInterceptor)
@Controller()
export class ProvidersController {
  constructor(
    private readonly providersService: ProvidersService,
    private readonly credentialsService: CredentialsService,
    private readonly invidAccountService: InvidAccountService,
    private readonly invidOrderService: InvidOrderService,
    private readonly newBytesAccountService: NewBytesAccountService,
    private readonly newBytesOrderService: NewBytesOrderService,
    private readonly grupoNucleoOrderService: GrupoNucleoOrderService,
    private readonly airAccountService: AirAccountService,
    private readonly airOrderService: AirOrderService,
    private readonly elitAccountService: ElitAccountService,
    private readonly elitOrderService: ElitOrderService,
    private readonly newTreeAccountService: NewTreeAccountService,
    private readonly newTreeOrderService: NewTreeOrderService,
    private readonly solutionBoxAccountService: SolutionBoxAccountService,
    private readonly solutionBoxOrderService: SolutionBoxOrderService,
    private readonly distecnaOrderService: DistecnaOrderService,
    private readonly polytechOrderService: PolytechOrderService,
    private readonly orderApproval: OrderApprovalService,
    private readonly accountCache: AccountPortalCache
  ) {}

  /**
   * Un vendedor arma el pedido pero no lo confirma: queda guardado esperando que
   * lo apruebe el dueño. Para el resto, `hold` devuelve `null` y el checkout sigue.
   */
  private hold(tenant: TenantContext, userId: string, provider: Provider, draft: { items?: unknown; notes?: string }) {
    return this.orderApproval.hold(tenant, userId, provider, draft);
  }

  private author(user: { userId: string }, tenant: TenantContext): OrderAuthor {
    return { userId: user.userId, tenantId: tenant.tenantId };
  }

  // Las credenciales son de la organización: quien las pide es el comercio, no la
  // persona que las cargó.
  private async invidCredentials(tenant: TenantContext) {
    const stored = await this.credentialsService.getByProvider(commercialId(tenant), "INVID");
    return JSON.parse(stored.credentialsJson) as Record<string, string>;
  }

  private async newBytesCredentials(tenant: TenantContext) {
    const stored = await this.credentialsService.getByProvider(commercialId(tenant), "NEW_BYTES");
    return JSON.parse(stored.credentialsJson) as Record<string, string>;
  }

  /** Historial real de pedidos de Invid (solo lectura) — usa la credencial del portal ya guardada. */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/INVID/orders")
  async invidOrders(
    @CurrentTenant() tenant: TenantContext,
    @Query("refresh") refresh?: string
  ) {
    const key = `${tenant.tenantId}:INVID:orders`;
    const data = await this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.invidAccountService.getOrders(await this.invidCredentials(tenant))
    );
    return this.invidAccountService.withPaymentReceipts(tenant.tenantId, data);
  }

  /** Saldo y movimientos reales de cuenta corriente de Invid (solo lectura). */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/INVID/account-statement")
  async invidAccountStatement(
    @CurrentTenant() tenant: TenantContext,
    @Query("refresh") refresh?: string
  ) {
    assertPermission(tenant, "providers.account");
    const key = `${tenant.tenantId}:INVID:cta`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.invidAccountService.getAccountStatement(await this.invidCredentials(tenant))
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/INVID/documents")
  async invidDocument(@CurrentTenant() tenant: TenantContext, @Query("href") href: string) {
    return this.invidAccountService.getDocument(await this.invidCredentials(tenant), href);
  }

  @RequiresCapability("providerAccountAccess")
  @Post("providers/INVID/payments/attach")
  async invidPaymentAttach(@CurrentTenant() tenant: TenantContext, @Req() req: FastifyRequest) {
    assertPermission(tenant, "providers.account");
    const files: { field: string; filename: string; mimetype: string; buffer: Buffer }[] = [];
    const extra: Record<string, string> = {};
    for await (const part of req.parts()) {
      if (part.type === "file") {
        if (!part.filename) continue;
        files.push({
          field: part.fieldname,
          filename: part.filename,
          mimetype: part.mimetype,
          buffer: await part.toBuffer(),
        });
      } else {
        extra[part.fieldname] = String(part.value ?? "");
      }
    }
    if (files.length === 0) throw new BadRequestException("No se recibió ningún archivo");
    const bank = extra.bank || extra.banco;
    const notes = extra.notes || extra.observaciones;
    if (!bank?.trim()) throw new BadRequestException("Elegí el banco");
    if (!notes?.trim()) throw new BadRequestException("Completá las observaciones");
    extra.bank = bank;
    extra.notes = notes;
    const result = await this.invidAccountService.attachPayment(
      { tenantId: tenant.tenantId, userId: tenant.userId },
      await this.invidCredentials(tenant),
      files,
      extra
    );
    this.accountCache.invalidate(`${tenant.tenantId}:INVID:orders`);
    return result;
  }

  @RequiresCapability("directCheckout")
  @Get("providers/INVID/checkout/addresses")
  async invidAddresses(@CurrentTenant() tenant: TenantContext) {
    return this.invidOrderService.getAddresses(await this.invidCredentials(tenant));
  }

  @RequiresCapability("directCheckout")
  @Get("providers/INVID/checkout/payments")
  invidPayments() {
    return this.invidOrderService.paymentOptions();
  }

  @RequiresCapability("directCheckout")
  @Get("providers/INVID/checkout/deliveries")
  invidDeliveries() {
    return this.invidOrderService.deliveryOptions();
  }

  @CostSensitive()

  @Get("providers/INVID/drafts")
  invidDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.invidOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/INVID/drafts/:id")
  async invidDraft(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.invidOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Borrador no encontrado");
    return draft;
  }

  @RequiresCapability("directCheckout")
  @Post("providers/INVID/checkout/preview")
  async invidCheckoutPreview(@CurrentTenant() tenant: TenantContext, @Body() dto: InvidCheckoutPreviewDto) {
    const credentials = await this.invidCredentials(tenant);
    return sharedPreview(tenant.tenantId, "INVID", dto, () => this.invidOrderService.preview(credentials, dto, {
      tenantId: tenant.tenantId,
      dropPortalCodes: dto.dropPortalCodes,
    }));
  }

  /** Crea el borrador en Invid (pedido pendiente) y guarda una copia en Nodo. */
  @RequiresCapability("directCheckout")
  @Post("providers/INVID/checkout/draft")
  async invidCheckoutDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: InvidCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "INVID", dto);
    if (held) return held;
    forgetSharedPreviews(tenant.tenantId, "INVID");
    return this.invidOrderService.submitDraft(this.author(user, tenant), await this.invidCredentials(tenant), dto);
  }

  /** Historial real de pedidos web de NewBytes (solo lectura). */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/orders")
  async newBytesOrders(
    @CurrentTenant() tenant: TenantContext,
    @Query("refresh") refresh?: string
  ) {
    const key = `${tenant.tenantId}:NEW_BYTES:orders`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.newBytesAccountService.getOrders(await this.newBytesCredentials(tenant))
    );
  }

  /** Órdenes de compra reales de NewBytes (las que genera el checkout). */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/purchase-orders")
  async newBytesPurchaseOrders(
    @CurrentTenant() tenant: TenantContext,
    @Query("refresh") refresh?: string
  ) {
    const key = `${tenant.tenantId}:NEW_BYTES:purchase-orders`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.newBytesAccountService.getPurchaseOrders(await this.newBytesCredentials(tenant))
    );
  }

  /** Comprobantes / cuenta corriente de NewBytes (solo lectura). */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/account-statement")
  async newBytesAccountStatement(
    @CurrentTenant() tenant: TenantContext,
    @Query("refresh") refresh?: string
  ) {
    assertPermission(tenant, "providers.account");
    const key = `${tenant.tenantId}:NEW_BYTES:cta`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.newBytesAccountService.getAccountStatement(await this.newBytesCredentials(tenant))
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/profile")
  async newBytesProfile(@CurrentTenant() tenant: TenantContext) {
    return this.newBytesAccountService.getProfile(await this.newBytesCredentials(tenant));
  }

  /** Vendedor asignado en New Bytes (nombre, mail, teléfono, WhatsApp). */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/seller")
  async newBytesSeller(@CurrentTenant() tenant: TenantContext) {
    const key = `${tenant.tenantId}:NEW_BYTES:seller`;
    return this.accountCache.wrap(key, false, async () =>
      this.newBytesAccountService.getSeller(await this.newBytesCredentials(tenant))
    );
  }

  /** Gestiones de garantía (postventa) de New Bytes, solo lectura. */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/postsales")
  async newBytesPostsales(@CurrentTenant() tenant: TenantContext, @Query("refresh") refresh?: string) {
    const key = `${tenant.tenantId}:NEW_BYTES:postsales`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.newBytesAccountService.getPostsales(await this.newBytesCredentials(tenant))
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/postsales/:rmaId")
  async newBytesPostsaleDetail(
    @CurrentTenant() tenant: TenantContext,
    @Param("rmaId") rmaId: string,
    @Query("admitted") admitted?: string
  ) {
    return this.newBytesAccountService.getPostsaleDetail(await this.newBytesCredentials(tenant), rmaId, admitted);
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/documents")
  async newBytesDocument(@CurrentTenant() tenant: TenantContext, @Query("voucherId") voucherId: string) {
    return this.newBytesAccountService.getDocument(await this.newBytesCredentials(tenant), voucherId);
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_BYTES/orders/:id")
  async newBytesOrderDetail(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Query("kind") kind?: string,
    @Query("branch") branch?: string
  ) {
    return this.newBytesAccountService.getOrderDetail(await this.newBytesCredentials(tenant), id, kind, branch);
  }

  @RequiresCapability("directCheckout")
  @Get("providers/NEW_BYTES/checkout/addresses")
  async newBytesAddresses(@CurrentTenant() tenant: TenantContext) {
    return this.newBytesOrderService.getAddresses(await this.newBytesCredentials(tenant));
  }

  @RequiresCapability("directCheckout")
  @Get("providers/NEW_BYTES/checkout/payments")
  async newBytesPayments(@CurrentTenant() tenant: TenantContext) {
    return this.newBytesOrderService.getPayments(await this.newBytesCredentials(tenant));
  }

  @CostSensitive()

  @Get("providers/NEW_BYTES/drafts")
  newBytesDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.newBytesOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/NEW_BYTES/drafts/:id")
  async newBytesDraft(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.newBytesOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Pedido no encontrado");
    return draft;
  }

  /** GET /carrito tal cual está en la cuenta. No lo modifica. */
  @RequiresCapability("directCheckout")
  @Get("providers/NEW_BYTES/checkout/portal-cart")
  async newBytesPortalCart(@CurrentTenant() tenant: TenantContext) {
    return this.newBytesOrderService.readPortalCart(await this.newBytesCredentials(tenant), tenant.tenantId);
  }

  /** POST /carrito/new + items. Devuelve el carrito real de NewBytes (subtotales / availability). */
  @RequiresCapability("directCheckout")
  @Post("providers/NEW_BYTES/checkout/cart")
  async newBytesCheckoutCart(@CurrentTenant() tenant: TenantContext, @Body() dto: NewBytesCheckoutCartDto) {
    return this.newBytesOrderService.syncCart(await this.newBytesCredentials(tenant), dto, {
      tenantId: tenant.tenantId,
      dropPortalCodes: dto.dropPortalCodes,
    });
  }

  /** GET /carrito/calcularEnvioPara/{cp}/{idDirCli} sobre el carrito armado. */
  @RequiresCapability("directCheckout")
  @Post("providers/NEW_BYTES/checkout/shipping")
  async newBytesCheckoutShipping(@CurrentTenant() tenant: TenantContext, @Body() dto: NewBytesCheckoutShippingDto) {
    return this.newBytesOrderService.quoteShippingForAddress(await this.newBytesCredentials(tenant), dto, {
      tenantId: tenant.tenantId,
      dropPortalCodes: dto.dropPortalCodes,
    });
  }

  @RequiresCapability("directCheckout")
  @Post("providers/NEW_BYTES/checkout/preview")
  async newBytesCheckoutPreview(@CurrentTenant() tenant: TenantContext, @Body() dto: NewBytesCheckoutPreviewDto) {
    const credentials = await this.newBytesCredentials(tenant);
    return sharedPreview(tenant.tenantId, "NEW_BYTES", dto, () => this.newBytesOrderService.preview(credentials, dto, {
      tenantId: tenant.tenantId,
      dropPortalCodes: dto.dropPortalCodes,
    }));
  }

  /** POST /carrito/process: retiro ({ note, medioDePagoId }) o envío (cotización + idDirCli). */
  @RequiresCapability("directCheckout")
  @Post("providers/NEW_BYTES/checkout/draft")
  async newBytesCheckoutDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: NewBytesCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "NEW_BYTES", dto);
    if (held) return held;
    forgetSharedPreviews(tenant.tenantId, "NEW_BYTES");
    return this.newBytesOrderService.submitDraft(
      this.author(user, tenant),
      await this.newBytesCredentials(tenant),
      dto
    );
  }

  private async credentialsOf(tenant: TenantContext, provider: Provider) {
    const stored = await this.credentialsService.getByProvider(commercialId(tenant), provider);
    return JSON.parse(stored.credentialsJson) as Record<string, string>;
  }

  @RequiresCapability("directCheckout")
  @Get("providers/GRUPO_NUCLEO/checkout/options")
  gnCheckoutOptions() {
    return this.grupoNucleoOrderService.checkoutOptions();
  }

  @CostSensitive()

  @Get("providers/GRUPO_NUCLEO/drafts")
  gnDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.grupoNucleoOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/GRUPO_NUCLEO/drafts/:id")
  async gnDraftById(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.grupoNucleoOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Pedido no encontrado");
    return draft;
  }

  /** La API de GN no expone historial/cta cte — devolvemos copias de Nodo. */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/GRUPO_NUCLEO/account")
  gnAccount(@CurrentTenant() tenant: TenantContext) {
    assertPermission(tenant, "providers.account");
    return this.grupoNucleoOrderService.getAccount(tenant.tenantId);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/GRUPO_NUCLEO/checkout/preview")
  async gnPreview(@CurrentTenant() tenant: TenantContext, @Body() dto: GrupoNucleoCheckoutPreviewDto) {
    return this.grupoNucleoOrderService.preview(await this.credentialsOf(tenant, "GRUPO_NUCLEO"), dto);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/GRUPO_NUCLEO/checkout/draft")
  async gnDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: GrupoNucleoCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "GRUPO_NUCLEO", dto);
    if (held) return held;
    return this.grupoNucleoOrderService.submitDraft(
      this.author(user, tenant),
      await this.credentialsOf(tenant, "GRUPO_NUCLEO"),
      dto
    );
  }

  @RequiresCapability("directCheckout")
  @Get("providers/AIR/checkout/options")
  async airCheckoutOptions(@CurrentTenant() tenant: TenantContext) {
    return this.airOrderService.checkoutOptions(await this.credentialsOf(tenant, "AIR"));
  }

  @CostSensitive()

  @Get("providers/AIR/drafts")
  airDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.airOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/AIR/drafts/:id")
  async airDraftById(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.airOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Pedido no encontrado");
    return draft;
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/AIR/account")
  async airAccount(
    @CurrentTenant() tenant: TenantContext,
    @Query("refresh") refresh?: string
  ) {
    assertPermission(tenant, "providers.account");
    const key = `${tenant.tenantId}:AIR:account`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.airAccountService.getAccount(tenant.tenantId, await this.credentialsOf(tenant, "AIR"))
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/AIR/documents")
  async airDocument(@CurrentTenant() tenant: TenantContext, @Query("href") href: string) {
    return this.airAccountService.getDocument(await this.credentialsOf(tenant, "AIR"), href);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/AIR/checkout/preview")
  async airPreview(@CurrentTenant() tenant: TenantContext, @Body() dto: AirCheckoutPreviewDto) {
    const credentials = await this.credentialsOf(tenant, "AIR");
    return sharedPreview(tenant.tenantId, "AIR", dto, () => this.airOrderService.preview(credentials, {
      items: dto.items,
      sucursal: dto.sucursal ?? "",
      vendedor: dto.vendedor ?? "",
      pago: dto.pago ?? "01",
      entrega: dto.entrega ?? "01",
      transporte: dto.transporte,
      notes: dto.notes,
    }, { tenantId: tenant.tenantId, dropPortalCodes: dto.dropPortalCodes }));
  }

  @RequiresCapability("directCheckout")
  @Post("providers/AIR/checkout/draft")
  async airDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: AirCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "AIR", dto);
    if (held) return held;
    forgetSharedPreviews(tenant.tenantId, "AIR");
    return this.airOrderService.submitDraft(this.author(user, tenant), await this.credentialsOf(tenant, "AIR"), dto);
  }

  @CostSensitive()

  @Get("providers/ELIT/drafts")
  elitDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.elitOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/ELIT/drafts/:id")
  async elitDraftById(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.elitOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Pedido no encontrado");
    return draft;
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/ELIT/account")
  async elitAccount(
    @CurrentTenant() tenant: TenantContext,
    @Query("refresh") refresh?: string
  ) {
    assertPermission(tenant, "providers.account");
    const key = `${tenant.tenantId}:ELIT:account`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.elitAccountService.getAccount(tenant.tenantId, await this.credentialsOf(tenant, "ELIT"))
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/ELIT/salenotes/:number")
  async elitSaleNote(@CurrentTenant() tenant: TenantContext, @Param("number") number: string) {
    return this.elitAccountService.getSaleNote(tenant.tenantId, await this.credentialsOf(tenant, "ELIT"), number);
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/ELIT/documents")
  async elitDocument(
    @CurrentTenant() tenant: TenantContext,
    @Query("form") form: string,
    @Query("number") number: string,
    @Query("kind") kind?: string
  ) {
    return this.elitAccountService.getDocument(await this.credentialsOf(tenant, "ELIT"), { form, number, kind });
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/ELIT/payments")
  async elitPayments(@CurrentTenant() tenant: TenantContext) {
    assertPermission(tenant, "providers.account");
    return this.elitAccountService.getPayments(await this.credentialsOf(tenant, "ELIT"));
  }

  /** Bancos y tipos de operación. No usar GET /account/payments?include=options (crea un informe vacío). */
  @RequiresCapability("providerAccountAccess")
  @Get("providers/ELIT/payments/options")
  async elitPaymentOptions(@CurrentTenant() tenant: TenantContext) {
    assertPermission(tenant, "providers.account");
    return this.elitAccountService.getPaymentOptions(await this.credentialsOf(tenant, "ELIT"));
  }

  @RequiresCapability("providerAccountAccess")
  @Post("providers/ELIT/payments/operation")
  async elitPaymentOperation(@CurrentTenant() tenant: TenantContext, @Body() dto: ElitPaymentOperationDto) {
    assertPermission(tenant, "providers.account");
    return this.elitAccountService.createPaymentOperation(await this.credentialsOf(tenant, "ELIT"), dto);
  }

  @RequiresCapability("providerAccountAccess")
  @Post("providers/ELIT/payments/operation/:id/attach")
  async elitPaymentAttach(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Req() req: FastifyRequest
  ) {
    assertPermission(tenant, "providers.account");
    const file = await req.file();
    if (!file) throw new BadRequestException("No se recibió ningún archivo");
    const buffer = await file.toBuffer();
    return this.elitAccountService.attachPaymentOperation(
      await this.credentialsOf(tenant, "ELIT"),
      id,
      { filename: file.filename, mimetype: file.mimetype, buffer }
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Post("providers/ELIT/payments/finish")
  async elitPaymentFinish(@CurrentTenant() tenant: TenantContext) {
    assertPermission(tenant, "providers.account");
    return this.elitAccountService.finishPayment(await this.credentialsOf(tenant, "ELIT"));
  }

  @RequiresCapability("directCheckout")
  @Post("providers/ELIT/checkout/preview")
  async elitPreview(@CurrentTenant() tenant: TenantContext, @Body() dto: ElitCheckoutPreviewDto) {
    const credentials = await this.credentialsOf(tenant, "ELIT");
    return sharedPreview(tenant.tenantId, "ELIT", dto, () => this.elitOrderService.preview(credentials, dto, {
      tenantId: tenant.tenantId,
      dropPortalCodes: dto.dropPortalCodes,
    }));
  }

  @RequiresCapability("directCheckout")
  @Post("providers/ELIT/checkout/draft")
  async elitDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: ElitCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "ELIT", dto);
    if (held) return held;
    forgetSharedPreviews(tenant.tenantId, "ELIT");
    return this.elitOrderService.submitDraft(this.author(user, tenant), await this.credentialsOf(tenant, "ELIT"), dto);
  }

  // ---------- New Tree (portal newtree.com.ar) ----------
  @CostSensitive()
  @Get("providers/NEW_TREE/drafts")
  newTreeDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.newTreeOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/NEW_TREE/drafts/:id")
  async newTreeDraftById(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.newTreeOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Pedido no encontrado");
    return draft;
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_TREE/account")
  async newTreeAccount(
    @CurrentTenant() tenant: TenantContext,
    @Query("refresh") refresh?: string,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    assertPermission(tenant, "providers.account");
    const key = `${tenant.tenantId}:NEW_TREE:account:${from ?? ""}:${to ?? ""}`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.newTreeAccountService.getAccount(tenant.tenantId, await this.credentialsOf(tenant, "NEW_TREE"), { from, to })
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/NEW_TREE/documents")
  async newTreeDocument(
    @CurrentTenant() tenant: TenantContext,
    @Query("token") token: string,
    @Query("name") name?: string
  ) {
    if (!token) throw new BadRequestException("Falta token");
    return this.newTreeAccountService.getDocument(await this.credentialsOf(tenant, "NEW_TREE"), token, name);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/NEW_TREE/checkout/preview")
  async newTreePreview(@CurrentTenant() tenant: TenantContext, @Body() dto: NewTreeCheckoutPreviewDto) {
    return this.newTreeOrderService.preview(tenant.tenantId, await this.credentialsOf(tenant, "NEW_TREE"), dto);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/NEW_TREE/checkout/draft")
  async newTreeDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: NewTreeCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "NEW_TREE", dto);
    if (held) return held;
    return this.newTreeOrderService.submitDraft(this.author(user, tenant), await this.credentialsOf(tenant, "NEW_TREE"), dto);
  }

  // ---------- Solution Box (API interna de solutionbox.com.ar) ----------
  @CostSensitive()
  @Get("providers/SOLUTION_BOX/drafts")
  solutionBoxDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.solutionBoxOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/SOLUTION_BOX/drafts/:id")
  async solutionBoxDraftById(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.solutionBoxOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Pedido no encontrado");
    return draft;
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/SOLUTION_BOX/account")
  async solutionBoxAccount(@CurrentTenant() tenant: TenantContext, @Query("refresh") refresh?: string) {
    assertPermission(tenant, "providers.account");
    const key = `${tenant.tenantId}:SOLUTION_BOX:account`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.solutionBoxAccountService.getAccount(tenant.tenantId, await this.credentialsOf(tenant, "SOLUTION_BOX"))
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/SOLUTION_BOX/orders/:number/:ext")
  async solutionBoxOrder(@CurrentTenant() tenant: TenantContext, @Param("number") number: string, @Param("ext") ext: string) {
    return this.solutionBoxAccountService.getOrder(await this.credentialsOf(tenant, "SOLUTION_BOX"), number, ext);
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/SOLUTION_BOX/orders/:number/:ext/invoice")
  async solutionBoxInvoice(@CurrentTenant() tenant: TenantContext, @Param("number") number: string, @Param("ext") ext: string) {
    return this.solutionBoxAccountService.getInvoice(await this.credentialsOf(tenant, "SOLUTION_BOX"), number, ext);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/SOLUTION_BOX/checkout/preview")
  async solutionBoxPreview(@CurrentTenant() tenant: TenantContext, @Body() dto: SolutionBoxCheckoutPreviewDto) {
    return this.solutionBoxOrderService.preview(tenant.tenantId, await this.credentialsOf(tenant, "SOLUTION_BOX"), dto);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/SOLUTION_BOX/checkout/draft")
  async solutionBoxDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: SolutionBoxCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "SOLUTION_BOX", dto);
    if (held) return held;
    return this.solutionBoxOrderService.submitDraft(this.author(user, tenant), await this.credentialsOf(tenant, "SOLUTION_BOX"), dto);
  }

  // ---------- Distecna (API pública V1 catálogo / V2 pedidos) ----------
  @CostSensitive()
  @Get("providers/DISTECNA/drafts")
  distecnaDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.distecnaOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/DISTECNA/drafts/:id")
  async distecnaDraftById(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.distecnaOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Pedido no encontrado");
    return draft;
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/DISTECNA/account")
  async distecnaAccount(@CurrentTenant() tenant: TenantContext, @Query("refresh") refresh?: string) {
    assertPermission(tenant, "providers.account");
    const key = `${tenant.tenantId}:DISTECNA:account`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.distecnaOrderService.getAccount(tenant.tenantId, await this.credentialsOf(tenant, "DISTECNA"))
    );
  }

  @RequiresCapability("directCheckout")
  @Post("providers/DISTECNA/checkout/preview")
  async distecnaPreview(@CurrentTenant() tenant: TenantContext, @Body() dto: DistecnaCheckoutPreviewDto) {
    return this.distecnaOrderService.preview(tenant.tenantId, await this.credentialsOf(tenant, "DISTECNA"), dto);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/DISTECNA/checkout/draft")
  async distecnaDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: DistecnaCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "DISTECNA", dto);
    if (held) return held;
    return this.distecnaOrderService.submitDraft(this.author(user, tenant), await this.credentialsOf(tenant, "DISTECNA"), dto);
  }

  @CostSensitive()

  @Get("providers/POLYTECH/drafts")
  polytechDrafts(@CurrentTenant() tenant: TenantContext) {
    return this.polytechOrderService.listDrafts(tenant.tenantId);
  }

  @CostSensitive()

  @Get("providers/POLYTECH/drafts/:id")
  async polytechDraftById(@CurrentTenant() tenant: TenantContext, @Param("id") id: string) {
    const draft = await this.polytechOrderService.getDraft(tenant.tenantId, id);
    if (!draft) throw new NotFoundException("Pedido no encontrado");
    return draft;
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/POLYTECH/account")
  async polytechAccount(@CurrentTenant() tenant: TenantContext, @Query("refresh") refresh?: string) {
    assertPermission(tenant, "providers.account");
    const key = `${tenant.tenantId}:POLYTECH:account`;
    return this.accountCache.wrap(key, wantsRefresh(refresh), async () =>
      this.polytechOrderService.getAccount(tenant.tenantId, await this.credentialsOf(tenant, "POLYTECH"))
    );
  }

  @RequiresCapability("providerAccountAccess")
  @Get("providers/POLYTECH/orders/detail")
  async polytechOrderDetail(
    @CurrentTenant() tenant: TenantContext,
    @Query("stateId") stateId?: string,
    @Query("salesOrderId") salesOrderId?: string
  ) {
    return this.polytechOrderService.getOrderDetail(await this.credentialsOf(tenant, "POLYTECH"), {
      stateId,
      salesOrderId,
    });
  }

  @RequiresCapability("directCheckout")
  @Post("providers/POLYTECH/checkout/preview")
  async polytechPreview(@CurrentTenant() tenant: TenantContext, @Body() dto: PolytechCheckoutPreviewDto) {
    return this.polytechOrderService.preview(tenant.tenantId, await this.credentialsOf(tenant, "POLYTECH"), dto);
  }

  @RequiresCapability("directCheckout")
  @Post("providers/POLYTECH/checkout/draft")
  async polytechDraft(
    @CurrentUser() user: { userId: string },
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: PolytechCheckoutDraftDto
  ) {
    const held = await this.hold(tenant, user.userId, "POLYTECH", dto);
    if (held) return held;
    return this.polytechOrderService.submitDraft(this.author(user, tenant), await this.credentialsOf(tenant, "POLYTECH"), dto);
  }

  @Post("providers/:provider/sync")
  sync(@CurrentTenant() tenant: TenantContext, @Param("provider") provider: string) {
    assertPermission(tenant, "providers.manage");
    return this.providersService.sync(commercialId(tenant), assertProvider(provider));
  }

  @SkipThrottle()
  @Get("providers/:provider/sync/current")
  getCurrentSync(
    @CurrentTenant() tenant: TenantContext,
    @Param("provider") provider: string
  ) {
    return this.providersService.getCurrentSyncRun(commercialId(tenant), assertProvider(provider));
  }

  @SkipThrottle()
  @Get("providers/:provider/sync/runs/page")
  listSyncRunsPage(
    @CurrentTenant() tenant: TenantContext,
    @Param("provider") provider: string,
    @Query("skip") skip?: string,
    @Query("take") take?: string,
    @Query("only") only?: string
  ) {
    return this.providersService.listSyncRunsPage(commercialId(tenant), assertProvider(provider), {
      skip: Number(skip) || 0,
      take: Number(take) || 20,
      only,
    });
  }

  @Get("providers/:provider/catalog/facets")
  catalogFacets(@CurrentTenantOrNone() tenant: TenantContext | null, @Param("provider") provider: string) {
    if (!tenant) return { brands: [], categories: [] };
    return this.providersService.catalogFacets(commercialId(tenant), assertProvider(provider), tenant.userId);
  }

  @SkipThrottle()
  @Get("providers/:provider/sync/runs")
  listSyncRuns(
    @CurrentTenant() tenant: TenantContext,
    @Param("provider") provider: string,
    @Query("take") take?: string
  ) {
    return this.providersService.listSyncRuns(
      commercialId(tenant),
      assertProvider(provider),
      take ? Number(take) : 20
    );
  }

  // El detalle de una corrida trae el antes y el después de cada precio.
  @CostSensitive()
  @SkipThrottle()
  @Get("providers/:provider/sync/runs/:id")
  getSyncRun(
    @CurrentTenant() tenant: TenantContext,
    @Param("provider") provider: string,
    @Param("id") id: string
  ) {
    return this.providersService.getSyncRun(commercialId(tenant), assertProvider(provider), id);
  }

  @SkipThrottle()
  @Get("providers/:provider/status")
  status(@CurrentTenant() tenant: TenantContext, @Param("provider") provider: string) {
    return this.providersService.status(commercialId(tenant), assertProvider(provider));
  }

  /**
   * Formas de envío que expone el portal del distribuidor (solo lectura, nunca
   * toca el carrito del portal). Para cargarlas en la configuración sin tipearlas.
   */
  @Get("providers/:provider/shipping-options")
  async shippingOptions(@CurrentTenant() tenant: TenantContext, @Param("provider") provider: string): Promise<PortalShippingOptions> {
    const key = assertProvider(provider);
    if (!(PORTAL_SHIPPING_READERS as readonly string[]).includes(key)) return atCheckout(key);
    const stored = await this.credentialsService.findByProvider(commercialId(tenant), key);
    if (!stored) {
      return { provider: key, status: "no-account", options: [], note: "Cargá tu cuenta del portal para ver sus formas de envío." };
    }
    const credentials = JSON.parse(stored.credentialsJson) as Record<string, string>;
    try {
      if (key === "NEW_BYTES") return await this.newBytesOrderService.shippingOptions(credentials);
      if (key === "ELIT") return await this.elitOrderService.shippingOptions(credentials);
      return await this.polytechOrderService.shippingOptions(credentials);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { provider: key, status: "error", options: [], note: `No pudimos leer las formas de envío del portal: ${message.slice(0, 160)}` };
    }
  }

  @Get("providers/:provider/config")
  getConfig(@CurrentTenant() tenant: TenantContext, @Param("provider") provider: string) {
    return this.providersService.getConfig(commercialId(tenant), assertProvider(provider));
  }

  @Put("providers/:provider/config")
  updateConfig(
    @CurrentTenant() tenant: TenantContext,
    @Param("provider") provider: string,
    @Body() dto: UpdateProviderConfigDto
  ) {
    assertPermission(tenant, "providers.manage");
    return this.providersService.updateConfig(commercialId(tenant), assertProvider(provider), dto);
  }

  // Estos dos ya no tocan el catálogo de nadie más: borran las ofertas de esta
  // organización y dejan intacta la ficha, que es de toda la plataforma. Aun así
  // vacían el catálogo del comercio entero, así que son del dueño.

  @Post("providers/:provider/clear-zero-stock")
  clearZeroStock(@CurrentTenant() tenant: TenantContext, @Param("provider") provider: string) {
    assertPermission(tenant, "catalog.purge");
    return this.providersService.clearZeroStock(commercialId(tenant), assertProvider(provider));
  }

  @Delete("providers/:provider/products")
  deleteAllProducts(@CurrentTenant() tenant: TenantContext, @Param("provider") provider: string) {
    assertPermission(tenant, "catalog.purge");
    return this.providersService.deleteAllProducts(commercialId(tenant), assertProvider(provider));
  }

  // El catálogo se lee de la organización comercial (espejo si hay). Sin
  // membresía no hay nada que mostrar (vacío, no error). El superadmin de
  // prueba ve el catálogo del Comercio de Pruebas; el carrito es el suyo.

  @SalePriced()
  @RequiresActiveSubscription()
  @Get("search/provider/:provider")
  search(
    @CurrentTenantOrNone() tenant: TenantContext | null,
    @Param("provider") provider: string,
    @Query("name") name = "",
    @Query("brand") brand = "",
    @Query("includeOutOfStock") includeOutOfStock?: string
  ) {
    if (!tenant) return [];
    return this.providersService.search(commercialId(tenant), assertProvider(provider), name, {
      includeOutOfStock: parseIncludeOutOfStock(includeOutOfStock),
      brand: brand.trim() || undefined,
      viewerUserId: tenant.userId,
    });
  }

  @SalePriced()
  @Get("providers/:provider/catalog")
  listCatalog(
    @CurrentTenantOrNone() tenant: TenantContext | null,
    @Param("provider") provider: string,
    @Query("q") q = "",
    @Query("skip") skip?: string,
    @Query("take") take?: string,
    @Query("includeOutOfStock") includeOutOfStock?: string,
    @Query("brand") brand?: string,
    @Query("category") category?: string,
    @Query("sort") sort?: string
  ) {
    if (!tenant) return { total: 0, items: [] };
    return this.providersService.listCatalog(commercialId(tenant), assertProvider(provider), {
      q,
      skip: Number(skip) || 0,
      take: Number(take) || undefined,
      includeOutOfStock: parseIncludeOutOfStock(includeOutOfStock),
      brand: brand || undefined,
      category: category || undefined,
      sort: sort === "price" || sort === "price-desc" || sort === "stock" ? sort : "name",
      viewerUserId: tenant.userId,
    });
  }

  @SalePriced()
  @Get("providers/:provider/products/:externalId")
  async getProduct(
    @CurrentTenant() tenant: TenantContext,
    @Param("provider") provider: string,
    @Param("externalId") externalId: string
  ) {
    const product = await this.providersService.getProduct(
      commercialId(tenant),
      assertProvider(provider),
      externalId,
      tenant.userId
    );
    if (!product) throw new NotFoundException("Producto no encontrado");
    return product;
  }

  /** "Copiar ficha": texto de la ficha enriquecida, con tope diario y registro. */
  @Get("providers/:provider/products/:externalId/rich-text")
  copyRichText(
    @CurrentTenant() tenant: TenantContext,
    @Param("provider") provider: string,
    @Param("externalId") externalId: string
  ) {
    if (!tenant.userId) throw new NotFoundException("Producto no encontrado");
    return this.providersService.copyRichText(commercialId(tenant), assertProvider(provider), externalId, tenant.userId);
  }

  @SalePriced("history")
  @Get("providers/:provider/products/:externalId/price-history")
  getPriceHistory(
    @CurrentTenantOrNone() tenant: TenantContext | null,
    @Param("provider") provider: string,
    @Param("externalId") externalId: string,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    if (!tenant) return [];
    const parse = (s?: string) => {
      if (!s?.trim()) return undefined;
      const d = new Date(s);
      return Number.isNaN(d.getTime()) ? undefined : d;
    };
    return this.providersService.getPriceHistory(
      commercialId(tenant),
      assertProvider(provider),
      externalId,
      { from: parse(from), to: parse(to) }
    );
  }

  /** Árbol de NODO para el comercio; un distribuidor o una marca recibe enabled=false (ve las suyas). */
  @Get("catalog/tree")
  getCategoryTree(@CurrentTenantOrNone() tenant: TenantContext | null) {
    if (!tenant) return { enabled: false, nodes: [] };
    return this.providersService.getCategoryTree(commercialId(tenant), tenant.tenantType, tenant.userId);
  }

  @Get("catalog/categories")
  getCategories(@CurrentTenantOrNone() tenant: TenantContext | null) {
    if (!tenant) return [];
    return this.providersService.getCategories(commercialId(tenant), tenant.userId);
  }

  @Get("catalog/brands")
  getBrands(@CurrentTenantOrNone() tenant: TenantContext | null) {
    if (!tenant) return [];
    return this.providersService.getBrands(commercialId(tenant), tenant.userId);
  }

  @SalePriced()
  @Get("catalog/featured")
  getFeatured(
    @CurrentTenantOrNone() tenant: TenantContext | null,
    @Query("take") take?: string,
    @Query("mixed") mixed?: string,
    @Query("all") all?: string,
  ) {
    if (!tenant) return [];
    return this.providersService.getFeatured(commercialId(tenant), take ? Number(take) : 24, {
      mixed: mixed === "1" || mixed === "true",
      all: all === "1" || all === "true",
      viewerUserId: tenant.userId,
    });
  }

  /** Armador de PC: productos con ficha técnica de un paso, con las ofertas de la cuenta. */
  @SalePriced()
  @Get("pc-builder/parts")
  getPcBuilderParts(@CurrentTenantOrNone() tenant: TenantContext | null, @Query("step") step: string) {
    if (!isPcStep(step)) throw new BadRequestException("Paso del armador inválido");
    if (!tenant) return [];
    return this.providersService.pcBuilderParts(commercialId(tenant), step, tenant.userId);
  }

  @SalePriced()
  @Get("catalog/by-category")
  getByCategory(
    @CurrentTenantOrNone() tenant: TenantContext | null,
    @Query("category") category: string,
    @Query("take") take?: string,
    @Query("includeOutOfStock") includeOutOfStock?: string
  ) {
    if (!category) throw new BadRequestException("Falta el parámetro category");
    if (!tenant) return [];
    return this.providersService.getByCategory(
      commercialId(tenant),
      category,
      take ? Number(take) : 60,
      { includeOutOfStock: parseIncludeOutOfStock(includeOutOfStock), viewerUserId: tenant.userId }
    );
  }

  @SalePriced()
  @Get("catalog/by-provider")
  getByProvider(
    @CurrentTenantOrNone() tenant: TenantContext | null,
    @Query("providers") providers?: string,
    @Query("take") take?: string,
    @Query("includeOutOfStock") includeOutOfStock?: string
  ) {
    if (!tenant) return [];
    const providerList = (providers ?? "")
      .split(",")
      .map((p) => p.trim().toUpperCase())
      .filter((p) => isProviderKey(p));
    if (providerList.length === 0) throw new BadRequestException("Falta el parámetro providers");
    return this.providersService.getByProvider(
      commercialId(tenant),
      providerList,
      take ? Number(take) : 60,
      { includeOutOfStock: parseIncludeOutOfStock(includeOutOfStock), viewerUserId: tenant.userId }
    );
  }

  @SalePriced()
  @Get("catalog/by-brand")
  getByBrand(
    @CurrentTenantOrNone() tenant: TenantContext | null,
    @Query("brand") brand: string,
    @Query("take") take?: string,
    @Query("includeOutOfStock") includeOutOfStock?: string,
    @Query("providers") providers?: string
  ) {
    if (!brand) throw new BadRequestException("Falta el parámetro brand");
    if (!tenant) return [];
    const providerList = (providers ?? "")
      .split(",")
      .map((p) => p.trim().toUpperCase())
      .filter((p) => isProviderKey(p));
    return this.providersService.getByBrand(
      commercialId(tenant),
      brand,
      take ? Number(take) : 60,
      { includeOutOfStock: parseIncludeOutOfStock(includeOutOfStock), providers: providerList, viewerUserId: tenant.userId }
    );
  }
}
