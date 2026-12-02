"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  LayoutDashboard,
  Loader2,
  Package,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  ordersApi,
  type PurchaseInsights,
  type PurchaseProductRow,
  type PurchaseRankRow,
} from "@/lib/api";
import { formatUSD, proxyImg } from "@/lib/format";
import ProviderBadge from "@/components/ProviderBadge";
import { ChannelPie, MixPie, MonthDayChart, RankBarChart, ShippingMonthChart, SpendAreaChart, WeekdayBars } from "./InsightCharts";
import { UnifyNamedTable } from "./UnifyNamedTable";
import { csvText } from "@/lib/csv";

const PERIODS: { days: number; label: string }[] = [
  { days: 30, label: "30 días" },
  { days: 90, label: "90 días" },
  { days: 365, label: "12 meses" },
  { days: 0, label: "Todo" },
];

type Tab = "resumen" | "distribuidores" | "marcas" | "categorias" | "productos" | "envios" | "pagos" | "direcciones";

type Focus = { kind: "brand" | "category" | "provider"; key: string; label: string } | null;

type ProductSort = "spendUsd" | "qty" | "orders" | "name" | "lastPaidUsd";

const TABS: { id: Tab; label: string }[] = [
  { id: "resumen", label: "Resumen" },
  { id: "distribuidores", label: "Distribuidores" },
  { id: "marcas", label: "Marcas" },
  { id: "categorias", label: "Categorías" },
  { id: "productos", label: "Productos" },
  { id: "envios", label: "Envíos" },
  { id: "pagos", label: "Pagos" },
  { id: "direcciones", label: "Direcciones" },
];

function pct(n: number) {
  return `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;
}

function qty(n: number) {
  return n.toLocaleString("es-AR");
}

function pesos(n: number) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(n);
}

function formatFreight(usd: number, ars: number) {
  const parts: string[] = [];
  if (usd > 0) parts.push(formatUSD(usd));
  if (ars > 0) parts.push(pesos(ars));
  return parts.join(" · ") || "—";
}

function periodPhrase(days: number) {
  if (days === 0) return "en todo el historial";
  if (days === 30) return "en los últimos 30 días";
  if (days === 90) return "en los últimos 90 días";
  if (days === 365) return "en los últimos 12 meses";
  return `en los últimos ${days} días`;
}

function bandSpend(days: { day: number; spendUsd: number; orders: number }[], from: number, to: number) {
  return days.filter((d) => d.day >= from && d.day <= to).reduce(
    (s, d) => ({ spend: s.spend + d.spendUsd, orders: s.orders + d.orders }),
    { spend: 0, orders: 0 }
  );
}

function when(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "2-digit" });
}

function downloadCsv(filename: string, rows: string[][]) {
  // Los números quedan como números; el texto, a salvo de fórmulas.
  const body = rows.map((r) => r.map((c) => (/^-?\d+([.,]\d+)?$/.test(String(c)) ? `"${c}"` : csvText(c))).join(",")).join("\n");
  const blob = new Blob([`\uFEFF${body}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function LocalPurchaseDashboard() {
  const [days, setDays] = useState(90);
  const [tab, setTab] = useState<Tab>("resumen");
  const [focus, setFocus] = useState<Focus>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<ProductSort>("spendUsd");
  const [selected, setSelected] = useState<PurchaseProductRow | null>(null);
  const [data, setData] = useState<PurchaseInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await ordersApi.insights(days);
      setData(res.data);
      if (!silent) setSelected(null);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || "No se pudo cargar el tablero de este comercio");
      if (!silent) setData(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  const products = useMemo(() => {
    if (!data) return [];
    let rows = data.topProducts;
    if (focus?.kind === "brand") rows = rows.filter((p) => p.brand === focus.key);
    if (focus?.kind === "category") rows = rows.filter((p) => p.category === focus.key);
    if (focus?.kind === "provider") rows = rows.filter((p) => p.provider === focus.key);
    const needle = q.trim().toLowerCase();
    if (needle) {
      rows = rows.filter((p) =>
        [p.name, p.sku, p.brand, p.category, p.providerName].join(" ").toLowerCase().includes(needle)
      );
    }
    const copy = [...rows];
    copy.sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, "es");
      return Number(b[sort]) - Number(a[sort]);
    });
    return copy;
  }, [data, focus, q, sort]);

  const focusRank = useMemo(() => {
    if (!data || !focus) return null;
    if (focus.kind === "provider") return data.byProvider.find((r) => r.key === focus.key) ?? null;
    if (focus.kind === "brand") return data.byBrand.find((r) => r.key === focus.key) ?? null;
    return data.byCategory.find((r) => r.key === focus.key) ?? null;
  }, [data, focus]);

  function openRank(kind: "brand" | "category" | "provider", row: PurchaseRankRow) {
    setFocus({ kind, key: row.key, label: row.label });
    setTab("productos");
    setSelected(null);
  }

  function exportProducts() {
    if (!data) return;
    downloadCsv(`compras-${data.tenantName.replace(/\s+/g, "-").toLowerCase()}-${days || "todo"}.csv`, [
      ["SKU", "Producto", "Marca", "Categoría", "Distribuidor", "Unidades", "Pedidos", "Comprado USD", "Último pago", "Precio actual", "Stock"],
      ...products.map((p) => [
        p.sku,
        p.name,
        p.brand,
        p.category,
        p.providerName,
        String(p.qty),
        String(p.orders),
        String(p.spendUsd),
        String(p.lastPaidUsd),
        p.currentUsd == null ? "" : String(p.currentUsd),
        p.stock == null ? "" : String(p.stock),
      ]),
    ]);
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <LayoutDashboard className="w-4 h-4 text-brand-400" />
            Compras de este local
          </h2>
          <p className="text-xs text-surface-500 mt-0.5">
            {data ? `${data.tenantName} · ` : ""}
            solo este comercio, no se mezclan otros locales. Pedidos al portal y offline.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-surface-900 border border-surface-800 rounded-lg p-0.5 self-start">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              onClick={() => setDays(p.days)}
              className={`text-[11px] font-medium px-2.5 py-1.5 rounded-md transition-all ${
                days === p.days ? "bg-brand-600 text-white" : "text-surface-400 hover:text-white"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-surface-800">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`text-xs font-medium px-3 py-2 border-b-2 -mb-px whitespace-nowrap ${
              tab === t.id ? "border-brand-500 text-white" : "border-transparent text-surface-500 hover:text-surface-300"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="flex items-center justify-center py-16 text-surface-500 gap-2 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-brand-500" />
          Armando el tablero de este comercio…
        </div>
      )}

      {error && (
        <div className="border border-red-500/30 bg-red-500/10 rounded-xl px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      {!loading && !error && data && data.kpis.orders === 0 && (
        <div className="border border-surface-800 rounded-xl p-8 text-center">
          <Package className="w-8 h-8 text-surface-600 mx-auto mb-2" />
          <p className="text-sm text-surface-300">Todavía no hay compras registradas en este período.</p>
          <p className="text-xs text-surface-500 mt-1">
            Cuando confirmes pedidos al portal o offline, acá vas a ver marcas, categorías, distribuidores y el detalle de cada producto.
          </p>
          {data.kpis.catalogSkus > 0 && (
            <p className="text-xs text-surface-500 mt-3">
              Catálogo de este local: {qty(data.kpis.catalogSkus)} SKUs · {qty(data.kpis.catalogInStock)} con stock
            </p>
          )}
        </div>
      )}

      {!loading && data && data.kpis.orders > 0 && (
        <>
          {data.truncated && (
            <p className="text-[11px] text-amber-300">
              Se tomaron los últimos 5.000 pedidos de este comercio. El recorte no incluye otros locales.
            </p>
          )}

          {tab === "resumen" && <Resumen data={data} days={days} onOpen={openRank} />}
          {tab === "distribuidores" && (
            <RankDetail
              title="Distribuidores más comprados"
              hint="Cuánto de lo comprado en este local sale de cada distribuidor. Clic para ver el detalle de ese proveedor."
              rows={data.byProvider}
              extra={(row) => {
                const p = data.byProvider.find((x) => x.key === row.key);
                return p ? `${qty(p.catalogInStock)} / ${qty(p.catalogSkus)} en stock` : "";
              }}
              onRow={(row) => openRank("provider", row)}
              color="#22d3ee"
            />
          )}
          {tab === "marcas" && (
            <div className="flex flex-col gap-4">
              <RankDetail
                title="Marcas más compradas"
                hint="Cuánto de lo comprado sale de cada marca. Clic para ver gasto, período y productos."
                rows={data.byBrand}
                onRow={(row) => openRank("brand", row)}
                color="#a78bfa"
              />
              {data.brandProviders.length > 0 && (
                <Card title="Dónde comprás cada marca">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="text-surface-500">
                        <tr className="border-b border-surface-800">
                          <th className="text-left font-medium py-2">Marca</th>
                          <th className="text-left font-medium py-2">Distribuidor</th>
                          <th className="text-right font-medium py-2">Unidades</th>
                          <th className="text-right font-medium py-2">Comprado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.brandProviders.slice(0, 40).map((row) => (
                          <tr key={`${row.brand}-${row.provider}`} className="border-b border-surface-800/60">
                            <td className="py-1.5 text-surface-200">{row.brand}</td>
                            <td className="py-1.5">
                              <ProviderBadge provider={row.provider} size="sm" />
                            </td>
                            <td className="py-1.5 text-right tabular-nums text-surface-400">{qty(row.units)}</td>
                            <td className="py-1.5 text-right tabular-nums text-white">{formatUSD(row.spendUsd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </div>
          )}
          {tab === "categorias" && (
            <div className="grid lg:grid-cols-2 gap-4">
              <RankDetail
                title="Categorías"
                rows={data.byCategory}
                onRow={(row) => openRank("category", row)}
                color="#34d399"
              />
              <RankDetail title="Subcategorías" rows={data.bySubcategory} color="#fbbf24" />
            </div>
          )}
          {tab === "productos" && (
            <ProductsPanel
              products={products}
              focus={focus}
              rank={focusRank}
              data={data}
              days={days}
              q={q}
              sort={sort}
              selected={selected}
              onClearFocus={() => setFocus(null)}
              onQuery={setQ}
              onSort={setSort}
              onSelect={setSelected}
              onExport={exportProducts}
            />
          )}
          {tab === "envios" && <EnviosPanel data={data} onReload={() => refresh(true)} />}
          {tab === "pagos" && <PagosPanel data={data} onReload={() => refresh(true)} />}
          {tab === "direcciones" && <DireccionesPanel data={data} onReload={() => refresh(true)} />}
        </>
      )}
    </section>
  );
}

function Resumen({
  data,
  days,
  onOpen,
}: {
  data: PurchaseInsights;
  days: number;
  onOpen: (kind: "brand" | "category" | "provider", row: PurchaseRankRow) => void;
}) {
  const k = data.kpis;
  const delta = k.spendDeltaPercent;
  const up = delta != null && delta > 0;
  const down = delta != null && delta < 0;
  const monthDays = data.byMonthDay ?? [];
  const start = bandSpend(monthDays, 1, 10);
  const mid = bandSpend(monthDays, 11, 20);
  const end = bandSpend(monthDays, 21, 31);
  const bandTotal = start.spend + mid.spend + end.spend;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi
          label="Comprado"
          value={formatUSD(k.spendUsd)}
          hint={
            delta == null
              ? "USD de ítems del período"
              : `${up ? "+" : ""}${pct(delta)} vs período anterior`
          }
          trend={up ? "up" : down ? "down" : undefined}
        />
        <Kpi label="Pedidos" value={qty(k.orders)} hint={`Ticket ${formatUSD(k.avgTicketUsd)}`} />
        <Kpi label="Unidades" value={qty(k.units)} hint={`${k.avgUnitsPerOrder} por pedido`} />
        <Kpi
          label="Catálogo de este local"
          value={qty(k.catalogSkus)}
          hint={`${qty(k.catalogInStock)} con stock${k.lastSyncAt ? ` · actualizado ${when(k.lastSyncAt)}` : ""}`}
        />
        <Kpi label="SKUs comprados" value={qty(k.uniqueSkus)} hint={`${pct(k.repeatSkuShare)} se recompraron`} />
        <Kpi label="Marcas" value={qty(k.uniqueBrands)} hint={`${qty(k.uniqueCategories)} categorías`} />
        <Kpi label="Distribuidores" value={qty(k.providersUsed)} hint={data.byProvider[0] ? `${data.byProvider[0].label} se lleva ${pct(data.concentration.providers.top1)}` : undefined} />
        <Kpi label="Importe de pedidos" value={formatUSD(k.orderTotalUsd)} hint="Totales guardados (puede incluir IVA/envío)" />
        <Kpi
          label="Gastado en envíos"
          value={formatFreight(k.shippingUsd ?? data.ops?.kpis.shippingUsd ?? 0, k.shippingArs ?? data.ops?.kpis.shippingArs ?? 0)}
          hint="New Bytes cotiza en pesos. Elit/Invid en USD solo si el pedido guardó el flete. No se convierte."
        />
        <Kpi
          label="Retiro vs envío"
          value={`${qty(k.pickupOrders ?? data.ops?.kpis.pickupOrders ?? 0)} / ${qty(k.shippingOrders ?? data.ops?.kpis.shippingOrders ?? 0)}`}
          hint="Retiros · envíos. Lo que no informa el proveedor queda sin dato."
        />
        <Kpi
          label="IVA / internos"
          value={formatUSD(k.taxesUsd ?? data.ops?.kpis.taxesUsd ?? 0)}
          hint={`Percepciones ${formatUSD(k.perceptionsUsd ?? data.ops?.kpis.perceptionsUsd ?? 0)}`}
        />
        <Kpi
          label="Medios de pago"
          value={qty(k.uniquePayments ?? data.ops?.kpis.uniquePayments ?? 0)}
          hint={`${qty(k.uniquePayments ?? data.ops?.kpis.uniquePayments ?? 0)} medios · ${qty(k.uniqueAddresses ?? data.ops?.kpis.uniqueAddresses ?? 0)} domicilios (después de unificar)`}
        />
      </div>

      {monthDays.some((d) => d.spendUsd > 0) && (
        <Card
          title="En qué momento del mes se compra"
          hint={`Suma de todos los meses ${periodPhrase(days)}. Día 1 a 31, hora de Argentina.`}
        >
          <MonthDayChart data={monthDays} />
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[
              { label: "Días 1–10", row: start },
              { label: "Días 11–20", row: mid },
              { label: "Días 21–31", row: end },
            ].map((b) => (
              <div key={b.label} className="bg-surface-950 border border-surface-800 rounded-lg px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-surface-500">{b.label}</p>
                <p className="text-sm font-semibold text-white tabular-nums mt-0.5">{formatUSD(b.row.spend)}</p>
                <p className="text-[11px] text-surface-500">
                  {qty(b.row.orders)} ped. · {pct(bandTotal ? (b.row.spend / bandTotal) * 100 : 0)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {data.concentration.providers.top1 >= 60 && (
        <div className="flex items-start gap-2 border border-amber-500/30 bg-amber-500/10 rounded-xl px-4 py-3 text-xs text-amber-100">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          El {pct(data.concentration.providers.top1)} de lo comprado sale de {data.byProvider[0]?.label ?? "un solo distribuidor"}. Los cinco más grandes cubren el {pct(data.concentration.providers.top5)}.
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-3" data-tour="stats-spend">
        <Card title="Evolución mensual" className="lg:col-span-2">
          <SpendAreaChart data={data.byMonth} />
        </Card>
        <Card title="Canal">
          <ChannelPie data={data.channelMix} />
          <ul className="text-[11px] text-surface-400 space-y-1 mt-1">
            {data.channelMix.map((c) => (
              <li key={c.channel} className="flex justify-between">
                <span>{c.channel === "OFFLINE" ? "Offline (Nodo)" : "Portal"}</span>
                <span className="tabular-nums text-surface-200">
                  {formatUSD(c.spendUsd)} · {c.orders} ped. · {pct(c.share)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <Card title="Por día de la semana">
          <WeekdayBars data={data.byWeekday} />
        </Card>
        <Card
          title="De quién dependés"
          hint="Qué parte de la plata se va a uno solo o a unos pocos. Si el más comprado se lleva más de la mitad, el local queda muy atado."
        >
          <div className="grid grid-cols-2 gap-3 text-xs">
            <ConcBlock
              title="Distribuidores"
              plural="distribuidores"
              values={data.concentration.providers}
              top={data.byProvider[0]}
              onTop={() => data.byProvider[0] && onOpen("provider", data.byProvider[0])}
            />
            <ConcBlock
              title="Marcas"
              plural="marcas"
              values={data.concentration.brands}
              top={data.byBrand[0]}
              onTop={() => data.byBrand[0] && onOpen("brand", data.byBrand[0])}
            />
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-3" data-tour="stats-providers">
        <MiniRank title="Top distribuidores" rows={data.byProvider} onPick={(r) => onOpen("provider", r)} />
        <MiniRank title="Top marcas" rows={data.byBrand} onPick={(r) => onOpen("brand", r)} />
        <MiniRank title="Top categorías" rows={data.byCategory} onPick={(r) => onOpen("category", r)} />
      </div>

      <Card title="Pedidos recientes de este local">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-surface-500">
              <tr className="border-b border-surface-800">
                <th className="text-left font-medium py-2">Fecha</th>
                <th className="text-left font-medium py-2">Distribuidor</th>
                <th className="text-left font-medium py-2">Canal</th>
                <th className="text-right font-medium py-2">SKUs</th>
                <th className="text-right font-medium py-2">Unid.</th>
                <th className="text-right font-medium py-2">Importe</th>
              </tr>
            </thead>
            <tbody>
              {data.recentOrders.map((o) => (
                <tr key={o.id} className="border-b border-surface-800/60">
                  <td className="py-1.5 text-surface-400">{when(o.createdAt)}</td>
                  <td className="py-1.5">
                    <ProviderBadge provider={o.provider} label={o.providerName} size="sm" />
                  </td>
                  <td className="py-1.5">
                    <span className={o.channel === "OFFLINE" ? "text-amber-300" : "text-violet-300"}>
                      {o.channel === "OFFLINE" ? "Offline" : "Portal"}
                    </span>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{o.skus}</td>
                  <td className="py-1.5 text-right tabular-nums">{o.units}</td>
                  <td className="py-1.5 text-right tabular-nums text-white">{formatUSD(o.spendUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Link href="/pedidos" className="inline-block mt-3 text-[11px] text-brand-400 hover:text-brand-300">
          Ver todos los pedidos →
        </Link>
      </Card>
    </div>
  );
}

function RankDetail({
  title,
  hint,
  rows,
  extra,
  onRow,
  color,
}: {
  title: string;
  hint?: string;
  rows: PurchaseRankRow[];
  extra?: (row: PurchaseRankRow) => string;
  onRow?: (row: PurchaseRankRow) => void;
  color: string;
}) {
  return (
    <Card title={title} hint={hint}>
      <RankBarChart data={rows} color={color} />
      <div className="overflow-x-auto mt-3">
        <table className="w-full text-xs">
          <thead className="text-surface-500">
            <tr className="border-b border-surface-800">
              <th className="text-left font-medium py-2">Nombre</th>
              <th className="text-right font-medium py-2">Share</th>
              <th className="text-right font-medium py-2">Unid.</th>
              <th className="text-right font-medium py-2">Pedidos</th>
              <th className="text-right font-medium py-2">Comprado</th>
              <th className="text-right font-medium py-2">Última</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.key}
                onClick={() => onRow?.(row)}
                className={`border-b border-surface-800/60 ${onRow ? "cursor-pointer hover:bg-surface-800/40" : ""}`}
              >
                <td className="py-1.5 text-surface-200">
                  {row.label}
                  {extra ? <span className="block text-[10px] text-surface-500">{extra(row)}</span> : null}
                </td>
                <td className="py-1.5 text-right tabular-nums text-surface-400">{pct(row.share)}</td>
                <td className="py-1.5 text-right tabular-nums">{qty(row.units)}</td>
                <td className="py-1.5 text-right tabular-nums">{row.orders}</td>
                <td className="py-1.5 text-right tabular-nums text-white">{formatUSD(row.spendUsd)}</td>
                <td className="py-1.5 text-right text-surface-500">{when(row.lastBoughtAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {onRow && <p className="text-[10px] text-surface-600 mt-2">Clic en una fila para ver cuánto se gastó, en qué período y los productos.</p>}
    </Card>
  );
}

function FocusHero({
  focus,
  rank,
  data,
  days,
  products,
}: {
  focus: NonNullable<Focus>;
  rank: PurchaseRankRow;
  data: PurchaseInsights;
  days: number;
  products: PurchaseProductRow[];
}) {
  const kindLabel = focus.kind === "brand" ? "Marca" : focus.kind === "category" ? "Categoría" : "Distribuidor";
  const delta = rank.spendDeltaPercent;
  const up = delta != null && delta > 0;
  const down = delta != null && delta < 0;
  const uniqueSkus = rank.uniqueSkus ?? new Set(products.map((p) => `${p.provider}:${p.sku}`)).size;
  const providerRow = focus.kind === "provider" ? data.byProvider.find((p) => p.key === focus.key) : null;
  const brandDist = focus.kind === "brand" ? data.brandProviders.filter((r) => r.brand === focus.key) : [];
  const providerBrands = focus.kind === "provider" ? data.brandProviders.filter((r) => r.provider === focus.key) : [];
  const ship = focus.kind === "provider" ? data.ops?.shippingByProvider.find((p) => p.provider === focus.key) : null;
  const drops = products.filter((p) => p.deltaPercent != null && p.deltaPercent < 0);
  const monthRows = (rank.byMonth ?? []).map((m) => ({
    label: m.label,
    spendUsd: m.spendUsd,
    online: m.online ?? m.spendUsd,
    offline: m.offline ?? 0,
  }));
  const weekday = rank.byWeekday ?? [];
  const cats = [...new Map(products.map((p) => [p.category, { label: p.category, spendUsd: 0, qty: 0 }])).values()];
  for (const p of products) {
    const row = cats.find((c) => c.label === p.category);
    if (row) {
      row.spendUsd += p.spendUsd;
      row.qty += p.qty;
    }
  }
  cats.sort((a, b) => b.spendUsd - a.spendUsd);

  return (
    <div className="flex flex-col gap-3">
      <Card
        title={`${kindLabel}: ${rank.label}`}
        hint={`Estadísticas ${periodPhrase(days)} de este local. No se mezclan otros comercios.`}
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi
            label="Gastado"
            value={formatUSD(rank.spendUsd)}
            hint={`${pct(rank.share)} de todo lo comprado en el período`}
            trend={up ? "up" : down ? "down" : undefined}
          />
          <Kpi
            label="Vs período anterior"
            value={delta == null ? "—" : `${up ? "+" : ""}${pct(delta)}`}
            hint={rank.previousSpendUsd != null ? `Antes ${formatUSD(rank.previousSpendUsd)}` : "Sin recorte anterior comparable"}
            trend={up ? "up" : down ? "down" : undefined}
          />
          <Kpi label="Pedidos" value={qty(rank.orders)} hint={`Ticket ${formatUSD(rank.avgTicketUsd ?? 0)}`} />
          <Kpi
            label="Unidades"
            value={qty(rank.units)}
            hint={`${rank.avgUnitsPerOrder ?? 0} por pedido · ${qty(uniqueSkus)} SKUs`}
          />
          <Kpi label="Primera compra" value={when(rank.firstBoughtAt ?? rank.lastBoughtAt)} hint="En este recorte" />
          <Kpi label="Última compra" value={when(rank.lastBoughtAt)} hint={`${pct(rank.repeatSkuShare ?? 0)} de SKUs se recompraron`} />
          <Kpi
            label="Portal"
            value={formatUSD(rank.onlineSpendUsd ?? 0)}
            hint={`Offline ${formatUSD(rank.offlineSpendUsd ?? 0)}`}
          />
          {focus.kind === "provider" && (
            <Kpi
              label="Marcas distintas"
              value={qty(rank.uniqueBrands ?? providerBrands.length)}
              hint={`${qty(rank.uniqueCategories ?? 0)} categorías`}
            />
          )}
          {focus.kind === "brand" && (
            <Kpi
              label="Distribuidores"
              value={qty(rank.uniqueProviders ?? brandDist.length)}
              hint={`${qty(rank.uniqueCategories ?? 0)} categorías`}
            />
          )}
          {focus.kind === "category" && (
            <Kpi
              label="Marcas en esta categoría"
              value={qty(rank.uniqueBrands ?? 0)}
              hint={`${qty(rank.uniqueProviders ?? 0)} distribuidores`}
            />
          )}
          {providerRow && (
            <Kpi
              label="Catálogo de tu cuenta"
              value={qty(providerRow.catalogSkus)}
              hint={`${qty(providerRow.catalogInStock)} con stock`}
            />
          )}
          {ship && (ship.shippingUsd > 0 || ship.shippingArs > 0) && (
            <Kpi
              label="Flete de este distribuidor"
              value={formatFreight(ship.shippingUsd, ship.shippingArs)}
              hint={`${qty(ship.orders)} pedidos de este proveedor`}
            />
          )}
          {drops.length > 0 && (
            <Kpi
              label="Bajaron de precio"
              value={qty(drops.length)}
              hint="SKUs más baratos ahora que la última compra"
            />
          )}
        </div>
      </Card>
      <div className="grid lg:grid-cols-2 gap-3">
        {monthRows.length > 0 && (
          <Card title="Mes a mes" hint="Solo este recorte, no el local entero.">
            <SpendAreaChart data={monthRows} />
          </Card>
        )}
        {weekday.some((d) => d.spendUsd > 0) && (
          <Card title="Por día de la semana" hint="En qué días le comprás a este recorte.">
            <WeekdayBars data={weekday} />
          </Card>
        )}
      </div>
      {brandDist.length > 0 && (
        <Card title="Dónde compraste esta marca">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-surface-500">
                <tr className="border-b border-surface-800">
                  <th className="text-left font-medium py-2">Distribuidor</th>
                  <th className="text-right font-medium py-2">Unidades</th>
                  <th className="text-right font-medium py-2">Comprado</th>
                  <th className="text-right font-medium py-2">Share</th>
                </tr>
              </thead>
              <tbody>
                {brandDist.map((row) => (
                  <tr key={row.provider} className="border-b border-surface-800/60">
                    <td className="py-1.5">
                      <ProviderBadge provider={row.provider} size="sm" />
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{qty(row.units)}</td>
                    <td className="py-1.5 text-right tabular-nums text-white">{formatUSD(row.spendUsd)}</td>
                    <td className="py-1.5 text-right tabular-nums text-surface-400">
                      {pct(rank.spendUsd ? (row.spendUsd / rank.spendUsd) * 100 : 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {providerBrands.length > 0 && (
        <Card title="Marcas que le compraste a este distribuidor">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-surface-500">
                <tr className="border-b border-surface-800">
                  <th className="text-left font-medium py-2">Marca</th>
                  <th className="text-right font-medium py-2">Unidades</th>
                  <th className="text-right font-medium py-2">Comprado</th>
                  <th className="text-right font-medium py-2">Share</th>
                </tr>
              </thead>
              <tbody>
                {providerBrands.slice(0, 20).map((row) => (
                  <tr key={row.brand} className="border-b border-surface-800/60">
                    <td className="py-1.5 text-surface-200">{row.brand}</td>
                    <td className="py-1.5 text-right tabular-nums">{qty(row.units)}</td>
                    <td className="py-1.5 text-right tabular-nums text-white">{formatUSD(row.spendUsd)}</td>
                    <td className="py-1.5 text-right tabular-nums text-surface-400">
                      {pct(rank.spendUsd ? (row.spendUsd / rank.spendUsd) * 100 : 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {cats.length > 1 && (
        <Card title="Categorías de este recorte">
          <RankBarChart data={cats.slice(0, 12)} color="#34d399" />
        </Card>
      )}
    </div>
  );
}

function ProductsPanel({
  products,
  focus,
  rank,
  data,
  days,
  q,
  sort,
  selected,
  onClearFocus,
  onQuery,
  onSort,
  onSelect,
  onExport,
}: {
  products: PurchaseProductRow[];
  focus: Focus;
  rank: PurchaseRankRow | null;
  data: PurchaseInsights;
  days: number;
  q: string;
  sort: ProductSort;
  selected: PurchaseProductRow | null;
  onClearFocus: () => void;
  onQuery: (v: string) => void;
  onSort: (v: ProductSort) => void;
  onSelect: (p: PurchaseProductRow | null) => void;
  onExport: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        {focus && (
          <button
            onClick={onClearFocus}
            className="flex items-center gap-1 text-[11px] bg-brand-600/20 text-brand-200 border border-brand-500/30 rounded-full px-2.5 py-1"
          >
            {focus.kind === "brand" ? "Marca" : focus.kind === "category" ? "Categoría" : "Distribuidor"}: {focus.label}
            <X className="w-3 h-3" />
          </button>
        )}
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-surface-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Buscar producto, SKU, marca…"
            className="w-full bg-surface-900 border border-surface-800 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder:text-surface-600"
          />
        </div>
        <button
          onClick={onExport}
          className="flex items-center justify-center gap-1.5 text-xs border border-surface-700 hover:border-surface-500 text-surface-300 rounded-lg px-3 py-2"
        >
          <Download className="w-3.5 h-3.5" />
          CSV
        </button>
      </div>

      {focus && rank && <FocusHero focus={focus} rank={rank} data={data} days={days} products={products} />}

      <div className="grid lg:grid-cols-[1fr_280px] gap-3">
        <Card title={`${qty(products.length)} productos de este local`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-surface-500">
                <tr className="border-b border-surface-800">
                  <SortTh active={sort === "name"} onClick={() => onSort("name")}>
                    Producto
                  </SortTh>
                  <th className="text-left font-medium py-2">Marca</th>
                  <th className="text-left font-medium py-2">Dist.</th>
                  <SortTh active={sort === "qty"} onClick={() => onSort("qty")} right>
                    Unid.
                  </SortTh>
                  <SortTh active={sort === "orders"} onClick={() => onSort("orders")} right>
                    Ped.
                  </SortTh>
                  <SortTh active={sort === "spendUsd"} onClick={() => onSort("spendUsd")} right>
                    Comprado
                  </SortTh>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr
                    key={`${p.provider}-${p.sku}`}
                    onClick={() => onSelect(p)}
                    className={`border-b border-surface-800/60 cursor-pointer hover:bg-surface-800/40 ${
                      selected?.sku === p.sku && selected?.provider === p.provider ? "bg-brand-600/10" : ""
                    }`}
                  >
                    <td className="py-1.5 pr-2">
                      <p className="text-surface-100 line-clamp-2">{p.name}</p>
                      <p className="text-[10px] text-surface-500">{p.sku}</p>
                    </td>
                    <td className="py-1.5 text-surface-400">{p.brand}</td>
                    <td className="py-1.5">
                      <ProviderBadge provider={p.provider} size="sm" />
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{qty(p.qty)}</td>
                    <td className="py-1.5 text-right tabular-nums">{p.orders}</td>
                    <td className="py-1.5 text-right tabular-nums text-white">{formatUSD(p.spendUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Detalle">
          {!selected && (
            <p className="text-xs text-surface-500 py-8 text-center">Elegí un producto para ver el detalle.</p>
          )}
          {selected && (
            <div className="flex flex-col gap-3 text-xs">
              {selected.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={proxyImg(selected.imageUrl)}
                  alt=""
                  className="w-full h-32 object-contain bg-surface-950 rounded-lg border border-surface-800"
                />
              )}
              <div>
                <p className="text-sm text-white font-medium leading-snug">{selected.name}</p>
                <p className="text-surface-500 mt-0.5">{selected.sku}</p>
              </div>
              <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5">
                <Dt>Marca</Dt>
                <Dd>{selected.brand}</Dd>
                <Dt>Categoría</Dt>
                <Dd>{selected.category}</Dd>
                <Dt>Subcategoría</Dt>
                <Dd>{selected.subcategory}</Dd>
                <Dt>Distribuidor</Dt>
                <Dd>{selected.providerName}</Dd>
                <Dt>Unidades</Dt>
                <Dd>{qty(selected.qty)}</Dd>
                <Dt>Pedidos</Dt>
                <Dd>{selected.orders}</Dd>
                <Dt>Comprado</Dt>
                <Dd>{formatUSD(selected.spendUsd)}</Dd>
                <Dt>Último pago</Dt>
                <Dd>{formatUSD(selected.lastPaidUsd)}</Dd>
                <Dt>Precio actual</Dt>
                <Dd>
                  {selected.currentUsd == null ? "—" : formatUSD(selected.currentUsd)}
                  {selected.deltaPercent != null && (
                    <span className={selected.deltaPercent > 0 ? " text-red-400" : selected.deltaPercent < 0 ? " text-emerald-400" : ""}>
                      {" "}
                      ({selected.deltaPercent > 0 ? "+" : ""}
                      {pct(selected.deltaPercent)})
                    </span>
                  )}
                </Dd>
                <Dt>Stock hoy</Dt>
                <Dd>{selected.stock == null ? "—" : qty(selected.stock)}</Dd>
                <Dt>Última compra</Dt>
                <Dd>{when(selected.lastBoughtAt)}</Dd>
              </dl>
              <Link
                href={`/product/${selected.provider}/${encodeURIComponent(selected.sku)}`}
                className="text-center text-[11px] font-medium bg-brand-600 hover:bg-brand-500 text-white rounded-lg py-2"
              >
                Abrir ficha
              </Link>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function SortTh({
  children,
  active,
  onClick,
  right,
}: {
  children: ReactNode;
  active: boolean;
  onClick: () => void;
  right?: boolean;
}) {
  return (
    <th className={`${right ? "text-right" : "text-left"} font-medium py-2`}>
      <button onClick={onClick} className={`inline-flex items-center gap-1 ${active ? "text-white" : ""}`}>
        {children}
        <ArrowUpDown className="w-3 h-3" />
      </button>
    </th>
  );
}

function Card({
  title,
  hint,
  children,
  className = "",
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`bg-surface-900 border border-surface-800 rounded-xl p-4 ${className}`}>
      <h3 className="text-xs font-semibold text-white mb-1">{title}</h3>
      {hint && <p className="text-[11px] text-surface-500 mb-3">{hint}</p>}
      {children}
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  trend,
}: {
  label: string;
  value: string;
  hint?: string;
  trend?: "up" | "down";
}) {
  return (
    <div className="bg-surface-900 border border-surface-800 rounded-xl p-3">
      <p className="text-[10px] uppercase tracking-wider text-surface-500">{label}</p>
      <p className="text-lg font-semibold text-white tabular-nums mt-0.5 flex items-center gap-1">
        {value}
        {trend === "up" && <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />}
        {trend === "down" && <TrendingDown className="w-3.5 h-3.5 text-red-400" />}
      </p>
      {hint && <p className="text-[11px] text-surface-500 mt-0.5">{hint}</p>}
    </div>
  );
}

function ConcBlock({
  title,
  plural,
  values,
  top,
  onTop,
}: {
  title: string;
  plural: string;
  values: { top1: number; top5: number; top10: number };
  top?: PurchaseRankRow;
  onTop?: () => void;
}) {
  const rows: { label: string; value: number; sub?: string; onClick?: () => void }[] = [
    {
      label: top ? `Más comprado: ${top.label}` : "El más comprado",
      value: values.top1,
      sub: `${pct(values.top1)} de todo lo gastado`,
      onClick: onTop,
    },
    {
      label: `Los 5 ${plural} más grandes`,
      value: values.top5,
      sub: "juntos, del total comprado",
    },
    {
      label: `Los 10 ${plural} más grandes`,
      value: values.top10,
      sub: "juntos, del total comprado",
    },
  ];
  return (
    <div>
      <p className="text-surface-400 mb-2">{title}</p>
      {rows.map((row) => (
        <div key={row.label} className="mb-2.5">
          <div className="flex justify-between gap-2 text-surface-300 mb-0.5">
            {row.onClick ? (
              <button type="button" onClick={row.onClick} className="text-left hover:text-white truncate">
                {row.label}
              </button>
            ) : (
              <span className="truncate">{row.label}</span>
            )}
            <span className="tabular-nums flex-shrink-0">{pct(row.value)}</span>
          </div>
          <div className="h-1.5 bg-surface-800 rounded-full overflow-hidden">
            <div className="h-full bg-brand-500 rounded-full" style={{ width: `${Math.min(100, row.value)}%` }} />
          </div>
          {row.sub && <p className="text-[10px] text-surface-600 mt-0.5">{row.sub}</p>}
        </div>
      ))}
    </div>
  );
}

function MiniRank({
  title,
  rows,
  onPick,
}: {
  title: string;
  rows: PurchaseRankRow[];
  onPick: (row: PurchaseRankRow) => void;
}) {
  return (
    <Card title={title}>
      <ul className="flex flex-col gap-1.5">
        {rows.slice(0, 6).map((row, i) => (
          <li key={row.key}>
            <button
              onClick={() => onPick(row)}
              className="w-full flex items-center gap-2 text-left text-xs hover:bg-surface-800/50 rounded-lg px-1 py-1"
            >
              <span className="text-surface-600 w-4 tabular-nums">{i + 1}</span>
              <span className="flex-1 text-surface-200 truncate">{row.label}</span>
              <span className="tabular-nums text-surface-400">{pct(row.share)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Dt({ children }: { children: ReactNode }) {
  return <dt className="text-surface-500">{children}</dt>;
}

function Dd({ children }: { children: ReactNode }) {
  return <dd className="text-surface-200 text-right">{children}</dd>;
}

function EmptyOps({ text }: { text: string }) {
  return <p className="text-xs text-surface-500 py-6 text-center">{text}</p>;
}

function EnviosPanel({ data, onReload }: { data: PurchaseInsights; onReload: () => void }) {
  const ops = data.ops;
  if (!ops) return <EmptyOps text="El tablero todavía no trajo el detalle de envíos." />;
  const k = ops.kpis;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[11px] text-surface-500 leading-relaxed">
        New Bytes cotiza el envío en pesos y acá se muestra en pesos: no se convierte a dólares.
        Elit/Invid/Air solo suman flete en USD si el pedido guardó el costo. No se estima restando IVA.
      </p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Pedidos con envío" value={qty(k.shippingOrders)} hint={`${pct(k.shippingOrders && data.kpis.orders ? (k.shippingOrders / data.kpis.orders) * 100 : 0)} del período`} />
        <Kpi
          label="Flete en pesos"
          value={pesos(k.shippingArs ?? 0)}
          hint={k.avgShippingArs ? `Promedio ${pesos(k.avgShippingArs)} · cotización New Bytes` : "Ningún pedido guardó cotización en pesos"}
        />
        <Kpi
          label="Flete en dólares"
          value={formatUSD(k.shippingUsd ?? 0)}
          hint={k.avgShippingUsd ? `Promedio ${formatUSD(k.avgShippingUsd)} · shippingCost del pedido` : "Elit/Invid casi no guardan el flete"}
        />
        <Kpi label="Retiros" value={qty(k.pickupOrders)} hint={`${qty(k.unknownFulfillment)} sin dato de entrega`} />
        {k.dropShippingOrders > 0 && <Kpi label="Dropshipping" value={qty(k.dropShippingOrders)} hint="Marca blanca / envío al cliente final" />}
      </div>
      <div className="grid lg:grid-cols-3 gap-3">
        <Card title="Cómo salen los pedidos" className="lg:col-span-1">
          <MixPie
            data={ops.fulfillmentMix.map((r) => ({ name: r.label, value: r.orders, share: r.share }))}
            colors={["#f59e0b", "#22d3ee", "#71717a"]}
          />
          <ul className="text-[11px] text-surface-400 space-y-1 mt-1">
            {ops.fulfillmentMix.map((r) => (
              <li key={r.key} className="flex justify-between">
                <span>{r.label}</span>
                <span className="tabular-nums text-surface-200">{r.orders} · {pct(r.share)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Flete por mes" className="lg:col-span-2" hint="Suma de costos que el pedido trajo guardados, en la moneda original. No se convierte ni se estima con el IVA.">
          <ShippingMonthChart data={ops.shippingByMonth} />
        </Card>
      </div>
      <div className="grid lg:grid-cols-2 gap-3">
        <Card title="Modos de entrega">
          {ops.byDelivery.length === 0 ? <EmptyOps text="Ningún pedido guardó etiqueta de entrega." /> : (
            <UnifyNamedTable
              kind="DELIVERY"
              rows={ops.byDelivery}
              suggestions={ops.suggestions}
              extraHeader="Flete"
              extra={(r) => formatFreight(r.extraUsd ?? 0, r.extraArs ?? 0)}
              onReload={onReload}
            />
          )}
        </Card>
        <Card title="Flete por distribuidor">
          {ops.shippingByProvider.every((p) => (p.shippingUsd ?? 0) === 0 && (p.shippingArs ?? 0) === 0) ? (
            <EmptyOps text="Ningún distribuidor informó costo de envío en este período." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-surface-500">
                  <tr className="border-b border-surface-800">
                    <th className="text-left font-medium py-2">Distribuidor</th>
                    <th className="text-right font-medium py-2">Pedidos</th>
                    <th className="text-right font-medium py-2">Flete USD</th>
                    <th className="text-right font-medium py-2">Flete ARS</th>
                  </tr>
                </thead>
                <tbody>
                  {ops.shippingByProvider.map((row) => (
                    <tr key={row.provider} className="border-b border-surface-800/60">
                      <td className="py-1.5"><ProviderBadge provider={row.provider} label={row.label} size="sm" /></td>
                      <td className="py-1.5 text-right tabular-nums">{row.orders}</td>
                      <td className="py-1.5 text-right tabular-nums text-white">{row.shippingUsd > 0 ? formatUSD(row.shippingUsd) : "—"}</td>
                      <td className="py-1.5 text-right tabular-nums text-white">{row.shippingArs > 0 ? pesos(row.shippingArs) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function PagosPanel({ data, onReload }: { data: PurchaseInsights; onReload: () => void }) {
  const ops = data.ops;
  if (!ops) return <EmptyOps text="El tablero todavía no trajo el detalle de pagos." />;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Medios distintos" value={qty(ops.kpis.uniquePayments)} hint="Después de unificar las que son la misma forma de pago" />
        <Kpi label="IVA / internos" value={formatUSD(ops.kpis.taxesUsd)} hint="Campo impuestos del pedido" />
        <Kpi label="Percepciones" value={formatUSD(ops.kpis.perceptionsUsd)} hint="IIBB y percepciones informadas" />
        <Kpi label="Neto de ítems" value={formatUSD(ops.kpis.subtotalUsd)} hint="Subtotal guardado, sin flete" />
      </div>
      <div className="grid lg:grid-cols-2 gap-3">
        <Card title="Formas de pago" hint="Transferencia, cuenta corriente, efectivo, factura al cliente, etc.">
          {ops.byPayment.length === 0 ? <EmptyOps text="Ningún pedido guardó medio de pago." /> : (
            <>
              <RankBarChart data={ops.byPayment.map((r) => ({ label: r.label, spendUsd: r.spendUsd }))} color="#34d399" />
              <UnifyNamedTable kind="PAYMENT" rows={ops.byPayment} suggestions={ops.suggestions} onReload={onReload} />
            </>
          )}
        </Card>
        <Card title="Quién arma los pedidos" hint="Usuario de Nodo que confirmó el checkout en este local.">
          {ops.byBuyer.length === 0 ? <EmptyOps text="Los pedidos no trajeron autor." /> : <NamedTable rows={ops.byBuyer} />}
        </Card>
      </div>
      <Card title="A qué hora se confirman" hint="Hora de Argentina.">
        <WeekdayBars data={ops.byHour.filter((h) => h.orders > 0).map((h) => ({ label: h.label, spendUsd: h.spendUsd, orders: h.orders }))} />
      </Card>
      {(ops.kpis.customerSaleOrders > 0 || ops.kpis.withNotes > 0) && (
        <div className="grid grid-cols-2 gap-3">
          {ops.kpis.customerSaleOrders > 0 && <Kpi label="Factura al cliente" value={qty(ops.kpis.customerSaleOrders)} hint="Grupo Núcleo: venta a nombre del cliente final" />}
          {ops.kpis.withNotes > 0 && <Kpi label="Con notas" value={qty(ops.kpis.withNotes)} hint="Pedidos que llevaron comentario al vendedor" />}
        </div>
      )}
    </div>
  );
}

function DireccionesPanel({ data, onReload }: { data: PurchaseInsights; onReload: () => void }) {
  const ops = data.ops;
  if (!ops) return <EmptyOps text="El tablero todavía no trajo direcciones." />;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Kpi label="Direcciones usadas" value={qty(ops.kpis.uniqueAddresses)} hint="Domicilios reales de este local, después de unificar los que se escriben distinto" />
        <Kpi label="Sucursales / depósitos" value={qty(ops.byWarehouse.length)} hint="Air sucursal, Elit warehouse, retiro NB" />
        <Kpi label="Pedidos sin dirección" value={qty(Math.max(0, data.kpis.orders - ops.byAddress.reduce((s, r) => s + r.orders, 0)))} hint="Offline u órdenes que no guardaron domicilio" />
      </div>
      <Card title="Domicilios más usados" hint="Se arma con el snapshot de cada checkout. Unificá las que son la misma aunque Invid, New Bytes o Elit las hayan escrito distinto.">
        {ops.byAddress.length === 0 ? (
          <EmptyOps text="Todavía no hay domicilios guardados en los pedidos de este período." />
        ) : (
          <UnifyNamedTable
            kind="ADDRESS"
            rows={ops.byAddress}
            suggestions={ops.suggestions}
            extraHeader="Flete"
            extra={(r) => formatFreight(r.extraUsd ?? 0, r.extraArs ?? 0)}
            onReload={onReload}
          />
        )}
      </Card>
      {ops.byWarehouse.length > 0 && (
        <Card title="Sucursales y depósitos">
          <UnifyNamedTable kind="WAREHOUSE" rows={ops.byWarehouse} suggestions={ops.suggestions} onReload={onReload} />
        </Card>
      )}
    </div>
  );
}

function NamedTable({
  rows,
  extraHeader,
  extra,
}: {
  rows: (PurchaseRankRow & { extraUsd?: number; extraArs?: number })[];
  extraHeader?: string;
  extra?: (row: PurchaseRankRow & { extraUsd?: number; extraArs?: number }) => string;
}) {
  return (
    <div className="overflow-x-auto mt-2">
      <table className="w-full text-xs">
        <thead className="text-surface-500">
          <tr className="border-b border-surface-800">
            <th className="text-left font-medium py-2">Detalle</th>
            <th className="text-right font-medium py-2">Share</th>
            <th className="text-right font-medium py-2">Pedidos</th>
            <th className="text-right font-medium py-2">Importe</th>
            {extraHeader && <th className="text-right font-medium py-2">{extraHeader}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-surface-800/60">
              <td className="py-1.5 text-surface-200 pr-3">{row.label}</td>
              <td className="py-1.5 text-right tabular-nums text-surface-400">{pct(row.share)}</td>
              <td className="py-1.5 text-right tabular-nums">{row.orders}</td>
              <td className="py-1.5 text-right tabular-nums text-white">{formatUSD(row.spendUsd)}</td>
              {extraHeader && extra && (
                <td className="py-1.5 text-right tabular-nums text-amber-200">{extra(row)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
