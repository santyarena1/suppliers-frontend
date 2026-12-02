"use client";

import { MessageCircle, X } from "lucide-react";

export interface ProviderSeller {
  name: string;
  phone: string;
}

const LAST_KEY = "nodo-wa-seller";

function lastSeller(provider: string): string {
  try {
    return localStorage.getItem(`${LAST_KEY}:${provider}`) ?? "";
  } catch {
    return "";
  }
}

function rememberSeller(provider: string, phone: string) {
  try {
    localStorage.setItem(`${LAST_KEY}:${provider}`, phone);
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
}

function phoneLabel(phone: string) {
  const m = phone.match(/^549(11)(\d{4})(\d{4})$/);
  return m ? `+54 9 ${m[1]} ${m[2]}-${m[3]}` : `+${phone}`;
}

/** Elige a qué vendedor del distribuidor mandarle el pedido; abre WhatsApp con el mensaje listo. */
export default function WhatsAppSellerPicker({
  provider,
  providerName,
  text,
  sellers,
  onClose,
}: {
  provider: string;
  providerName: string;
  text: string;
  sellers: ProviderSeller[];
  onClose: () => void;
}) {
  const last = lastSeller(provider);
  const ordered = [...sellers].sort((a, b) => Number(b.phone === last) - Number(a.phone === last));
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`Mandar el pedido a ${providerName}`}>
      <div className="w-full max-w-sm rounded-2xl border border-surface-700 bg-surface-900 p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-1">
          <h2 className="text-base font-semibold text-white">Mandá el pedido a {providerName}</h2>
          <button type="button" onClick={onClose} className="text-surface-400 hover:text-white" aria-label="Cerrar">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-surface-300 mb-4">
          El pedido ya quedó guardado en Nodo. Elegí el vendedor: se abre WhatsApp con el mensaje listo para enviar.
        </p>
        <div className="flex flex-col gap-2">
          {ordered.map((s) => (
            <a
              key={s.phone}
              href={`https://wa.me/${s.phone}?text=${encodeURIComponent(text)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                rememberSeller(provider, s.phone);
                onClose();
              }}
              className="flex items-center gap-3 rounded-xl border border-surface-700 bg-surface-800 hover:bg-surface-700 px-3 py-2.5"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600/20 text-emerald-300 text-sm font-semibold">
                {s.name.slice(0, 1)}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-white">{s.name}</span>
                <span className="block text-xs text-surface-400">{phoneLabel(s.phone)}</span>
              </span>
              {s.phone === last && <span className="text-[11px] text-emerald-300">Último elegido</span>}
              <MessageCircle className="w-4 h-4 text-emerald-400" />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
