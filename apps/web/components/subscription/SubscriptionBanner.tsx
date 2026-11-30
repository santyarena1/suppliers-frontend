"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, Lock, Sparkles, X } from "lucide-react";
import { trialDaysLeft, trialExpiredUnpaid, useSubscription } from "@/lib/subscription";
import WhatsAppButton from "@/components/WhatsAppButton";
import MercadoPagoButton from "@/components/subscription/MercadoPagoButton";

/** El aviso de la prueba se puede cerrar; vuelve al día siguiente. */
const TRIAL_DISMISS_KEY = "nodo.trialBanner.dismissedOn";

function today(): string {
  return new Date().toLocaleDateString("sv-SE");
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(TRIAL_DISMISS_KEY) === today();
  } catch {
    return false;
  }
}

/**
 * Aviso del plan para el comercio. En la prueba gratis, una línea discreta con
 * los días que quedan (se cierra por el día). Vencida o en gracia sigue
 * operando; con la cuenta suspendida el aviso es rojo y lleva a regularizar. No
 * se muestra en la misma pantalla de Plan y facturación.
 */
export default function SubscriptionBanner() {
  const pathname = usePathname();
  const { subscription } = useSubscription();
  const [trialDismissed, setTrialDismissed] = useState(true);

  useEffect(() => {
    setTrialDismissed(readDismissed());
  }, []);

  if (!subscription || pathname.startsWith("/suscripcion")) return null;

  const { status } = subscription;

  if (status === "TRIAL") {
    const days = trialDaysLeft(subscription);
    if (days == null || trialDismissed) return null;
    const left =
      days <= 0 ? "Tu prueba de Pro termina hoy" : days === 1 ? "Te queda 1 día de prueba de Pro" : `Te quedan ${days} días de prueba de Pro`;
    return (
      <div role="status" className="flex-shrink-0 border-b border-sky-500/20 bg-sky-500/5 px-4 sm:px-6 py-1.5">
        <div className="flex items-center gap-2 text-xs">
          <Sparkles className="h-3.5 w-3.5 flex-shrink-0 text-sky-300" />
          <p className="flex-1 text-surface-200">
            {left}.{" "}
            <Link href="/suscripcion" className="font-medium text-sky-300 hover:text-sky-200 underline-offset-2 hover:underline">
              Ver plan y cómo pagar
            </Link>
          </p>
          <button
            type="button"
            onClick={() => {
              try {
                window.localStorage.setItem(TRIAL_DISMISS_KEY, today());
              } catch {
                /* sin storage: se cierra hasta recargar */
              }
              setTrialDismissed(true);
            }}
            aria-label="Ocultar por hoy"
            title="Ocultar por hoy"
            className="rounded p-0.5 text-surface-400 hover:bg-surface-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (status !== "PAST_DUE" && status !== "GRACE_PERIOD" && status !== "SUSPENDED" && !(status === "CANCELLED" && subscription.access === "RESTRICTED")) {
    return null;
  }
  const restricted = subscription.access === "RESTRICTED";
  const trialOver = trialExpiredUnpaid(subscription);

  return (
    <div
      role="status"
      className={`flex-shrink-0 border-b px-4 sm:px-6 py-2.5 ${
        restricted ? "border-red-500/30 bg-red-500/10" : "border-amber-500/30 bg-amber-500/10"
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        {restricted ? <Lock className="w-4 h-4 text-red-300" /> : <AlertTriangle className="w-4 h-4 text-amber-300" />}
        <p className="text-sm text-white flex-1 min-w-[200px]">
          {restricted
            ? trialOver
              ? "Terminó tu prueba gratis y la cuenta quedó en pausa. Tus datos siguen intactos: pagá el plan para volver a operar."
              : "Tu cuenta está suspendida. Tus datos siguen intactos: coordiná el pago con NODO para volver a operar."
            : trialOver
              ? "Terminó tu prueba gratis de NODO Pro. Pagá el plan para seguir usándolo."
              : "Tu suscripción venció. Coordiná el pago con NODO para mantenerla activa."}
        </p>
        <MercadoPagoButton size="sm" label="Pagar" />
        <WhatsAppButton forPayment size="sm" label="Coordinar pago" />
        <Link
          href="/suscripcion"
          className={`inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
            restricted ? "bg-red-600 hover:bg-red-500" : "bg-amber-600 hover:bg-amber-500"
          }`}
        >
          Ver suscripción
        </Link>
      </div>
    </div>
  );
}
