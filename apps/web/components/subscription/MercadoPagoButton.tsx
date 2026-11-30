"use client";

import { useState } from "react";
import { AlertCircle, CreditCard, Info, Loader2 } from "lucide-react";
import api from "@/lib/api";
import { NODO_MERCADOPAGO_URL } from "@/lib/contact";
import { useSubscription } from "@/lib/subscription";

type Checkout = { url: string; dynamic: boolean; amountUsd: number | null; amountArs: number | null; rate: number | null };

function apiError(err: unknown): { status: number | null; message: string | null } {
  const res = (err as { response?: { status?: number; data?: { message?: string } } })?.response;
  return { status: res?.status ?? null, message: res?.data?.message ?? null };
}

/**
 * Abre Mercado Pago con la cuota de hoy: NODO arma el cobro en el momento con el
 * precio vigente del plan, en pesos al dólar oficial del día.
 *
 * Si NODO no puede armarlo (sin credenciales cargadas, o Mercado Pago caído) se
 * abre el link fijo, que no trae el importe: en ese caso se muestra al lado
 * cuánto hay que pagar. Si el pedido lo rechaza NODO (sin permiso, nada para
 * pagar) se muestra el motivo y no se abre nada.
 */
export default function MercadoPagoButton({
  size = "md",
  label = "Pagar con Mercado Pago",
  onClick,
}: {
  size?: "sm" | "md";
  label?: string;
  onClick?: () => void;
}) {
  const { subscription } = useSubscription();
  const [busy, setBusy] = useState(false);
  const [generic, setGeneric] = useState<{ amountUsd: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sizing = size === "sm" ? "rounded-lg px-3 py-1.5 text-xs" : "rounded-xl px-4 py-2 text-sm";
  const knownAmount = subscription?.monthlyTotal ?? subscription?.price ?? null;

  async function pay(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    onClick?.();
    setError(null);
    // La pestaña se abre ya (con el clic), así el navegador no la bloquea.
    const tab = window.open("", "_blank");
    setBusy(true);
    let url: string | null = NODO_MERCADOPAGO_URL;
    let fixed: { amountUsd: number | null } | null = null;
    try {
      const res = await api.post<Checkout>("/my/subscription/mercadopago");
      if (res.data?.url) url = res.data.url;
      if (!res.data?.dynamic) fixed = { amountUsd: res.data?.amountUsd ?? knownAmount };
    } catch (err) {
      const { status, message } = apiError(err);
      if (status != null && status >= 400 && status < 500) {
        // NODO dijo que no: se explica y no se manda a pagar.
        url = null;
        setError(message || "No se pudo armar el pago. Escribinos por WhatsApp y lo coordinamos.");
      } else {
        // NODO o Mercado Pago no respondieron: link fijo, con el importe a la vista.
        fixed = { amountUsd: knownAmount };
      }
    } finally {
      setBusy(false);
    }
    setGeneric(fixed);
    if (!url) {
      tab?.close();
      return;
    }
    if (tab) tab.location.href = url;
    else window.location.href = url;
  }

  return (
    <span className="inline-flex flex-col items-start gap-1.5">
      <a
        href={NODO_MERCADOPAGO_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => void pay(e)}
        aria-busy={busy}
        className={`inline-flex items-center gap-1.5 bg-[#009ee3] font-semibold text-white hover:bg-[#0089c7] ${busy ? "opacity-80" : ""} ${sizing}`}
      >
        {busy ? <Loader2 className={`animate-spin ${size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"}`} /> : <CreditCard className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />} {label}
      </a>
      {generic && (
        <span role="status" className="inline-flex max-w-[34ch] items-start gap-1 text-left text-[11px] leading-snug text-amber-700 dark:text-amber-200">
          <Info className="mt-px h-3 w-3 flex-shrink-0" />
          {/* El link fijo es una suscripción de Mercado Pago (débito mensual) con su propio
              importe en pesos: el comercio no elige cuánto paga, así que no se le pide un monto. */}
          Se abre la suscripción mensual de NODO en Mercado Pago, con débito automático. El importe en pesos lo ves ahí antes de confirmar.
        </span>
      )}
      {error && (
        <span role="alert" className="inline-flex max-w-[34ch] items-start gap-1 text-left text-[11px] leading-snug text-red-300">
          <AlertCircle className="mt-px h-3 w-3 flex-shrink-0" />
          {error}
        </span>
      )}
    </span>
  );
}
