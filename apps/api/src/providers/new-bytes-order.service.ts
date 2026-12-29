import { assertPortalCartMatches, type CartLine } from "./cart-match";
import { atCheckout, type PortalShippingOptions } from "./portal-shipping-options";
import { BadGatewayException, BadRequestException, Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { PortalCartSnapshotService } from "./portal-cart-snapshot.service";
import {
  asNumber,
  asRecord,
  asString,
  hasNbPortalLogin,
  NewBytesApiClient,
  parseNbCredentials,
  unwrapNbList,
} from "./new-bytes-client";
import {
  buildNbProcessBody,
  extractProcessResult,
  filterPaymentsForDelivery,
  mapPaymentOption,
  NB_PICKUP_BRANCH,
  parseNbAvailability,
  parseNbSubtotales,
  parseShippingQuote,
  type NbAvailability,
  type NbDatosBultos,
  type NbDeliveryMode,
  type NbPaymentOption,
  type NbShippingQuote,
  type NbSubtotales,
} from "./new-bytes.mapper";
import { mapProviderDraft, orderOwner, type OrderAuthor } from "./provider-draft";
import { snapshotJson } from "./json-value";
import { cartSnapshotOf, type PortalReconcileFor } from "./portal-cart-sync";
import { portalAccountKey, withPortalCartLock } from "./portal-cart-lock";
import { parseNbDropshippingFee } from "./new-bytes-extras.mapper";

/** Cuántos productos recuerda la foto de New Bytes (lo último que cargó NODO). */
const NB_SNAPSHOT_MAX_CODES = 300;
/** Hasta acá el catálogo leído se usa tal cual; después se vuelve a bajar por atrás. */
const NB_CATALOG_CACHE_MS = 60_000;
/** Más viejo que esto no sirve para hablar de stock. */
const NB_CATALOG_MAX_AGE_MS = 10 * 60_000;
/** Lo que una cotización espera al catálogo si todavía no hay uno: sigue sin control de stock. */
const NB_CATALOG_WAIT_MS = 3_000;
/** Al confirmar se espera más, porque de eso depende avisar qué falta. */
const NB_CATALOG_WAIT_CONFIRM_MS = 20_000;
/** Después de una falla no se insiste enseguida. */
const NB_CATALOG_RETRY_MS = 2 * 60_000;

function nbAccountKey(credentials: Record<string, string>): string {
  return portalAccountKey("NEW_BYTES", parseNbCredentials(credentials).user);
}

/**
 * Foto de lo que NODO cargó en New Bytes: lo de ahora más lo de las cargas
 * anteriores. Cotizar un pedido retenido o abrir otra pestaña carga otro
 * carrito; con solo la última carga, lo de las anteriores aparecía como
 * "cargado en el portal" aunque lo hubiera puesto NODO.
 */
export function mergeNbSnapshot(
  previous: Record<string, number> | null,
  loaded: Record<string, number>
): Record<string, number> {
  const next: Record<string, number> = { ...(previous ?? {}) };
  for (const [code, qty] of Object.entries(loaded)) {
    delete next[code];
    next[code] = qty;
  }
  const codes = Object.keys(next);
  for (const code of codes.slice(0, Math.max(0, codes.length - NB_SNAPSHOT_MAX_CODES))) delete next[code];
  return next;
}

export interface NewBytesCartItems {
  items: { code: string; qty: number; name?: string }[];
}

export interface NewBytesDraftInput extends NewBytesCartItems {
  delivery: NbDeliveryMode;
  medioDePagoId?: number;
  addressId?: string;
  medioDeEnvioId?: number;
  notes?: string;
  dropShipping?: boolean;
  dropShippingClientName?: string;
  dropShippingClientEmail?: string;
  background?: boolean;
}

interface NbAddress {
  id: string;
  label: string;
  addressLine: string;
  postalCode?: string;
  isDefault: boolean;
  raw: Record<string, unknown>;
}

interface PreparedCart {
  api: NewBytesApiClient;
  /** Lo que el portal dice que quedó cargado; `null` si la respuesta no se pudo leer con certeza. */
  loaded: CartLine[] | null;
  /** Solo nombres de campos de `GET carrito`, para el log cuando no se puede leer. */
  cartShape: string;
  items: { code: string; qty: number; name: string; price: number; subtotal: number; finalPrice?: number; ivaPercent?: number; stock?: number; inCart: number }[];
  /** Lo que New Bytes no puede vender en la cantidad pedida, según su catálogo. */
  short: NbShortLine[];
  catalog: Map<string, NbCatalogStock> | null;
  payments: NbPaymentOption[];
  addresses: NbAddress[];
  subtotales: NbSubtotales;
  availability: NbAvailability;
}

/**
 * Código y cantidad de un renglón de `GET carrito`. New Bytes devuelve
 * `{ Cart, items }` con cada renglón como el producto del catálogo
 * (`id`, `amountInCart`); la forma vieja era `{ productId, amount }`.
 */
function nbCartRow(row: unknown): { code?: string; qty?: number; rec: Record<string, unknown> } {
  const rec = asRecord(row) ?? {};
  const product = asRecord(rec.product);
  const code = asString(rec.productId) || asString(product?.id) || asString(rec.id);
  const qty = asNumber(rec.amountInCart) ?? asNumber(rec.amount) ?? asNumber(rec.qty);
  return { code, qty, rec };
}

export interface NbCatalogStock {
  amount?: number;
  available?: number;
  /** Tope de lo que informa: en el tope significa "N o más". */
  limit?: number;
}

/**
 * Stock por producto según el catálogo (`GET /`). `GET carrito` no trae stock, y
 * `carrito/process` rechaza todo el pedido sin decir qué producto falta.
 * `null` si el catálogo no se pudo leer: no se sabe nada, no que no haya stock.
 */
export function nbCatalogStock(body: unknown): Map<string, NbCatalogStock> | null {
  const rows = unwrapNbList(body);
  if (rows.length === 0) return null;
  const catalog = new Map<string, NbCatalogStock>();
  for (const row of rows) {
    const rec = asRecord(row);
    const code = asString(rec?.id);
    if (!rec || !code) continue;
    catalog.set(code, {
      amount: asNumber(rec.amountStock),
      available: asNumber(rec.availableStock),
      limit: asNumber(rec.stockDisplayLimit),
    });
  }
  return catalog.size > 0 ? catalog : null;
}

/**
 * Unidades seguras de un producto, o `undefined` si no hay un número firme.
 * Si no está en el catálogo es 0: los pedidos rechazados tenían un producto así.
 * `amountStock` y `availableStock` pueden no coincidir (5 y 10, 20 y 10): para
 * frenar un pedido se toma el mayor, y en el tope es "N o más", que no es un límite.
 */
export function nbSellableStock(catalog: Map<string, NbCatalogStock> | null, code: string): number | undefined {
  if (!catalog) return undefined;
  const entry = catalog.get(code);
  if (!entry) return 0;
  if (entry.amount == null && entry.available == null) return undefined;
  const most = Math.max(entry.amount ?? 0, entry.available ?? 0);
  return entry.limit != null && most >= entry.limit ? undefined : most;
}

/** Para cuando New Bytes rechaza por stock sin decir cuál: lo que el catálogo informa por debajo de lo pedido. */
export function nbStockRejectionMessage(
  items: { code: string; name: string; inCart: number }[],
  catalog: Map<string, NbCatalogStock> | null
): string {
  const suspects = items.flatMap((it) => {
    const entry = catalog?.get(it.code);
    const low = Math.min(entry?.amount ?? Infinity, entry?.available ?? Infinity);
    return entry && low < it.inCart ? [`${it.name}: pediste ${it.inCart}, informa ${low}`] : [];
  });
  return suspects.length > 0
    ? `New Bytes rechazó el pedido por falta de stock. No dice en qué producto; lo más probable: ${suspects.join(" · ")}. No se creó ningún pedido.`
    : "New Bytes rechazó el pedido por falta de stock en algún producto, pero no dice cuál. No se creó ningún pedido: probá bajar cantidades o sacar lo último que agregaste.";
}

/**
 * Renglones realmente cargados según `GET carrito`.
 * `null` si algún renglón no trae código y cantidad: no se puede afirmar qué quedó.
 */
export function nbLoadedLines(body: unknown): CartLine[] | null {
  const list = unwrapNbList(body);
  const lines: CartLine[] = [];
  for (const row of list) {
    const { code, qty } = nbCartRow(row);
    if (!code || qty == null) return null;
    lines.push({ code, qty });
  }
  return lines;
}

/**
 * ¿El carrito de New Bytes tiene algo que NODO no cargó? Pasa si el vaciado
 * falla: `carrito/item` suma encima de lo viejo y los precios salen mal.
 * Menos unidades de las pedidas no cuenta: eso es falta de stock.
 */
export function nbCartHasLeftovers(loaded: CartLine[] | null, items: CartLine[]): boolean {
  if (!loaded) return false;
  const asked = new Map(items.map((it) => [String(it.code), it.qty]));
  const got = new Map<string, number>();
  for (const line of loaded) got.set(line.code, (got.get(line.code) ?? 0) + line.qty);
  return [...got].some(([code, qty]) => qty > (asked.get(code) ?? 0));
}

export interface NbShortLine {
  code: string;
  name: string;
  requested: number;
  available: number;
}

/** Lo pedido que supera el stock que New Bytes deja comprar, según su catálogo. */
export function nbShortLines(
  items: { code: string; qty: number; name: string; stock?: number }[],
  requested: { code: string; qty: number; name?: string }[]
): NbShortLine[] {
  const stockByCode = new Map(items.filter((it) => it.stock != null).map((it) => [it.code, { stock: it.stock as number, name: it.name }]));
  const out: NbShortLine[] = [];
  for (const req of requested) {
    const got = stockByCode.get(req.code);
    if (got && got.stock < req.qty) out.push({ code: req.code, name: req.name || got.name, requested: req.qty, available: Math.max(0, got.stock) });
  }
  return out;
}

/** Forma de `GET carrito` sin valores: tipo, claves de arriba, cantidad de renglones y claves del primero. */
export function nbCartShape(body: unknown): string {
  const top = Array.isArray(body) ? "array" : body && typeof body === "object" ? `{${Object.keys(body).join(",")}}` : typeof body;
  const rows = unwrapNbList(body);
  const first = asRecord(rows[0]);
  return `${top}; ${rows.length} renglones${first ? `; renglón {${Object.keys(first).join(",")}}` : ""}`;
}

/**
 * Lo del carrito de New Bytes que no puso NODO: lo que no estaba en la foto, o
 * está con otra cantidad. Lo que sigue igual a la foto es un carrito anterior de NODO.
 */
export function portalOnlyLines<T extends { code: string; qty: number }>(
  portal: T[],
  snapshot: Record<string, number> | null
): T[] {
  if (!snapshot) return portal;
  return portal.filter((line) => snapshot[line.code] !== line.qty);
}

/** Una línea por código: online y esquema del mismo producto van juntos. */
export function mergeNbLines(items: NewBytesCartItems["items"]): NewBytesCartItems["items"] {
  const byCode = new Map<string, { code: string; qty: number; name?: string }>();
  for (const item of items) {
    const code = String(item.code ?? "").trim();
    const qty = Math.floor(Number(item.qty));
    if (!code || !Number.isFinite(qty) || qty <= 0) continue;
    const prev = byCode.get(code);
    if (prev) prev.qty += qty;
    else byCode.set(code, { code, qty, ...(item.name ? { name: item.name } : {}) });
  }
  return [...byCode.values()];
}

function mapAddress(raw: unknown): NbAddress | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const id = asString(rec.id) || asString(rec.addressId) || asString(rec.idDirCli);
  if (!id) return null;
  const street = asString(rec.direccion) || asString(rec.address) || asString(rec.calle) || "";
  const place = asString(rec.localidad) || asString(rec.place) || asString(rec.placeString) || "";
  const province = asString(rec.provincia) || asString(rec.province) || "";
  const postal = asString(rec.codigoPostal) || asString(rec.postalCode) || asString(rec.cp);
  const label = asString(rec.identificador) || asString(rec.label) || asString(rec.nombre) || street || `Dirección ${id}`;
  return {
    id,
    label,
    addressLine: [street, place, province, postal].filter(Boolean).join(", "),
    postalCode: postal,
    isDefault: rec.predeterminado === true || rec.default === true || rec.favorita === true,
    raw: rec,
  };
}

function publicAddress(address: NbAddress) {
  return { id: address.id, label: address.label, addressLine: address.addressLine, postalCode: address.postalCode };
}

function cartItemsFromBody(
  body: unknown,
  requested: { code: string; qty: number; name?: string }[],
  catalog: Map<string, NbCatalogStock> | null = null
): PreparedCart["items"] {
  const list = unwrapNbList(body);
  if (list.length === 0) {
    return requested.map((it) => ({
      code: it.code,
      qty: it.qty,
      name: it.name || it.code,
      price: 0,
      subtotal: 0,
      inCart: it.qty,
    }));
  }
  return list.map((row, i) => {
    const parsed = nbCartRow(row);
    const rec = parsed.rec;
    const product = asRecord(rec.product) ?? rec;
    const code = parsed.code || requested[i]?.code || "";
    // Por código, no por posición: New Bytes no devuelve los renglones en el orden en que se cargaron.
    const asked = parsed.code ? requested.find((it) => it.code === code) : requested[i];
    const inCart = parsed.qty ?? asked?.qty ?? 1;
    const stock = nbSellableStock(catalog, code);
    // Lo que se puede comprar de verdad: el carrito acepta más, pero el pedido no.
    const qty = stock != null && stock >= 0 ? Math.min(inCart, stock) : inCart;
    const name = asString(product.title) || asString(rec.title) || asString(rec.name) || asked?.name || code;
    const priceObj = asRecord(product.price) ?? asRecord(rec.price);
    const price = asNumber(priceObj?.value) ?? asNumber(rec.price) ?? 0;
    const line = qty === inCart ? asNumber(rec.subtotal) ?? price * qty : price * qty;
    const ivaPercent = asNumber(priceObj?.iva);
    const finalPrice = asNumber(priceObj?.finalPrice);
    return {
      code,
      qty,
      name,
      price,
      subtotal: line,
      ...(ivaPercent != null ? { ivaPercent } : {}),
      ...(finalPrice != null ? { finalPrice } : {}),
      ...(stock != null ? { stock: Math.max(0, stock) } : {}),
      inCart,
    };
  });
}

/**
 * Checkout de NewBytes contra la API oficial de carrito
 * (developers.nb.com.ar: POST /carrito/new → POST /carrito/item →
 * GET subtotales/availability/mediosDePago → cotizar envío → POST /carrito/process).
 *
 * No es un borrador tipo Invid: hay que elegir retiro o envío. El retiro es
 * gratis en Av. Jujuy 1039. El envío exige dirección + cotización (mediodeEnvioId).
 * payMethodId 5 (Efectivo Caja) solo vale para retiro. 11 y 15 redirigen y no se
 * cierran desde Nodo.
 */
@Injectable()
export class NewBytesOrderService {
  private readonly logger = new Logger(NewBytesOrderService.name);
  /** El catálogo pesa: varias cotizaciones seguidas de la misma cuenta lo comparten un minuto. */
  private readonly catalogCache = new Map<string, { at: number; catalog: Map<string, NbCatalogStock> }>();
  private readonly catalogLoading = new Map<string, Promise<Map<string, NbCatalogStock> | null>>();
  private readonly catalogFailedAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cartSnapshots: PortalCartSnapshotService
  ) {}

  private async login(credentials: Record<string, string>): Promise<NewBytesApiClient> {
    const creds = parseNbCredentials(credentials);
    if (!hasNbPortalLogin(creds)) {
      throw new BadGatewayException(
        "Para crear pedidos en NewBytes hace falta user y password del portal"
      );
    }
    return NewBytesApiClient.login(creds.user!, creds.password!);
  }

  async getAddresses(credentials: Record<string, string>): Promise<Omit<NbAddress, "raw">[]> {
    const api = await this.login(credentials);
    return unwrapNbList(await api.get("miCuenta/shippingAddress"))
      .map(mapAddress)
      .filter((a): a is NbAddress => a != null)
      .map(({ raw: _raw, ...rest }) => rest);
  }

  /**
   * Medios de envío que NewBytes cotiza para la dirección predeterminada. Solo
   * GETs: no vacía ni arma el carrito. Con el carrito del portal vacío puede no
   * devolver nada; ahí se avisa que cotiza al confirmar.
   */
  async shippingOptions(credentials: Record<string, string>): Promise<PortalShippingOptions> {
    const api = await this.login(credentials);
    const addresses = unwrapNbList(await api.get("miCuenta/shippingAddress"))
      .map(mapAddress)
      .filter((a): a is NbAddress => a != null);
    const address = addresses.find((a) => a.isDefault && a.postalCode) ?? addresses.find((a) => a.postalCode);
    if (!address?.postalCode) {
      return { ...atCheckout("NEW_BYTES"), note: "NewBytes cotiza el envío por dirección: cargá una dirección con código postal en tu cuenta del portal." };
    }
    let quotes: NbShippingQuote[] = [];
    try {
      const path = `carrito/calcularEnvioPara/${encodeURIComponent(address.postalCode)}/${encodeURIComponent(address.id)}`;
      quotes = parseShippingQuote(await api.get(path)).quotes;
    } catch {
      quotes = [];
    }
    if (quotes.length === 0) {
      return { ...atCheckout("NEW_BYTES"), note: `NewBytes cotiza el envío con el carrito armado (dirección ${address.label}). Elegí el medio al confirmar.` };
    }
    return {
      provider: "NEW_BYTES",
      status: "live",
      options: quotes.map((q) => ({
        id: q.id,
        label: q.label,
        amount: q.total ?? null,
        currency: q.total != null ? ("ARS" as const) : null,
        plazo: q.plazo ?? null,
        group: null,
      })),
      note: `Cotizado por NewBytes para ${address.label} (CP ${address.postalCode}). El costo puede variar según el pedido.`,
    };
  }

  async getPayments(credentials: Record<string, string>): Promise<NbPaymentOption[]> {
    const api = await this.login(credentials);
    return unwrapNbList(await api.get("carrito/mediosDePago"))
      .map(mapPaymentOption)
      .filter((p): p is NbPaymentOption => p != null);
  }

  async listDrafts(tenantId: string) {
    const rows = await this.prisma.providerOrder.findMany({
      where: { tenantId, provider: "NEW_BYTES" },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map(mapProviderDraft);
  }

  async getDraft(tenantId: string, id: string) {
    return this.prisma.providerOrder.findFirst({
      where: { id, tenantId, provider: "NEW_BYTES" },
    });
  }

  /**
   * Deja el carrito de la cuenta vacío y activo. `carrito/new` puede devolver
   * el carrito abierto con lo que ya tenía: si no se vacía, `carrito/item`
   * suma encima y el pedido sale con otras cantidades.
   */
  private async resetCart(api: NewBytesApiClient) {
    await api.patch("carrito/empty").catch((err: unknown) => {
      this.logger.warn(`PATCH carrito/empty falló: ${err instanceof Error ? err.message : String(err)}`);
    });
    try {
      await api.post("carrito/new");
    } catch (err) {
      this.logger.warn(`POST carrito/new falló, reintento: ${err instanceof Error ? err.message : String(err)}`);
      await api.patch("carrito/empty").catch(() => undefined);
      await api.post("carrito/new");
    }
  }

  /** Una sola descarga del catálogo por cuenta a la vez, compartida por todos los que lo esperan. */
  private loadCatalogStock(api: NewBytesApiClient, account: string) {
    const running = this.catalogLoading.get(account);
    if (running) return running;
    const load = (async () => {
      try {
        const catalog = nbCatalogStock(await api.get("/"));
        if (catalog) {
          this.catalogCache.set(account, { at: Date.now(), catalog });
          this.catalogFailedAt.delete(account);
        } else {
          this.catalogFailedAt.set(account, Date.now());
          this.logger.warn("New Bytes: catálogo vacío, no se puede controlar el stock");
        }
        return catalog;
      } catch (err) {
        this.catalogFailedAt.set(account, Date.now());
        this.logger.warn(`New Bytes: no se pudo leer el catálogo para controlar el stock: ${err instanceof Error ? err.message : String(err)}`);
        return null;
      } finally {
        this.catalogLoading.delete(account);
      }
    })();
    this.catalogLoading.set(account, load);
    return load;
  }

  /**
   * Stock del catálogo sin frenar el carrito: bajarlo tarda decenas de segundos.
   * Cotizando se usa el último leído y se actualiza por atrás; al confirmar se
   * pide de nuevo y se lo espera un rato.
   */
  private async readCatalogStock(api: NewBytesApiClient, account: string, fresh: boolean) {
    const hit = this.catalogCache.get(account);
    const age = hit ? Date.now() - hit.at : Infinity;
    if (!fresh && hit && age < NB_CATALOG_CACHE_MS) return hit.catalog;
    const stale = hit && age < NB_CATALOG_MAX_AGE_MS ? hit.catalog : null;
    const failedAt = this.catalogFailedAt.get(account);
    if (!fresh && failedAt != null && Date.now() - failedAt < NB_CATALOG_RETRY_MS) return stale;

    const load = this.loadCatalogStock(api, account);
    if (!fresh && stale) return stale;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const giveUp = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), fresh ? NB_CATALOG_WAIT_CONFIRM_MS : NB_CATALOG_WAIT_MS);
    });
    const loaded = await Promise.race([load, giveUp]);
    clearTimeout(timer);
    return loaded ?? stale;
  }

  private async loadCart(api: NewBytesApiClient, items: NewBytesCartItems["items"]) {
    await this.resetCart(api);
    await api.post(
      "carrito/item",
      items.map((it) => ({
        productId: Number(it.code) || it.code,
        amount: it.qty,
        type: 0,
      }))
    );
  }

  /**
   * El carrito de NewBytes es siempre exactamente el de NODO: se vacía y se
   * carga con cada línea una sola vez. Lo que el comercio haya dejado solo en
   * el portal no se mezcla ni frena el pedido.
   */
  private async prepareCart(
    credentials: Record<string, string>,
    requested: NewBytesCartItems["items"],
    tenantId?: string,
    freshStock = false
  ): Promise<PreparedCart> {
    const items = mergeNbLines(requested);
    if (items.length === 0) throw new BadRequestException("No hay productos de NewBytes en el pedido");
    const api = await this.login(credentials);

    const [catalog] = await Promise.all([
      this.readCatalogStock(api, nbAccountKey(credentials), freshStock),
      this.loadCart(api, items),
    ]);
    // Lo que cargó NODO: al volver a leer el carrito de New Bytes, eso no es "algo cargado en el portal".
    if (tenantId) await this.rememberLoaded(tenantId, items);

    let cartBody: unknown = await api.get("carrito");
    if (nbCartHasLeftovers(nbLoadedLines(cartBody), items)) {
      this.logger.warn("New Bytes: el carrito quedó con productos de antes; se vacía y se vuelve a cargar");
      await this.loadCart(api, items);
      cartBody = await api.get("carrito");
      if (nbCartHasLeftovers(nbLoadedLines(cartBody), items)) {
        throw new BadGatewayException("New Bytes no vació el carrito anterior y los precios saldrían mal. Probá de nuevo en un momento.");
      }
    }
    const [subtotalesRaw, availabilityRaw, paymentsRaw, addressesRaw] = await Promise.all([
      api.get("carrito/subtotales").catch(() => null),
      api.get("carrito/availability").catch(() => null),
      api.get("carrito/mediosDePago").catch(() => []),
      api.get("miCuenta/shippingAddress").catch(() => []),
    ]);

    const quoted = cartItemsFromBody(cartBody, items, catalog);
    return {
      api,
      loaded: nbLoadedLines(cartBody),
      cartShape: nbCartShape(cartBody),
      items: quoted,
      short: nbShortLines(quoted, items),
      catalog,
      payments: unwrapNbList(paymentsRaw).map(mapPaymentOption).filter((p): p is NbPaymentOption => p != null),
      addresses: unwrapNbList(addressesRaw).map(mapAddress).filter((a): a is NbAddress => a != null),
      subtotales: parseNbSubtotales(subtotalesRaw),
      availability: parseNbAvailability(availabilityRaw),
    };
  }

  private async quoteShipping(
    api: NewBytesApiClient,
    address: NbAddress
  ): Promise<{ quotes: NbShippingQuote[]; datosBultos?: NbDatosBultos }> {
    if (!address.postalCode) {
      throw new BadRequestException("Esa dirección no tiene código postal; NewBytes no puede cotizar el envío");
    }
    const path = `carrito/calcularEnvioPara/${encodeURIComponent(address.postalCode)}/${encodeURIComponent(address.id)}`;
    let body: unknown;
    try {
      body = await api.get(path);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new BadRequestException(`No se pudo cotizar el envío en NewBytes: ${message.slice(0, 240)}`);
    }
    const parsed = parseShippingQuote(body);
    if (parsed.quotes.length === 0) {
      throw new BadRequestException(
        `NewBytes no devolvió cotizaciones para CP ${address.postalCode}. Revisá la dirección en el portal.`
      );
    }
    return parsed;
  }

  private paymentsFor(prepared: PreparedCart, delivery: NbDeliveryMode) {
    return filterPaymentsForDelivery(prepared.payments, delivery);
  }

  private resolvePayment(payments: NbPaymentOption[], medioDePagoId: number | undefined, required: boolean) {
    if (medioDePagoId == null) {
      if (required) throw new BadRequestException("Elegí un medio de pago de NewBytes");
      return undefined;
    }
    const payment = payments.find((p) => p.value === String(medioDePagoId));
    if (!payment) {
      throw new BadRequestException(
        "Ese medio de pago no está disponible para esta entrega (Efectivo Caja es solo retiro; tarjeta y MercadoPago no se cierran desde Nodo)"
      );
    }
    return payment;
  }

  private cartBase(prepared: PreparedCart) {
    return {
      items: prepared.items,
      payments: prepared.payments,
      addresses: prepared.addresses.map(publicAddress),
      subtotales: prepared.subtotales.raw,
      availability: prepared.availability,
      stockOk: prepared.availability.ok && prepared.short.length === 0,
    };
  }

  private publicCart(prepared: PreparedCart) {
    const perc = prepared.subtotales.perceptions ?? 0;
    const perceptionLines = perc > 0.0005
      ? [{ label: prepared.subtotales.perceptionLabel, amount: perc }]
      : [];
    const subtotal = prepared.subtotales.subtotalUsd ?? prepared.items.reduce((sum, it) => sum + it.subtotal, 0);
    const iva = prepared.subtotales.iva ?? 0;
    const reported = prepared.subtotales.totalUsd;
    // New Bytes suma también lo que no puede vender: se descuenta para que el
    // total sea el de lo que entra en el pedido.
    const missing = prepared.items.filter((it) => it.inCart > it.qty);
    if (missing.length > 0) {
      const net = prepared.items.reduce((sum, it) => sum + it.subtotal, 0);
      const removedNet = missing.reduce((sum, it) => sum + it.price * (it.inCart - it.qty), 0);
      const removedFinal = missing.reduce((sum, it) => sum + (it.finalPrice ?? it.price * (1 + (it.ivaPercent ?? 0) / 100)) * (it.inCart - it.qty), 0);
      const ratio = subtotal > 0 ? Math.max(0, subtotal - removedNet) / subtotal : 0;
      const keptPerc = perc * ratio;
      return {
        ...this.cartBase(prepared),
        subtotal: net,
        iva: iva * ratio,
        perceptions: keptPerc,
        perceptionLines: perceptionLines.map((l) => ({ ...l, amount: keptPerc })),
        total: Math.max(0, Math.round(((reported ?? subtotal + iva + perc) - removedFinal - (perc - keptPerc)) * 100) / 100),
      };
    }
    const computed = Math.round((subtotal + iva + perc) * 100) / 100;
    return {
      ...this.cartBase(prepared),
      subtotal,
      iva,
      perceptions: perc,
      perceptionLines,
      total: Math.max(reported ?? 0, computed),
    };
  }

  private async rememberLoaded(tenantId: string, items: NewBytesCartItems["items"]) {
    try {
      const previous = await this.cartSnapshots.load(tenantId, "NEW_BYTES").catch(() => null);
      await this.cartSnapshots.save(tenantId, "NEW_BYTES", mergeNbSnapshot(previous, cartSnapshotOf(items)));
    } catch (err) {
      this.logger.warn(`No se pudo guardar la foto del carrito de NewBytes: ${String(err)}`);
    }
  }

  /**
   * Lo que la cuenta tiene cargado en el carrito de NewBytes, sin tocarlo.
   * Hay que leerlo antes de cotizar: cotizar vacía el carrito y lo arma con NODO.
   * Lo que quedó igual a como lo cargó NODO la última vez no se devuelve: es un
   * carrito anterior de NODO, no algo que el comercio puso en el portal.
   */
  readPortalCart(credentials: Record<string, string>, tenantId?: string) {
    return withPortalCartLock(nbAccountKey(credentials), () => this.readPortalCartUnlocked(credentials, tenantId));
  }

  private async readPortalCartUnlocked(credentials: Record<string, string>, tenantId?: string) {
    const api = await this.login(credentials);
    const body = await api.get("carrito").catch(() => null);
    const snapshot = tenantId ? await this.cartSnapshots.load(tenantId, "NEW_BYTES").catch(() => null) : null;
    return {
      items: portalOnlyLines(
        mergeNbLines(
          // Lo que hay cargado tal cual, sin recortar al stock: es lo que el comercio dejó en el portal.
          cartItemsFromBody(body, [])
            .filter((line) => line.code)
            .map((line) => ({ code: line.code, qty: line.inCart, name: line.name }))
        ),
        snapshot
      ),
    };
  }

  /** Arma el carrito en NewBytes (POST /carrito/new + items) y devuelve subtotales reales. */
  syncCart(credentials: Record<string, string>, input: NewBytesCartItems, reconcileFor?: PortalReconcileFor) {
    return withPortalCartLock(nbAccountKey(credentials), () => this.syncCartUnlocked(credentials, input, reconcileFor));
  }

  private async syncCartUnlocked(credentials: Record<string, string>, input: NewBytesCartItems, reconcileFor?: PortalReconcileFor) {
    const prepared = await this.prepareCart(credentials, input.items, reconcileFor?.tenantId);
    return {
      ...this.publicCart(prepared),
      pickup: NB_PICKUP_BRANCH,
      note: "Carrito armado en NewBytes. Falta elegir retiro o envío, medio de pago, y confirmar.",
    };
  }

  /** Cotiza envío sobre el carrito ya unificado: GET /carrito/calcularEnvioPara/{cp}/{idDirCli}. */
  quoteShippingForAddress(
    credentials: Record<string, string>,
    input: NewBytesCartItems & { addressId: string },
    reconcileFor?: PortalReconcileFor
  ) {
    return withPortalCartLock(nbAccountKey(credentials), () =>
      this.quoteShippingForAddressUnlocked(credentials, input, reconcileFor)
    );
  }

  private async quoteShippingForAddressUnlocked(
    credentials: Record<string, string>,
    input: NewBytesCartItems & { addressId: string },
    reconcileFor?: PortalReconcileFor
  ) {
    const prepared = await this.prepareCart(credentials, input.items, reconcileFor?.tenantId);
    const address = prepared.addresses.find((a) => a.id === input.addressId);
    if (!address) throw new BadRequestException("Esa dirección no está en tu cuenta de NewBytes");
    const [quoted, feeBody] = await Promise.all([
      this.quoteShipping(prepared.api, address),
      // Lo que New Bytes sumaría si el envío va como dropshipping (se muestra al tildar «Drop»).
      prepared.api.get("carrito/dropshippingFee").catch(() => null),
    ]);
    return {
      address: publicAddress(address),
      quotes: quoted.quotes,
      datosBultos: quoted.datosBultos ?? null,
      dropshippingFee: parseNbDropshippingFee(feeBody),
    };
  }

  preview(credentials: Record<string, string>, input: NewBytesDraftInput, reconcileFor?: PortalReconcileFor) {
    return withPortalCartLock(nbAccountKey(credentials), () => this.previewUnlocked(credentials, input, reconcileFor));
  }

  private async previewUnlocked(credentials: Record<string, string>, input: NewBytesDraftInput, reconcileFor?: PortalReconcileFor) {
    if (input.delivery !== "pickup" && input.delivery !== "shipping") {
      throw new BadRequestException("Elegí retiro en sucursal o envío a domicilio");
    }
    const prepared = await this.prepareCart(credentials, input.items, reconcileFor?.tenantId);
    const payments = this.paymentsFor(prepared, input.delivery);
    const payment = this.resolvePayment(payments, input.medioDePagoId, false);

    let address: NbAddress | undefined;
    let quotes: NbShippingQuote[] = [];
    let datosBultos: NbDatosBultos | undefined;
    let selectedQuote: NbShippingQuote | undefined;

    if (input.delivery === "shipping") {
      if (input.dropShipping && !input.addressId) {
        throw new BadRequestException("El dropshipping de NewBytes solo aplica a envíos, con una dirección");
      }
      if (input.addressId) {
        address = prepared.addresses.find((a) => a.id === input.addressId);
        if (!address) throw new BadRequestException("Esa dirección no está en tu cuenta de NewBytes");
        const quoted = await this.quoteShipping(prepared.api, address);
        quotes = quoted.quotes;
        datosBultos = quoted.datosBultos;
        if (input.medioDeEnvioId != null) {
          selectedQuote = quotes.find((q) => q.id === String(input.medioDeEnvioId));
          if (!selectedQuote) {
            throw new BadRequestException("Ese medio de envío no está en la cotización de NewBytes");
          }
        }
      }
    }

    // Con dropshipping New Bytes suma un renglón de servicio al confirmar: se muestra antes.
    const dropshippingFee =
      input.delivery === "shipping" && input.dropShipping
        ? parseNbDropshippingFee(await prepared.api.get("carrito/dropshippingFee").catch(() => null))
        : null;

    return {
      ...this.publicCart(prepared),
      payments,
      dropshippingFee,
      delivery: input.delivery,
      pickup: input.delivery === "pickup" ? NB_PICKUP_BRANCH : null,
      address: address ? publicAddress(address) : null,
      quotes,
      selectedQuote: selectedQuote ?? null,
      datosBultos: datosBultos ?? null,
      shippingTotal: selectedQuote?.total ?? null,
      paymentOption: payment?.value,
      paymentLabel: payment?.label,
      dropShipping: input.delivery === "shipping" && Boolean(input.dropShipping),
      note:
        input.delivery === "pickup"
          ? "Retiro en Av. Jujuy 1039, CABA (gratis). Al confirmar, NewBytes registra la orden en tu cuenta."
          : address
            ? "Envío cotizado por NewBytes. Al confirmar se manda POST /carrito/process con mediodeEnvioId e idDirCli."
            : "Elegí una dirección de tu cuenta NewBytes para cotizar el envío.",
    };
  }

  async submitDraft(author: OrderAuthor, credentials: Record<string, string>, input: NewBytesDraftInput) {
    if (input.background) {
      const pending = await this.prisma.providerOrder.create({
        data: {
          ...orderOwner(author),
          provider: "NEW_BYTES",
          status: "PENDING",
          paymentOption: String(input.medioDePagoId ?? ""),
          deliveryOption: input.delivery,
          notes: input.notes,
          items: input.items,
          addressSnapshot: input.addressId ? { id: input.addressId } : { delivery: input.delivery },
        },
      });
      setImmediate(() => {
        this.fulfillDraft(author, credentials, input, pending.id).catch(async (err) => {
          const message = err instanceof Error ? err.message : String(err);
          this.logger.error(`NewBytes draft background ${pending.id}: ${message}`);
          await this.prisma.providerOrder.update({
            where: { id: pending.id },
            data: { status: "FAILED", errorMessage: message.slice(0, 500) },
          }).catch((updateErr: unknown) => this.logger.error(String(updateErr)));
        });
      });
      return {
        id: pending.id,
        status: "PENDING" as const,
        orderNumber: null,
        webOrderNumber: null,
        paymentLabel: null,
        deliveryLabel: null,
        items: input.items,
        total: null,
        message: "El pedido se está creando en NewBytes. Podés seguir usando Nodo; el resultado aparece en el historial.",
      };
    }
    return this.fulfillDraft(author, credentials, input);
  }

  /** Envía a NewBytes un pedido que estaba esperando la aprobación del dueño del comercio. */
  approveDraft(author: OrderAuthor, credentials: Record<string, string>, input: NewBytesDraftInput, orderId: string) {
    return this.fulfillDraft(author, credentials, input, orderId);
  }

  /**
   * De vaciar el carrito a `carrito/process`, nadie más toca la cuenta: si una
   * cotización vaciaba el carrito en el medio, New Bytes respondía "El carrito
   * está vacío", y dos cargas a la vez sumaban cantidades ("poco stock").
   */
  private fulfillDraft(
    author: OrderAuthor,
    credentials: Record<string, string>,
    input: NewBytesDraftInput,
    existingId?: string
  ) {
    return withPortalCartLock(nbAccountKey(credentials), () =>
      this.fulfillDraftUnlocked(author, credentials, input, existingId)
    );
  }

  private async fulfillDraftUnlocked(
    author: OrderAuthor,
    credentials: Record<string, string>,
    input: NewBytesDraftInput,
    existingId?: string
  ) {
    if (input.delivery !== "pickup" && input.delivery !== "shipping") {
      throw new BadRequestException("Elegí retiro en sucursal o envío a domicilio");
    }
    if (input.medioDePagoId == null) {
      throw new BadRequestException("Elegí un medio de pago de NewBytes");
    }
    if (input.delivery === "shipping") {
      if (!input.addressId) throw new BadRequestException("Elegí una dirección de envío de tu cuenta NewBytes");
      if (input.medioDeEnvioId == null) throw new BadRequestException("Elegí un medio de envío de la cotización");
    } else if (input.dropShipping) {
      throw new BadRequestException("El dropshipping de NewBytes solo aplica cuando hay envío, no en retiro");
    }

    const prepared = await this.prepareCart(credentials, input.items, author.tenantId, true);
    if (prepared.short.length > 0) {
      const detail = prepared.short
        .map((s) => `${s.name}: pediste ${s.requested}, New Bytes tiene ${s.available}`)
        .join(" · ");
      throw new BadRequestException(`No se envió el pedido: New Bytes no tiene stock para todo. ${detail}. Bajá la cantidad y volvé a confirmar.`);
    }
    // Si New Bytes no aceptó algo, no sale un pedido distinto del carrito.
    if (prepared.loaded) assertPortalCartMatches("New Bytes", mergeNbLines(input.items), prepared.loaded);
    else this.logger.warn(`New Bytes: no se pudo leer el carrito para verificarlo antes de confirmar (${prepared.cartShape})`);
    const payments = this.paymentsFor(prepared, input.delivery);
    const payment = this.resolvePayment(payments, input.medioDePagoId, true);

    let address: NbAddress | undefined;
    let quotes: NbShippingQuote[] = [];
    let datosBultos: NbDatosBultos | undefined;
    let selectedQuote: NbShippingQuote | undefined;

    if (input.delivery === "shipping") {
      address = prepared.addresses.find((a) => a.id === input.addressId);
      if (!address) throw new BadRequestException("Esa dirección no está en tu cuenta de NewBytes");
      const quoted = await this.quoteShipping(prepared.api, address);
      quotes = quoted.quotes;
      datosBultos = quoted.datosBultos;
      selectedQuote = quotes.find((q) => q.id === String(input.medioDeEnvioId));
      if (!selectedQuote) {
        throw new BadRequestException("Ese medio de envío no está en la cotización de NewBytes");
      }
    }

    const processBody = buildNbProcessBody({
      delivery: input.delivery,
      medioDePagoId: input.medioDePagoId,
      notes: input.notes,
      postalCode: address?.postalCode,
      medioDeEnvioId: input.medioDeEnvioId,
      addressId: address?.id,
      datosBultos,
      dropShipping: input.delivery === "shipping" && input.dropShipping,
      dropShippingClientName: input.dropShippingClientName,
      dropShippingClientEmail: input.dropShippingClientEmail,
    });

    const deliveryLabel =
      input.delivery === "pickup"
        ? `${NB_PICKUP_BRANCH.label} — ${NB_PICKUP_BRANCH.addressLine}`
        : selectedQuote
          ? `${selectedQuote.label}${selectedQuote.plazo ? ` (${selectedQuote.plazo})` : ""}`
          : "Envío";

    let processResult: { orderId?: string; branch?: string; raw: unknown } = { raw: null };
    try {
      let body: unknown;
      try {
        body = await prepared.api.post("carrito/process", processBody);
      } catch (err) {
        // Si el carrito quedó vacío (lo vació otra sesión del portal), se vuelve a cargar una vez.
        if (!(err instanceof BadRequestException) || !/carrito est[aá] vac[ií]o/i.test(err.message)) throw err;
        this.logger.warn("New Bytes: el carrito estaba vacío al procesar; se vuelve a cargar y se reintenta");
        const again = await this.prepareCart(credentials, input.items, author.tenantId);
        if (again.loaded) assertPortalCartMatches("New Bytes", mergeNbLines(input.items), again.loaded);
        if (address) await this.quoteShipping(again.api, address);
        body = await again.api.post("carrito/process", processBody);
      }
      processResult = extractProcessResult(body);
    } catch (err) {
      let message = err instanceof Error ? err.message : String(err);
      if (/suficiente stock/i.test(message)) {
        const lines = prepared.items.map((it) => ({ code: it.code, inCart: it.inCart, ...prepared.catalog?.get(it.code) }));
        this.logger.warn(`New Bytes rechazó por stock con el control pasado: ${JSON.stringify(lines)}`);
        message = nbStockRejectionMessage(prepared.items, prepared.catalog);
      }
      const failed = {
        status: "FAILED",
        invidOrderNumber: null as string | null,
        invidWebOrderNumber: null as string | null,
        paymentOption: String(input.medioDePagoId),
        paymentLabel: payment?.label,
        deliveryOption: input.delivery === "pickup" ? "pickup" : String(input.medioDeEnvioId ?? ""),
        deliveryLabel,
        notes: input.notes,
        total: prepared.subtotales.totalUsd ?? prepared.subtotales.subtotalUsd,
        errorMessage: message.slice(0, 500),
        items: prepared.items,
        addressSnapshot: snapshotJson({
          ...(input.delivery === "pickup"
            ? { pickup: true, ...NB_PICKUP_BRANCH }
            : address
              ? { id: address.id, ...address.raw, quote: selectedQuote ?? null, datosBultos: datosBultos ?? null }
              : { shipping: true }),
          vat: prepared.subtotales.iva,
          perceptions: prepared.subtotales.perceptions,
          perceptionLabel: prepared.subtotales.perceptionLabel || null,
          exchangeRate: prepared.subtotales.exchangeRate ?? null,
          totalArs: prepared.subtotales.totalArs ?? null,
          subtotal: prepared.subtotales.subtotalUsd,
          total: prepared.subtotales.totalUsd ?? prepared.subtotales.subtotalUsd,
        }),
      };
      const record = existingId
        ? await this.prisma.providerOrder.update({ where: { id: existingId }, data: failed })
        : await this.prisma.providerOrder.create({
            data: { ...orderOwner(author), provider: "NEW_BYTES", ...failed },
          });
      throw new BadGatewayException(record.errorMessage || "No se pudo crear el pedido en NewBytes");
    }

    // La foto queda con lo pedido: si New Bytes deja esas líneas en el carrito,
    // la próxima vez no aparecen como "cargadas en el portal".
    const created = Boolean(processResult.orderId || processResult.branch);
    const saved = {
      status: created ? "CREATED" : "FAILED",
      invidOrderNumber: processResult.orderId ?? null,
      invidWebOrderNumber:
        processResult.branch && processResult.orderId
          ? `${processResult.branch}-${processResult.orderId}`
          : processResult.branch ?? null,
      paymentOption: String(input.medioDePagoId),
      paymentLabel: payment?.label,
      deliveryOption: input.delivery === "pickup" ? "pickup" : String(input.medioDeEnvioId ?? ""),
      deliveryLabel,
      notes: input.notes,
      subtotal: prepared.subtotales.subtotalUsd,
      impuestos: prepared.subtotales.iva,
      percepciones: prepared.subtotales.perceptions,
      total: prepared.subtotales.totalUsd ?? prepared.subtotales.subtotalUsd,
      errorMessage: created ? null : "NewBytes no devolvió número de pedido",
      items: prepared.items,
      addressSnapshot: snapshotJson({
        ...(input.delivery === "pickup"
          ? { pickup: true, ...NB_PICKUP_BRANCH }
          : address
            ? {
                id: address.id,
                ...address.raw,
                quote: selectedQuote ?? null,
                datosBultos: datosBultos ?? null,
                dropShipping: input.dropShipping ?? false,
              }
            : { shipping: true }),
        vat: prepared.subtotales.iva,
        perceptions: prepared.subtotales.perceptions,
        perceptionLabel: prepared.subtotales.perceptionLabel || null,
        exchangeRate: prepared.subtotales.exchangeRate ?? null,
        totalArs: prepared.subtotales.totalArs ?? null,
        subtotal: prepared.subtotales.subtotalUsd,
        total: prepared.subtotales.totalUsd ?? prepared.subtotales.subtotalUsd,
      }),
    };
    const record = existingId
      ? await this.prisma.providerOrder.update({ where: { id: existingId }, data: saved })
      : await this.prisma.providerOrder.create({
          data: { ...orderOwner(author), provider: "NEW_BYTES", ...saved },
        });

    if (!created) {
      throw new BadGatewayException(record.errorMessage || "No se pudo crear el pedido en NewBytes");
    }

    return {
      id: record.id,
      status: record.status,
      orderNumber: record.invidOrderNumber,
      webOrderNumber: record.invidWebOrderNumber,
      paymentLabel: record.paymentLabel,
      deliveryLabel: record.deliveryLabel,
      items: prepared.items,
      total: record.total,
      message:
        input.delivery === "pickup"
          ? "Pedido creado en NewBytes como retiro en sucursal (Av. Jujuy 1039, CABA). Queda en tu cuenta."
          : input.dropShipping
            ? "Pedido creado en NewBytes con envío dropshipping (marca blanca). Queda en Mis órdenes de compra."
            : "Pedido creado en NewBytes con envío. Queda en Mis órdenes de compra.",
    };
  }
}
