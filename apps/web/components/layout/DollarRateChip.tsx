"use client";

import Link from "next/link";
import { DollarSign } from "lucide-react";
import { usePrefs } from "@/lib/prefs";

const ars = (n: number) => `$ ${Math.round(n).toLocaleString("es-AR")}`;

function hhmm(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("es-AR", { day: "numeric", month: "numeric" });
}

/**
 * Dólar oficial siempre a la vista (abajo del menú). Es el oficial del Banco Nación,
 * precio de venta, que publica dolarapi.com. Si el comercio pasa sus precios con otro
 * dólar (Configuración), se muestra también cuál y a cuánto.
 */
export default function DollarRateChip({ iconMode }: { iconMode: boolean }) {
  const { rates, currentRate, dollarType, dollarLabel } = usePrefs();
  const oficial = rates.find((r) => r.type === "oficial");
  if (!oficial) return null;
  const other = dollarType !== "oficial" && currentRate ? currentRate : null;
  const when = hhmm(oficial.fechaActualizacion);
  const title = `Dólar oficial del Banco Nación (venta): ${ars(oficial.venta)}. Compra: ${ars(oficial.compra)}.${
    when ? ` Actualizado ${when}.` : ""
  }${other ? ` Tus precios en pesos usan el dólar ${dollarLabel(other.type)}: ${ars(other.venta)}.` : ""} Fuente: dolarapi.com`;

  return (
    <Link
      href="/configuracion"
      title={title}
      className={`mb-2 flex items-center gap-2 rounded-md border border-surface-800 px-2 py-1.5 text-[11px] text-surface-300 transition-colors hover:border-surface-600 hover:text-white ${
        iconMode ? "justify-center px-1" : ""
      }`}
    >
      <DollarSign className="h-3.5 w-3.5 flex-shrink-0 text-emerald-400" />
      {iconMode ? (
        <span className="sr-only">Dólar oficial {ars(oficial.venta)}</span>
      ) : (
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-medium">Dólar oficial</span>
            <span className="font-mono tabular-nums text-white">{ars(oficial.venta)}</span>
          </span>
          <span className="block truncate text-[10px] text-surface-500">
            {other ? `Tus precios: ${dollarLabel(other.type)} ${ars(other.venta)}` : `Banco Nación, venta${when ? ` · ${when}` : ""}`}
          </span>
        </span>
      )}
    </Link>
  );
}
