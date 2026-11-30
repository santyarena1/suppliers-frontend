"use client";

import { useEffect, useState } from "react";
import { draftStatus, fmtDraftTotal, fmtNodoDateTime, fmtPortalDate, fmtPortalMoney } from "@/lib/accountFormat";
import { documentFilename } from "@/lib/documentFilename";
import {
  newBytesAccountApi,
  newBytesCheckoutApi,
  NewBytesComprobante,
  NewBytesNodoDraft,
  NewBytesOrder,
  NewBytesPostsale,
  NewBytesPostsaleLine,
  NewBytesSeller,
} from "@/lib/api";
import { loadAccountCached, clearAccountCache } from "@/lib/account-portal-cache";
import NodoSpinner from "@/components/NodoSpinner";
import { Mail, MessageCircle, Phone, UserRound, Wallet, XCircle } from "lucide-react";
import Link from "next/link";
import AccountRowDetail, { VerMasButton, type AccountDetailDoc } from "@/components/account/AccountRowDetail";
import { draftItems, draftLines, draftTotals } from "@/components/account/draftDetail";
import { mergeNbOrder, nbOrderAmountLines, nbOrderHeaderLines, nbOrderItems, nbStatusLabel, nbTrackingLines } from "@/components/account/nbOrderDetail";
import { splitLumpVat, taxBreakdownLines } from "@/components/account/accountTaxBreakdown";
import AccountHistoryChrome from "@/components/account/AccountHistoryChrome";
import { nbCtaSummary, nbCtaSummaryCards } from "@/components/account/nbCtaSummary";
import {
  useAccountHistoryState,
  useClampPage,
  usePagedMonthRows,
} from "@/components/account/useAccountHistory";
import { formatAccountSum, sumAccountAmounts } from "@/lib/account-history";
import {
  matchesNodoNumber,
  nodoOrderNumbers,
  NodoOrderBadge,
  OrderOriginFilter,
  rowsByOrigin,
  type OrderOrigin,
} from "@/components/account/nodoOrigin";

type Detail =
  | { kind: "movement"; row: NewBytesComprobante }
  | { kind: "order"; row: NewBytesOrder; title: string }
  | { kind: "draft"; row: NewBytesNodoDraft }
  | { kind: "postsale"; row: NewBytesPostsale };

type SectionId = "cta" | "orders" | "purchase" | "nodo" | "postsale";

type CtaPayload = { balance: number | null; movements: NewBytesComprobante[] };
type OrdersPayload = { orders: NewBytesOrder[] };
type PurchasePayload = { orders: NewBytesOrder[] };
type NodoPayload = { drafts: NewBytesNodoDraft[] };
type PostsalePayload = { postsales: NewBytesPostsale[] };

/** Las órdenes de compra de NODO se cruzan por número, con y sin sucursal (10486513 y 0002-10486513). */
function isFromNodo(o: NewBytesOrder, numbers: Set<string>): boolean {
  return matchesNodoNumber([o.orderNumber, o.webOrderNumber], numbers);
}

const SECTIONS = [
  { id: "cta", label: "Cuenta corriente" },
  { id: "orders", label: "Mis pedidos" },
  { id: "purchase", label: "Órdenes de compra" },
  { id: "nodo", label: "Desde NODO" },
  { id: "postsale", label: "Garantías" },
] as const;

const CACHE = {
  cta: "NEW_BYTES:cta",
  orders: "NEW_BYTES:orders",
  purchase: "NEW_BYTES:purchase",
  nodo: "NEW_BYTES:nodo",
  postsale: "NEW_BYTES:postsale",
} as const;

export default function NewBytesAccountPanel() {
  const history = useAccountHistoryState("cta");
  const [balance, setBalance] = useState<number | null>(null);
  const [movements, setMovements] = useState<NewBytesComprobante[] | null>(null);
  const [orders, setOrders] = useState<NewBytesOrder[] | null>(null);
  const [purchaseOrders, setPurchaseOrders] = useState<NewBytesOrder[] | null>(null);
  const [drafts, setDrafts] = useState<NewBytesNodoDraft[] | null>(null);
  const [postsales, setPostsales] = useState<NewBytesPostsale[] | null>(null);
  const [postsaleLines, setPostsaleLines] = useState<NewBytesPostsaleLine[] | null>(null);
  const [seller, setSeller] = useState<NewBytesSeller | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [orderFull, setOrderFull] = useState<NewBytesOrder | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [origin, setOrigin] = useState<OrderOrigin>("all");

  const section = history.section as SectionId;

  useEffect(() => {
    if (detail?.kind !== "order") {
      setOrderFull(null);
      setOrderLoading(false);
      return;
    }
    setOrderFull(detail.row);
    setOrderLoading(false);
    const kind = detail.title === "Orden de compra" ? "purchase" : "orders";
    const id = kind === "purchase"
      ? String(detail.row.orderNumber || detail.row.albNumber || detail.row.webOrderNumber || "")
      : String(detail.row.albNumber || detail.row.orderNumber || detail.row.webOrderNumber || "");
    if (!id || (detail.row.items && detail.row.items.length > 0)) return;
    let cancelled = false;
    setOrderLoading(true);
    void newBytesAccountApi.orderDetail(id, { kind, branch: detail.row.branch })
      .then((res) => {
        if (cancelled || res.data.found === false) return;
        setOrderFull((prev) => mergeNbOrder(prev ?? detail.row, res.data));
      })
      .catch(() => { /* se queda el resumen del listado */ })
      .finally(() => { if (!cancelled) setOrderLoading(false); });
    return () => { cancelled = true; };
  }, [detail]);

  useEffect(() => {
    void loadSection(section, false);
  }, [section]);

  // El vendedor de la cuenta: si New Bytes no lo informa, no se muestra nada.
  useEffect(() => {
    let cancelled = false;
    void newBytesAccountApi.seller()
      .then((res) => { if (!cancelled) setSeller(res.data.seller); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    setPostsaleLines(null);
    if (detail?.kind !== "postsale") return;
    let cancelled = false;
    void newBytesAccountApi.postsaleDetail(detail.row.rmaId, detail.row.admitted)
      .then((res) => { if (!cancelled) setPostsaleLines(res.data.lines ?? []); })
      .catch(() => { if (!cancelled) setPostsaleLines([]); });
    return () => { cancelled = true; };
  }, [detail]);

  async function loadSection(id: SectionId, refresh: boolean) {
    setLoading(true);
    setError(null);
    try {
      if (refresh) clearAccountCache("NEW_BYTES:");

      if (id === "cta") {
        const { data, fromCache: hit } = await loadAccountCached<CtaPayload>(
          CACHE.cta,
          async () => {
            const res = await newBytesAccountApi.accountStatement({ refresh });
            return { balance: res.data.balance, movements: res.data.movements ?? [] };
          },
          { refresh }
        );
        setBalance(data.balance);
        setMovements(data.movements);
        setFromCache(hit);
      } else if (id === "orders") {
        const { data, fromCache: hit } = await loadAccountCached<OrdersPayload>(
          CACHE.orders,
          async () => {
            const res = await newBytesAccountApi.orders({ refresh });
            return { orders: res.data.orders ?? [] };
          },
          { refresh }
        );
        setOrders(data.orders);
        setFromCache(hit);
      } else if (id === "purchase") {
        const { data, fromCache: hit } = await loadAccountCached<PurchasePayload>(
          CACHE.purchase,
          async () => {
            const res = await newBytesAccountApi.purchaseOrders({ refresh }).catch(() => ({
              data: { orders: [] as NewBytesOrder[] },
            }));
            return { orders: res.data.orders ?? [] };
          },
          { refresh }
        );
        setPurchaseOrders(data.orders);
        setFromCache(hit);
        const nodo = await loadAccountCached<NodoPayload>(
          CACHE.nodo,
          async () => {
            const res = await newBytesCheckoutApi.drafts().catch(() => ({ data: [] as NewBytesNodoDraft[] }));
            return { drafts: res.data ?? [] };
          },
          { refresh }
        );
        setDrafts(nodo.data.drafts);
      } else if (id === "postsale") {
        const { data, fromCache: hit } = await loadAccountCached<PostsalePayload>(
          CACHE.postsale,
          async () => {
            const res = await newBytesAccountApi.postsales({ refresh });
            return { postsales: res.data.postsales ?? [] };
          },
          { refresh }
        );
        setPostsales(data.postsales);
        setFromCache(hit);
      } else {
        const { data, fromCache: hit } = await loadAccountCached<NodoPayload>(
          CACHE.nodo,
          async () => {
            const res = await newBytesCheckoutApi.drafts().catch(() => ({
              data: [] as NewBytesNodoDraft[],
            }));
            return { drafts: res.data ?? [] };
          },
          { refresh }
        );
        setDrafts(data.drafts);
        setFromCache(hit);
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || "No se pudo traer Pedidos/Comprobantes de NewBytes. ¿Están user y password del portal?");
    } finally {
      setLoading(false);
    }
  }

  const nodoNumbers = nodoOrderNumbers(drafts);
  const isNodoPurchase = (o: NewBytesOrder) => isFromNodo(o, nodoNumbers);

  const rowsForSection =
    section === "cta"
      ? movements
      : section === "orders"
        ? orders
        : section === "purchase"
          ? rowsByOrigin(purchaseOrders, origin, isNodoPurchase)
          : section === "postsale"
            ? postsales
            : drafts;

  const getDate =
    section === "cta"
      ? (m: NewBytesComprobante) => m.invoiceDate
      : section === "nodo"
        ? (d: NewBytesNodoDraft) => d.createdAt
        : section === "postsale"
          ? (p: NewBytesPostsale) => p.date
          : (o: NewBytesOrder) => o.date;

  const paged = usePagedMonthRows(
    rowsForSection as never[],
    getDate as never,
    history.month,
    history.page
  );
  useClampPage(history.page, paged.pages, history.setPage);

  const amountTotal = (() => {
    const rows = paged.filtered as unknown[];
    if (!rows.length || section === "postsale") return null;
    if (section === "cta") {
      const s = sumAccountAmounts((rows as NewBytesComprobante[]).map((m) => m.totalUsd));
      return s != null ? formatAccountSum(s, "USD") : null;
    }
    if (section === "nodo") {
      const s = sumAccountAmounts((rows as NewBytesNodoDraft[]).map((d) => d.total));
      return s != null ? formatAccountSum(s, "USD") : null;
    }
    const s = sumAccountAmounts((rows as NewBytesOrder[]).map((o) => o.amount));
    return s != null ? formatAccountSum(s, "USD") : null;
  })();

  // Resumen del período: el saldo solo no dice qué pasó este mes.
  const ctaSummary =
    section === "cta" ? nbCtaSummary(paged.filtered as NewBytesComprobante[]) : null;

  const ready = rowsForSection != null;
  const openOrder = detail?.kind === "order" ? (orderFull ?? detail.row) : null;
  const openAmounts = openOrder ? nbOrderAmountLines(openOrder) : null;

  return (
    <>
      {seller && <NbSellerCard seller={seller} />}
      <AccountHistoryChrome
        sections={[...SECTIONS]}
        section={section}
        onSection={(id) => history.setSection(id)}
        month={history.month}
        onMonth={history.setMonth}
        page={paged.page}
        pages={paged.pages}
        total={paged.total}
        onPage={history.setPage}
        onRefresh={() => void loadSection(section, true)}
        refreshing={loading}
        fromCache={fromCache}
        amountTotal={amountTotal}
        hint="Pedidos y facturas de nb.com.ar. Ver más carga productos e importes del portal. No hay adjuntar pago."
        header={
          section === "purchase" && purchaseOrders ? (
            <OrderOriginFilter
              rows={purchaseOrders}
              isNodo={isNodoPurchase}
              value={origin}
              onChange={(o) => { setOrigin(o); history.setPage(1); }}
            />
          ) : section === "cta" && (balance != null || ctaSummary) ? (
            <div className="flex flex-wrap items-end gap-3">
              {balance != null && (
                <div className="flex items-center gap-2 min-w-[11rem]">
                  <Wallet className="w-4 h-4 text-sky-400" />
                  <div>
                    <span className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider">Saldo</span>
                    <p className={`text-xl font-bold tabular-nums ${balance < 0 ? "text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {balance.toLocaleString("es-AR", { style: "currency", currency: "USD" })}
                    </p>
                  </div>
                </div>
              )}
              {ctaSummary && (
                <div className="flex flex-wrap gap-2">
                  {nbCtaSummaryCards(ctaSummary).map((c) => (
                    <div
                      key={c.label}
                      className="min-w-[10rem] flex-1 max-w-[15rem] rounded-xl border border-surface-800 bg-surface-900/50 px-3 py-2.5"
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-surface-500 leading-tight">
                        {c.label}
                      </p>
                      <p className="text-[11px] text-surface-500 mt-0.5 leading-snug">{c.hint}</p>
                      <p className="text-sm font-bold tabular-nums text-white mt-1.5">
                        {c.value.toLocaleString("es-AR", { style: "currency", currency: "USD" })}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : undefined
        }
      >
        {loading && !ready ? (
          <div className="flex justify-center py-10"><NodoSpinner className="w-6 h-6" /></div>
        ) : error ? (
          <div className="flex items-start gap-2 text-xs rounded-lg px-3.5 py-2.5 bg-red-500/8 border border-red-500/20 text-red-400">
            <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="flex-1">
              {error}{" "}
              <Link href="/proveedores/NEW_BYTES?tab=credentials" className="underline text-red-300 hover:text-white">
                Cargar cuenta
              </Link>
            </span>
            <button type="button" onClick={() => void loadSection(section, true)} className="underline flex-shrink-0">
              Reintentar
            </button>
          </div>
        ) : section === "cta" ? (
          <MovementsTable
            rows={paged.items as NewBytesComprobante[]}
            onOpen={(m) => setDetail({ kind: "movement", row: m })}
          />
        ) : section === "nodo" ? (
          <DraftsTable
            drafts={paged.items as NewBytesNodoDraft[]}
            onOpen={(d) => setDetail({ kind: "draft", row: d })}
          />
        ) : section === "postsale" ? (
          <PostsalesTable
            rows={paged.items as NewBytesPostsale[]}
            onOpen={(p) => setDetail({ kind: "postsale", row: p })}
          />
        ) : section === "orders" ? (
          <OrdersTable
            rows={paged.items as NewBytesOrder[]}
            numberKey="albNumber"
            onOpen={(o) => setDetail({ kind: "order", row: o, title: "Pedido" })}
          />
        ) : (
          <OrdersTable
            rows={paged.items as NewBytesOrder[]}
            numberKey="orderNumber"
            nodoNumbers={nodoNumbers}
            onOpen={(o) => setDetail({ kind: "order", row: o, title: "Orden de compra" })}
          />
        )}
      </AccountHistoryChrome>

      {detail?.kind === "movement" && (
        <AccountRowDetail
          open
          title={`${detail.row.invoiceType ?? "Comprobante"} ${detail.row.invoiceNumber ?? ""}`.trim()}
          lines={[
            { label: "Fecha", value: detail.row.invoiceDate ? fmtPortalDate(detail.row.invoiceDate, { time: false }) : "" },
            { label: "Tipo", value: detail.row.invoiceType || "" },
            { label: "Número", value: detail.row.invoiceNumber || "" },
            { label: "Detalle", value: detail.row.invoiceLabel || "" },
            { label: "Sucursal", value: detail.row.branch != null ? String(detail.row.branch) : "" },
          ]}
          totals={nbComprobanteTotals(detail.row)}
          documents={nbVoucherDocs(detail.row)}
          note={
            !detail.row.voucherUrl
              ? "Este comprobante no trajo PDF para descargar. New Bytes no admite adjuntar pagos desde Nodo."
              : undefined
          }
          onClose={() => setDetail(null)}
        />
      )}
      {detail?.kind === "order" && openOrder && openAmounts && (
        <AccountRowDetail
          open
          title={`${detail.title} ${openOrder.orderNumber || openOrder.albNumber || ""}`.trim()}
          extra={<NbTracking order={openOrder} />}
          lines={nbOrderHeaderLines(openOrder)}
          items={nbOrderItems(openOrder)}
          totals={openAmounts.lines}
          note={[
            orderLoading ? "Cargando ítems del portal…" : "",
            !orderLoading && !(openOrder.items && openOrder.items.length)
              ? "New Bytes no devolvió los productos de este pedido."
              : "",
            ...openAmounts.notes,
          ].filter(Boolean).join(" ")}
          onClose={() => setDetail(null)}
        />
      )}
      {detail?.kind === "postsale" && (
        <AccountRowDetail
          open
          title={`Postventa N° ${detail.row.rmaId}`}
          lines={[
            { label: "Ingreso", value: detail.row.date ? fmtPortalDate(detail.row.date, { time: false }) : "" },
            { label: "Estado", value: postsaleStatus(detail.row) },
            { label: "Devolución", value: detail.row.outboundStatus || "" },
            { label: "Atiende", value: detail.row.agent || "" },
          ]}
          items={(postsaleLines ?? []).map((l) => ({
            code: l.sku || l.code,
            name: l.description || "Producto",
            qty: 1,
            detail: [
              l.serial ? `S/N: ${l.serial}` : "",
              l.fail ? `Falla: ${l.fail}` : "",
              l.test ? `Diagnóstico: ${l.test}` : "",
              l.report ? `Informe: ${l.report}` : "",
              l.action ? `Resolución: ${l.action}` : "",
              l.deliveryDate ? `Entrega: ${l.deliveryDate}` : "",
            ].filter(Boolean).join(" · ") || undefined,
          }))}
          note={
            postsaleLines == null
              ? "Cargando productos de la gestión…"
              : postsaleLines.length === 0
                ? "New Bytes no devolvió los productos de esta gestión. Iniciar o responder una garantía se hace en nb.com.ar."
                : "Iniciar o responder una garantía se hace en nb.com.ar."
          }
          onClose={() => setDetail(null)}
        />
      )}
      {detail?.kind === "draft" && (
        <AccountRowDetail
          open
          title="Pedido desde Nodo"
          lines={draftLines(detail.row)}
          items={draftItems(detail.row)}
          totals={draftTotals(detail.row)}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  );
}

/** Contacto del vendedor asignado por New Bytes. */
function NbSellerCard({ seller }: { seller: NewBytesSeller }) {
  const first = seller.name.split(" ")[0];
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-surface-800 bg-surface-900/50 px-3 py-2.5 text-sm">
      <span className="flex items-center gap-2 min-w-0">
        <UserRound className="w-4 h-4 text-sky-400 flex-shrink-0" />
        <span className="min-w-0">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-surface-500 block">Tu vendedor en New Bytes</span>
          <span className="text-surface-100 font-medium">{seller.name}</span>
          {seller.role ? <span className="text-surface-500 text-xs"> · {seller.role}</span> : null}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-3 text-xs">
        {seller.whatsapp ? (
          <a href={`https://wa.me/${seller.whatsapp}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline">
            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp a {first}
          </a>
        ) : null}
        {seller.email ? (
          <a href={`mailto:${seller.email}`} className="flex items-center gap-1 text-surface-400 hover:text-surface-200 break-all">
            <Mail className="w-3.5 h-3.5 flex-shrink-0" /> {seller.email}
          </a>
        ) : null}
        {seller.phone ? (
          <a href={`tel:${seller.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1 text-surface-400 hover:text-surface-200">
            <Phone className="w-3.5 h-3.5" /> {seller.phone}
          </a>
        ) : null}
      </span>
    </div>
  );
}

function postsaleStatus(p: NewBytesPostsale): string {
  if (p.admitted === false) return p.preStatus ? `Pre-ingreso: ${p.preStatus}` : "Pre-ingreso (New Bytes todavía no lo recibió)";
  return p.status || p.preStatus || "";
}

function PostsalesTable({ rows, onOpen }: { rows: NewBytesPostsale[]; onOpen: (p: NewBytesPostsale) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-surface-500">
            <th className="text-left font-semibold px-2 py-2">N°</th>
            <th className="text-left font-semibold px-2 py-2">Ingreso</th>
            <th className="text-left font-semibold px-2 py-2">Estado</th>
            <th className="text-left font-semibold px-2 py-2">Devolución</th>
            <th></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-800">
          {rows.map((p) => (
            <tr key={p.rmaId}>
              <td className="px-2 py-2 text-surface-400 font-mono text-xs">{p.rmaId}</td>
              <td className="px-2 py-2 text-surface-400 whitespace-nowrap">{p.date ? fmtPortalDate(p.date, { time: false }) : "—"}</td>
              <td className="px-2 py-2 text-surface-200">{postsaleStatus(p) || "—"}</td>
              <td className="px-2 py-2 text-surface-400">{p.outboundStatus || "—"}</td>
              <td className="px-2 py-2 text-right"><VerMasButton onClick={() => onOpen(p)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <p className="text-center text-xs text-surface-500 py-6">Sin gestiones de garantía en este período.</p>
      )}
    </div>
  );
}

function nbVoucherDocs(m: NewBytesComprobante): AccountDetailDoc[] {
  if (!m.voucherUrl || m.voucherId == null) return [];
  return [{
    label: "Descargar comprobante",
    href: `/providers/NEW_BYTES/documents?voucherId=${encodeURIComponent(String(m.voucherId))}`,
    filename: documentFilename("NEW_BYTES", m.invoiceType || "FACTURA", m.invoiceNumber || String(m.voucherId), m.invoiceDate),
  }];
}

function nbComprobanteTotals(m: NewBytesComprobante) {
  const net = m.subtotalUsd ?? 0;
  const perc = m.perceptions ?? 0;
  const total = m.totalUsd;
  const vat = total != null ? Math.max(0, total - net - perc) : 0;
  return taxBreakdownLines({
    net,
    ...splitLumpVat(net, vat),
    perceptions: perc,
    total,
    currency: "USD",
  });
}

/** Importe en dólares, o un guion cuando el portal no lo manda. */
function usd(value: number | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return formatAccountSum(value, "USD");
}

function MovementsTable({
  rows,
  onOpen,
}: {
  rows: NewBytesComprobante[];
  onOpen: (m: NewBytesComprobante) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-surface-500">
            <th className="text-left font-semibold px-2 py-2">Fecha</th>
            <th className="text-left font-semibold px-2 py-2">Tipo</th>
            <th className="text-left font-semibold px-2 py-2">Número</th>
            <th className="text-left font-semibold px-2 py-2">Detalle</th>
            <th className="text-right font-semibold px-2 py-2">Neto</th>
            <th className="text-right font-semibold px-2 py-2">Percep.</th>
            <th className="text-right font-semibold px-2 py-2">Total</th>
            <th></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-800">
          {rows.map((m, i) => (
            <tr key={String(m.voucherId ?? i)}>
              <td className="px-2 py-2 text-surface-400 whitespace-nowrap">{fmtPortalDate(m.invoiceDate, { time: false })}</td>
              <td className="px-2 py-2 text-surface-200">
                {m.invoiceType}{m.branch != null ? `-${m.branch}` : ""}
              </td>
              <td className="px-2 py-2 text-surface-400 font-mono text-xs">{m.invoiceNumber || "—"}</td>
              <td className="px-2 py-2 text-surface-400">{m.invoiceLabel || "—"}</td>
              {/* El portal ya manda neto y percepciones en cada comprobante; solo
                  se mostraba el total, que es donde justamente no se ve el impuesto. */}
              <td className="px-2 py-2 text-right tabular-nums text-surface-400">{usd(m.subtotalUsd)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-surface-400">{usd(m.perceptions)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-surface-200">{usd(m.totalUsd)}</td>
              <td className="px-2 py-2 text-right"><VerMasButton onClick={() => onOpen(m)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <p className="text-center text-xs text-surface-500 py-6">Sin comprobantes en este período.</p>
      )}
    </div>
  );
}

function DraftsTable({ drafts, onOpen }: { drafts: NewBytesNodoDraft[]; onOpen: (d: NewBytesNodoDraft) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-surface-500">
            <th className="text-left font-semibold px-2 py-2">Estado</th>
            <th className="text-left font-semibold px-2 py-2">Orden</th>
            <th className="text-left font-semibold px-2 py-2">Fecha</th>
            <th className="text-right font-semibold px-2 py-2">Total</th>
            <th></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-800">
          {drafts.map((d) => (
            <tr key={d.id}>
              <td className="px-2 py-2">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${draftStatus(d.status).cls}`}>
                  {draftStatus(d.status, "Creado").label}
                </span>
              </td>
              <td className="px-2 py-2 text-surface-400 font-mono text-xs">{d.invidOrderNumber ?? d.invidWebOrderNumber ?? "—"}</td>
              <td className="px-2 py-2 text-surface-400 whitespace-nowrap">{fmtNodoDateTime(d.createdAt)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-surface-200">{fmtDraftTotal(d.total)}</td>
              <td className="px-2 py-2 text-right"><VerMasButton onClick={() => onOpen(d)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {drafts.length === 0 && (
        <p className="text-center text-xs text-surface-500 py-6">Todavía no creaste pedidos desde Nodo en este período.</p>
      )}
    </div>
  );
}

/** Mismo color que muestra New Bytes en sus órdenes de compra. */
const STATUS_DOT: Record<NonNullable<NewBytesOrder["statusColor"]>, string> = {
  green: "bg-emerald-500",
  yellow: "bg-amber-400",
  red: "bg-red-500",
};

/** Seguimiento del envío de una orden de compra. */
function NbTracking({ order }: { order: NewBytesOrder }) {
  const steps = nbTrackingLines(order);
  if (steps.length === 0) return null;
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-surface-500 mb-2">Seguimiento del envío</p>
      <ol className="relative border-l border-surface-700 ml-1.5 space-y-3">
        {steps.map((step, i) => (
          <li key={i} className="pl-4">
            <span className={`absolute -left-[5px] mt-1 h-2.5 w-2.5 rounded-full ${i === 0 ? "bg-brand-500" : "bg-surface-600"}`} aria-hidden />
            <p className={`text-sm ${i === 0 ? "text-white font-medium" : "text-surface-300"}`}>{step.value}</p>
            <p className="text-[11px] text-surface-500">{step.label}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function OrdersTable({
  rows,
  numberKey,
  nodoNumbers,
  onOpen,
}: {
  rows: NewBytesOrder[];
  numberKey: "albNumber" | "orderNumber";
  /** Con esto, las órdenes que salieron del carrito de NODO llevan su marca. */
  nodoNumbers?: Set<string>;
  onOpen: (o: NewBytesOrder) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-surface-500">
            <th className="text-left font-semibold px-2 py-2">N°</th>
            <th className="text-left font-semibold px-2 py-2">Sucursal</th>
            <th className="text-left font-semibold px-2 py-2">Estado</th>
            <th className="text-left font-semibold px-2 py-2">Fecha</th>
            <th className="text-right font-semibold px-2 py-2">Total</th>
            <th></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-800">
          {rows.map((o, i) => (
            <tr key={i}>
              <td className="px-2 py-2 text-surface-400 font-mono text-xs">
                {o[numberKey] || o.orderNumber || o.webOrderNumber || "—"}
                {nodoNumbers && isFromNodo(o, nodoNumbers) && <NodoOrderBadge />}
              </td>
              <td className="px-2 py-2 text-surface-400 font-mono text-xs">{o.branch ?? "—"}</td>
              <td className="px-2 py-2">
                {o.statusColor ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-surface-400" title={nbStatusLabel(o.statusColor)}>
                    <span className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[o.statusColor]}`} aria-hidden />
                    <span className="sr-only">{nbStatusLabel(o.statusColor)}</span>
                    {o.delivery ? <span className="truncate max-w-[12rem]">{o.delivery}</span> : null}
                  </span>
                ) : (
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  /cerrad|entreg|factur|complet/i.test(o.status ?? "")
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : /cancel|anul|vencid/i.test(o.status ?? "")
                      ? "bg-red-500/10 text-red-400"
                      : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                }`}>{o.status || "—"}</span>
                )}
              </td>
              <td className="px-2 py-2 text-surface-400 whitespace-nowrap">{fmtPortalDate(o.date, { time: false })}</td>
              <td className="px-2 py-2 text-right tabular-nums text-surface-200">
                {o.totalUsd != null ? (
                  <>
                    {formatAccountSum(o.totalUsd, "USD")}
                    {o.totalArs != null && (
                      <span className="block text-[11px] text-surface-500">{formatAccountSum(o.totalArs, "ARS")}</span>
                    )}
                  </>
                ) : (
                  fmtPortalMoney(o.amount, "USD")
                )}
              </td>
              <td className="px-2 py-2 text-right"><VerMasButton onClick={() => onOpen(o)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <p className="text-center text-xs text-surface-500 py-6">Sin registros en este período.</p>
      )}
    </div>
  );
}
