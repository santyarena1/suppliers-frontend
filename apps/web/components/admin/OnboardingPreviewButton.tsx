"use client";

import { useState } from "react";
import { Loader2, PlayCircle } from "lucide-react";
import { onboardingApi } from "@/lib/api";
import { invalidateMyModules } from "@/lib/permissions";
import { getUser, saveSession, sessionFromToken } from "@/lib/auth";

/**
 * Superadmin: recorre el alta de un comercio nuevo desde cero (nombre, recorrido
 * con datos de ejemplo). Suelta Administración mientras dura; al terminar o con
 * «Salir del preview» vuelve a tu organización.
 */
export default function OnboardingPreviewButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    // Sin window.confirm: un diálogo del navegador traba la sesión. El aviso va en el título.
    setBusy(true);
    setError(null);
    try {
      const res = await onboardingApi.preview();
      invalidateMyModules();
      saveSession(res.data.token, sessionFromToken(res.data.token, getUser()?.username ?? ""));
      window.location.assign("/onboarding");
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || "No se pudo abrir el preview");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void start()}
        disabled={busy}
        title="Entrás como un comercio nuevo y hacés el alta y el recorrido. Al salir volvés a Administración."
        className="inline-flex items-center gap-1.5 rounded-lg border border-surface-700 px-3 py-1.5 text-xs text-surface-200 hover:bg-surface-800 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />}
        Probar el alta como comercio nuevo
      </button>
      {error && <span className="text-[11px] text-red-400">{error}</span>}
    </div>
  );
}
