"use client";

import {
  ProductDTO,
  productDisplayBrand,
  productDisplayCategory,
} from "@/lib/api";
import { Check, DollarSign, GitCompare, ImageOff, MapPin, Package, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { proxyImg, formatARS, formatUSD, hasOwnPrice } from "@/lib/format";
import { usePrefs } from "@/lib/prefs";
import { linePricing, formatAlicuota } from "@/lib/tax";
import { useProviderDisplay } from "@/lib/providerDisplay";
import { purchaseLinePricing, type PriceMode } from "@/lib/purchase-price";
import { usePurchasePolicy } from "@/lib/purchase";
import { applyPaymentOption, pricedPaymentOptions } from "@/lib/payment-options";
import { displayAmountFromPricing, displayTaxBadge, displayTaxTitle } from "@/lib/display-price";
import { useSalePresentation } from "@/lib/sale-price";
import { formatMargin, signedMargin } from "@/lib/sale-margins";
import { useIibbRatesEpoch } from "@/lib/iibb-rates";
import { useProductShipping, type ProductShipping } from "@/lib/product-shipping";
import { SHIPPING_DISCLAIMER, freeShippingLabel } from "@/lib/shipping";
import {
  entryKey,
  loadCompareEntries,
  newProviderEntry,
  saveCompareEntries,
} from "@/lib/compare-store";
import AddToCartButton from "./AddToCartButton";
import AddToQuoteButton from "./quotes/AddToQuoteButton";
import { useQuotes } from "@/lib/quotes";
import SalePricePanel from "./SalePricePanel";
import { OwnStorePriceHint } from "./OwnStoreCompare";
import ProductSyncedAt from "./ProductSyncedAt";
import { ListOverdueHint } from "@/components/list-import/ListFreshnessHints";
import ArsPriceHint from "./ArsPriceHint";
import LastPurchaseHint from "./orders/LastPurchaseHint";

import { productCategoryView, useCatalogTree } from "@/lib/catalog-tree";
import { isStorefrontProvider, providerLabel } from "@/components/ProviderBadge";
/**
 * Tarjeta de producto.
 *
 * Dos reglas que la ordenan:
 *
 * 1. Una sola moneda, la que el comercio eligió. Nada se muestra en la otra:
 *    ni el importe secundario ni la base sin impuestos.
 *
 * 2. Lo que el producto no tiene no reserva un hueco vacío: el renglón
 *    desaparece. Precio, impuestos y código bajan de línea en vez de
 *    recortarse.
 *
 * Solo se muestra lo que el producto tiene: no hay etiquetas para decir que
 * algo no está.
 */

function ProviderPill({ provider }: { provider: string }) {
  const display = useProviderDisplay();
  const logoUrl = display.logoUrl(provider);
  const customColor = display.textColor(provider);
  const name = providerLabel(provider);
  const initials = name.slice(0, 2).toUpperCase();
  const local = isStorefrontProvider(provider);

  return (
    <span
      className="pc__prov"
      style={customColor ? ({ ["--pv"]: customColor } as React.CSSProperties) : undefined}
      title={local ? `${name} · local que vende en NODO` : name}
    >
      <span>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" />
        ) : (
          initials
        )}
      </span>
      {name}
      {local && (
        <span className="flex-shrink-0 rounded border border-emerald-300 bg-emerald-50 px-1 text-[9px] font-semibold uppercase leading-[14px] tracking-wide text-emerald-700">
          Local
        </span>
      )}
    </span>
  );
}

/**
 * El renglón del envío estimado. Con el filtro "Incluir envío" apagado es solo
 * referencia; prendido, el precio de arriba ya lo suma y el renglón lo aclara.
 */
function shippingLine(
  shipping: ProductShipping,
  included: boolean,
  money: (usd: number) => string
): { text: string; title: string } {
  const { estimate, basis } = shipping;
  if (shipping.free && shipping.freeShipping) {
    return {
      text: `Envío gratis (pedido desde ${freeShippingLabel(shipping.freeShipping)})`,
      title: `Tu pedido a este distribuidor llega al envío gratis que cargaste (total con IVA). ${SHIPPING_DISCLAIMER}`,
    };
  }
  const freeHint = shipping.freeShipping ? ` · gratis desde ${freeShippingLabel(shipping.freeShipping)}` : "";
  const origin =
    estimate.source === "history" && estimate.orders
      ? `Forma habitual: ${estimate.label}, en ${estimate.orders} de tus últimos ${estimate.ofOrders} pedidos.`
      : `Forma de envío: ${estimate.label}, con el valor que cargaste.`;
  const title = `${origin} ${SHIPPING_DISCLAIMER}`;
  if (basis === "in_cart") return { text: `Envío ${estimate.label}: ya cuenta en el carrito${freeHint}`, title };
  const amount =
    basis === "order" ? `${money(shipping.costUsd)} por pedido` : `${money(shipping.perUnitUsd)}/u`;
  return { text: `${included ? "Incluye envío" : "Envío"} aprox. ${amount} · ${estimate.label}${freeHint}`, title };
}

export default function ProductCard({
  product,
  priceMode = "list",
  layout = "card",
  includeShipping = false,
}: {
  product: ProductDTO;
  priceMode?: PriceMode;
  /** `row`: misma información que la tarjeta, en una fila compacta. */
  layout?: "card" | "row";
  /** Sumar el envío estimado al precio. Si no, el envío se muestra como referencia. */
  includeShipping?: boolean;
}) {
  const [imgErr, setImgErr] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);
  const [compareFlash, setCompareFlash] = useState(false);
  const { currency, withIva, withIibb, convert } = usePrefs();
  useIibbRatesEpoch();
  const policy = usePurchasePolicy(product.provider);
  const href = `/product/${encodeURIComponent(product.provider)}/${encodeURIComponent(product.externalId)}`;

  const brand = productDisplayBrand(product);
  // Comercio: categoría del árbol de NODO. Distribuidor o marca: la del distribuidor.
  const catalogTree = useCatalogTree();
  const categoryView = productCategoryView(product, catalogTree);
  const category = categoryView?.label ?? productDisplayCategory(product);
  const categoryValue = categoryView?.value ?? category;

  // Modo vendedor: el vendedor ve solo la venta; quien ve costos, la venta al lado.
  const present = useSalePresentation(product);
  const sellerView = present.mode === "sale";
  // Armando un presupuesto (quien compra): cada tarjeta dice a cuál va.
  const quoteBuilding = Boolean(useQuotes().active);
  const saleUsd = present.mode === "sale" || present.mode === "cost+sale" ? present.saleUsd : null;

  const priced = sellerView ? saleUsd != null && saleUsd > 0 : hasOwnPrice(product);
  const pricing = purchaseLinePricing(product, policy, priceMode);
  const includeIibb = withIibb && pricing.mode !== "offline";
  const shown = displayAmountFromPricing(pricing, {
    withIva,
    withIibb: includeIibb,
    provider: product.provider,
  });
  const shipping = useProductShipping(product);
  const shippingIncluded = includeShipping && shipping != null && shipping.perUnitUsd > 0;
  const displayUsd = shown.displayUsd + (shippingIncluded ? shipping.perUnitUsd : 0);
  const listed = linePricing(product);
  const showingOffline = pricing.adjusted && pricing.mode === "offline";
  const showingScheme = pricing.adjusted && pricing.mode === "scheme";

  /** Todo importe de la tarjeta pasa por acá: una sola moneda, la elegida. */
  // En pesos, un precio que el proveedor dio en pesos se ve exacto (su cotización, no la de hoy).
  const money = (usd: number) =>
    currency === "USD"
      ? formatUSD(usd)
      : formatARS(product.sourceCurrency === "ARS" && product.fxRate ? usd * product.fxRate : convert(usd).amount);

  /** Lo que se cotiza al cliente: la venta para el vendedor, el costo para quien compra. */
  const shownUsd = sellerView ? saleUsd ?? 0 : displayUsd;
  const primary = money(shownUsd);
  // Envío, esquema y formas de pago son condiciones de compra al distribuidor: el vendedor no las ve.
  const ship = shipping && !sellerView ? shippingLine(shipping, shippingIncluded, money) : null;

  const canScheme = Boolean(policy?.acceptsScheme && policy.schemeIvaAdjustment);
  const schemeHint =
    !sellerView && priced && priceMode === "list" && canScheme
      ? (() => {
          const sp = purchaseLinePricing(product, policy, "scheme");
          const sd = displayAmountFromPricing(sp, {
            withIva,
            withIibb: withIibb && sp.mode !== "offline",
            provider: product.provider,
          });
          const disc =
            policy.schemeDiscountPercent != null && policy.schemeDiscountPercent > 0
              ? ` (−${policy.schemeDiscountPercent}%)`
              : "";
          return `Esquema ${money(sd.displayUsd)}${disc}`;
        })()
      : null;

  /**
   * Precios por forma de pago. No tachan el precio de arriba: son otra opción
   * de compra, no un reemplazo. Un recargo sube y un descuento baja.
   */
  const payPrices = !priced || sellerView ? [] : pricedPaymentOptions(policy?.paymentOptions).map((o) => ({
    id: o.id,
    label: o.label,
    kind: o.kind,
    text: `${o.label} ${money(applyPaymentOption(displayUsd, o))} (${o.kind === "SURCHARGE" ? "+" : "−"}${o.percent}%)`,
  }));

  const schemeDiscount =
    showingScheme && policy?.schemeDiscountPercent != null && policy.schemeDiscountPercent > 0
      ? `Descuento esquema ${policy.schemeDiscountPercent}%`
      : null;

  const hasDrop = product.priceDropPercent != null && product.priceDropPercent > 0;
  const dropLabel = hasDrop
    ? `−${product.priceDropPercent! % 1 === 0 ? product.priceDropPercent : product.priceDropPercent!.toFixed(1)}%`
    : null;
  const prevRaw = product.previousFinalPrice ?? product.previousPrice;
  const prevFormatted = hasDrop && prevRaw != null && !sellerView ? money(Number(prevRaw) || 0) : null;

  const taxOpts = { withIva, withIibb: includeIibb, provider: product.provider };
  const taxTitle = displayTaxTitle(taxOpts);

  /* El desglose: de dónde sale el número grande, en la misma moneda.
     Base e impuestos van en renglones distintos para que no se salgan
     de la tarjeta ni se coman entre sí. */
  const breakdownBase = `Base ${money(listed.net)}`;
  const breakdownTax = (() => {
    const parts = [
      withIva ? displayTaxBadge(product, { ...taxOpts, withIibb: false }) : "sin imp.",
    ];
    if (shown.iibbIncluded) {
      parts.push(
        `IIBB${shown.estimatedIibb ? " est." : ""}${
          shown.iibbPercent != null ? ` ${formatAlicuota(shown.iibbPercent)}` : ""
        }`,
      );
    }
    return parts.join(" · ");
  })();

  const stock = product.stock;
  const stockChip =
    stock != null && stock > 0
      ? { text: `${stock} u.`, tone: "yes" as const }
      : stock != null && stock <= 0
        ? { text: "Sin stock", tone: "none" as const }
        : product.stockStatus
          ? { text: product.stockStatus, tone: "none" as const }
          : null;

  const partNumber = product.partNumber?.trim() || "";
  const externalId = product.externalId?.trim() || "";
  const codeLabel =
    partNumber && externalId && partNumber !== externalId
      ? `${partNumber} · #${externalId}`
      : externalId
        ? `#${externalId}`
        : partNumber || "—";

  function addToCompare(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const entry = newProviderEntry(product, priceMode);
    const current = loadCompareEntries();
    const key = entryKey(entry);
    if (current.some((c) => entryKey(c) === key)) {
      setCompareFlash(true);
      setTimeout(() => setCompareFlash(false), 700);
      return;
    }
    saveCompareEntries([...current, entry]);
    setCompareFlash(true);
    setTimeout(() => setCompareFlash(false), 700);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("nodo-compare-updated"));
    }
  }

  const shot = (
    <Link href={href} className="pc__shot">
      {product.imageUrl && !imgErr ? (
        <Image
          src={proxyImg(product.imageUrl)}
          alt={product.name}
          fill
          className="object-contain p-2 sm:p-3"
          sizes={layout === "row" ? "128px" : "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"}
          unoptimized
          onError={() => setImgErr(true)}
        />
      ) : (
        <span className="pc__noimg">
          {imgErr ? <ImageOff className="w-8 h-8" /> : <Package className="w-8 h-8" />}
          Sin imagen
        </span>
      )}

      {layout === "card" && <ProviderPill provider={product.provider} />}

      {dropLabel && <span className="pc__drop pc-mono">{dropLabel}</span>}

      {product.locationAir && (
        <span className="pc__loc pc-mono">
          <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
          {product.locationAir}
        </span>
      )}

      {product.imageAiSelected && product.imageUrl && !imgErr && (
        <span
          className="pc__ai pc-mono"
          title="Imagen elegida automáticamente, puede no corresponder"
        >
          <Sparkles className="w-2.5 h-2.5" />
          IA
        </span>
      )}
    </Link>
  );

  // Lista y grilla usan la misma línea: base e impuestos, o "Precio de venta" para el vendedor.
  const baseLine = (
    <p className="pc__base pc-mono" title={priced && !sellerView ? taxTitle : undefined}>
      {sellerView ? (
        <>
          <span className="pc__sale-label">Precio de venta</span>
          <span>{priced ? (withIva ? "Con IVA" : "Sin IVA") : "Sin precio de venta todavía"}</span>
        </>
      ) : priced ? (
        <>
          <span>{breakdownBase}</span>
          <span>{breakdownTax}</span>
        </>
      ) : (
        <span>Precio y stock al cargar la cuenta</span>
      )}
    </p>
  );

  const details = (
    <>
      {layout === "row" && <ProviderPill provider={product.provider} />}

      <Link href={href} className="pc__name">
        {product.name}
      </Link>

      <p className="pc__meta">
        {brand && (
          <Link
            href={`/search?marca=${encodeURIComponent(brand)}`}
            onClick={(e) => e.stopPropagation()}
          >
            {brand}
          </Link>
        )}
        {brand && category ? " · " : ""}
        {category && (
          <Link
            href={`/search?categoria=${encodeURIComponent(categoryValue ?? "")}`}
            onClick={(e) => e.stopPropagation()}
          >
            {category}
          </Link>
        )}
      </p>

      {baseLine}

      <p
        className={`pc__aside pc-mono${
          (pricing.missingIva && (showingOffline || showingScheme)) ||
          schemeHint ||
          schemeDiscount
            ? ""
            : " pc--vacant"
        }`}
      >
        {pricing.missingIva && (showingOffline || showingScheme) ? (
          <span className="is-warn">Sin alícuota de IVA</span>
        ) : schemeHint ? (
          <span className="is-alt">{schemeHint}</span>
        ) : schemeDiscount ? (
          <span className="is-alt">{schemeDiscount}</span>
        ) : null}
      </p>

      <p
        className={`pc__pay pc-mono${payPrices.length ? "" : " pc--vacant"}`}
        title={payPrices.map((p) => p.text).join(" · ")}
      >
        {payPrices.map((p) => (
          <span key={p.id} className={p.kind === "SURCHARGE" ? "is-up" : "is-down"}>
            {p.text}
          </span>
        ))}
      </p>

      <p className={`pc__ship pc-mono${ship ? "" : " pc--vacant"}`} title={ship?.title}>
        {ship && <span className={shippingIncluded ? "is-in" : undefined}>{ship.text}</span>}
      </p>

      <div className={`pc__flags${stockChip || showingOffline || showingScheme ? "" : " pc--vacant"}`}>
        {stockChip && (
          <span className={`pc__flag pc__flag--${stockChip.tone}`}>
            {stockChip.tone === "yes" && <Check className="w-2.5 h-2.5" strokeWidth={2.4} />}
            {stockChip.text}
          </span>
        )}
        {showingOffline && <span className="pc__flag pc__flag--on">Offline</span>}
        {showingScheme && <span className="pc__flag pc__flag--alt">Esquema</span>}
      </div>

      <div className="pc__sync pc-mono">
        <ProductSyncedAt syncedAt={product.syncedAt} className="pc__sync-line" compact />
        <ListOverdueHint provider={product.provider} className="pc__sync-warn" />
        <ArsPriceHint product={product} className="pc__sync-warn" />
        <LastPurchaseHint product={product} className="pc__bought" />
      </div>
    </>
  );

  const priceBlock = (
    <p className="pc__price">
      {priced ? (
        <>
          <span className="pc__amount pc-mono">{primary}</span>
          {present.mode === "cost+sale" && (
            <span
              className="pc__sale pc-mono"
              title={present.marginPercent != null ? `Precio de venta con tu margen de ${formatMargin(present.marginPercent)}` : "Precio de venta"}
            >
              Venta {money(present.saleUsd)}
              {present.marginPercent != null && <em>{signedMargin(present.marginPercent)}</em>}
            </span>
          )}
          {prevFormatted ? (
            <span className="pc__prev pc-mono" title="Precio de la sincronización anterior">
              antes <s>{prevFormatted}</s>
            </span>
          ) : null}
        </>
      ) : (
        <span className="pc__amount">{sellerView ? "Sin precio de venta" : "Sin precio"}</span>
      )}
    </p>
  );

  const webHint = <OwnStorePriceHint productName={product.name} costUsd={priced ? shownUsd : null} sale={sellerView} />;

  const actions = (
    <div className="pc__foot">
      <span className="pc__id pc-mono" title={`Part number y código del distribuidor: ${codeLabel}`}>
        {codeLabel}
      </span>
      <div className="pc__acts">
        <button
          type="button"
          title="Agregar al comparador"
          aria-label="Agregar al comparador"
          onClick={addToCompare}
          className={`pc__ghost${compareFlash ? " is-on" : ""}`}
        >
          {compareFlash ? <Check className="w-3.5 h-3.5" /> : <GitCompare className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          title="Ver precios de venta en locales (referencia de mercado)"
          aria-label="Ver precios de venta"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setSaleOpen(true);
          }}
          className="pc__ghost"
        >
          <DollarSign className="w-3.5 h-3.5" />
        </button>
        {priced && !sellerView && <AddToQuoteButton product={product} variant="icon" />}
        {priced && sellerView && <AddToQuoteButton product={product} compact={layout === "row"} />}
        {priced && !sellerView && (
          <AddToCartButton
            product={product}
            variant="stepper"
            tone="light"
            compact={layout === "row"}
            channel={showingOffline ? "offline" : "online"}
          />
        )}
      </div>
    </div>
  );

  if (layout === "row") {
    return (
      <div className="pl-wrap">
        <article className="pl group" data-tour="product-card">
          {shot}
          <div className="pl__main">{details}</div>
          <div className="pl__side">
            {priceBlock}
            {webHint}
            {actions}
          </div>
          <SalePricePanel
            open={saleOpen}
            onClose={() => setSaleOpen(false)}
            seedQuery={product.name}
            costUsd={shownUsd}
          />
        </article>
      </div>
    );
  }

  return (
    <article className="pc group" data-tour="product-card">
      {shot}

      <div className="pc__body">
        <Link href={href} className="pc__name">
          {product.name}
        </Link>

        <p className="pc__meta">
          {brand && (
            <Link
              href={`/search?marca=${encodeURIComponent(brand)}`}
              onClick={(e) => e.stopPropagation()}
            >
              {brand}
            </Link>
          )}
          {brand && category ? " · " : ""}
          {category && (
            <Link
              href={`/search?categoria=${encodeURIComponent(categoryValue ?? "")}`}
              onClick={(e) => e.stopPropagation()}
            >
              {category}
            </Link>
          )}
        </p>

        {priceBlock}

        {webHint}

        {baseLine}

        {/* Un solo renglón de aviso, siempre presente aunque esté vacío */}
        <p
          className={`pc__aside pc-mono${
            (pricing.missingIva && (showingOffline || showingScheme)) ||
            schemeHint ||
            schemeDiscount
              ? ""
              : " pc--vacant"
          }`}
        >
          {pricing.missingIva && (showingOffline || showingScheme) ? (
            <span className="is-warn">Sin alícuota de IVA</span>
          ) : schemeHint ? (
            <span className="is-alt">{schemeHint}</span>
          ) : schemeDiscount ? (
            <span className="is-alt">{schemeDiscount}</span>
          ) : null}
        </p>

        {/* Formas de pago: fila fija, vacía cuando el distribuidor no tiene */}
        <p
          className={`pc__pay pc-mono${payPrices.length ? "" : " pc--vacant"}`}
          title={payPrices.map((p) => p.text).join(" · ")}
        >
          {payPrices.map((p) => (
            <span
              key={p.id}
              className={p.kind === "SURCHARGE" ? "is-up" : "is-down"}
            >
              {p.text}
            </span>
          ))}
        </p>

        <p className={`pc__ship pc-mono${ship ? "" : " pc--vacant"}`} title={ship?.title}>
          {ship && <span className={shippingIncluded ? "is-in" : undefined}>{ship.text}</span>}
        </p>

        <div
          className={`pc__flags${
            stockChip || showingOffline || showingScheme ? "" : " pc--vacant"
          }`}
        >
          {stockChip && (
            <span className={`pc__flag pc__flag--${stockChip.tone}`}>
              {stockChip.tone === "yes" && <Check className="w-2.5 h-2.5" strokeWidth={2.4} />}
              {stockChip.text}
            </span>
          )}
          {showingOffline && <span className="pc__flag pc__flag--on">Offline</span>}
          {showingScheme && <span className="pc__flag pc__flag--alt">Esquema</span>}
        </div>

        <div className="pc__foot">
          <span className="pc__id pc-mono" title={`Part number y código del distribuidor: ${codeLabel}`}>
            {codeLabel}
          </span>

          <div className="pc__acts">
            <button
              type="button"
              title="Agregar al comparador"
              aria-label="Agregar al comparador"
              onClick={addToCompare}
              className={`pc__ghost${compareFlash ? " is-on" : ""}`}
            >
              {compareFlash ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <GitCompare className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              title="Ver precios de venta en locales (referencia de mercado)"
              aria-label="Ver precios de venta"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSaleOpen(true);
              }}
              className="pc__ghost"
            >
              <DollarSign className="w-3.5 h-3.5" />
            </button>
            {priced && sellerView && <AddToQuoteButton product={product} />}
            {/* Quien compra: el ícono abre «¿a qué presupuesto?»; armando uno, va la franja de abajo. */}
            {priced && !sellerView && !quoteBuilding && <AddToQuoteButton product={product} variant="icon" />}
            {priced && !sellerView && (
              <AddToCartButton
                product={product}
                variant="stepper"
                tone="light"
                channel={showingOffline ? "offline" : "online"}
              />
            )}
          </div>
        </div>
        {priced && !sellerView && quoteBuilding && (
          <div className="mt-2">
            <AddToQuoteButton product={product} variant="bar" />
          </div>
        )}

        <div className="pc__sync pc-mono">
          <ProductSyncedAt syncedAt={product.syncedAt} className="pc__sync-line" />
          <ListOverdueHint provider={product.provider} className="pc__sync-warn" />
          <ArsPriceHint product={product} className="pc__sync-warn" />
          <LastPurchaseHint product={product} className="pc__bought" />
        </div>
      </div>

      <SalePricePanel
        open={saleOpen}
        onClose={() => setSaleOpen(false)}
        seedQuery={product.name}
        costUsd={shownUsd}
      />
    </article>
  );
}
