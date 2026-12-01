"use client";

import { PROVIDER_LABELS, cachedMyProviders, type Provider } from "@/lib/api";
import { useProviderDisplay } from "@/lib/providerDisplay";
import { PROVIDER_CHIP_COLOR } from "@/lib/providerColors";

export type ProviderBadgeVariant = "inline" | "stacked" | "logo-only";
export type ProviderBadgeSize = "sm" | "md" | "lg";

export function providerLabel(provider: string, override?: string): string {
  if (override?.trim()) return override.trim();
  const known = PROVIDER_LABELS[provider as Provider];
  if (known) return known;
  const cached = cachedMyProviders()?.find((p) => p.provider === provider)?.name;
  if (cached) return cached;
  // Proveedor por lista sin nombre a mano: "LIST_ACME_SRL" → "Acme Srl".
  // Local de venta: "LIST_RETAIL_THE_GAMER_SHOP" → "The Gamer Shop".
  const body = provider.startsWith("LIST_RETAIL_") ? provider.slice(12) : provider.startsWith("LIST_") ? provider.slice(5) : provider;
  return body
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** Es la tienda de otro comercio (Vender en NODO). */
export function isStorefrontProvider(provider: string): boolean {
  return Boolean(cachedMyProviders()?.find((p) => p.provider === provider)?.storefront);
}

const LOGO: Record<ProviderBadgeSize, string> = {
  sm: "w-4 h-4",
  md: "w-7 h-7",
  lg: "w-9 h-9",
};

const NAME: Record<ProviderBadgeSize, string> = {
  sm: "text-[11px] font-semibold leading-none",
  md: "text-sm font-semibold leading-tight",
  lg: "text-base font-semibold leading-tight",
};

type Props = {
  provider: string;
  label?: string;
  variant?: ProviderBadgeVariant;
  size?: ProviderBadgeSize;
  chip?: boolean;
  className?: string;
  nameClassName?: string;
};

/**
 * Logo + color del proveedor (config admin).
 * inline: logo + nombre a la derecha · stacked: logo arriba · logo-only: solo logo (o nombre si no hay)
 */
export default function ProviderBadge({
  provider,
  label,
  variant = "inline",
  size = "md",
  chip = false,
  className = "",
  nameClassName = "",
}: Props) {
  const display = useProviderDisplay();
  const logoUrl = display.logoUrl(provider);
  const customColor = display.textColor(provider);
  const fallbackClass = display.fallbackClass(provider);
  const name = providerLabel(provider, label);
  const chipClass = PROVIDER_CHIP_COLOR[provider] || "text-surface-300 bg-surface-800 border-surface-700";

  const nameStyle = customColor ? { color: customColor } : undefined;
  const nameCls = `${NAME[size]} truncate ${customColor ? "" : fallbackClass} ${nameClassName}`.trim();

  const logo = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt=""
      className={`${LOGO[size]} object-contain flex-shrink-0 rounded-[3px] bg-white ${
        size === "sm" ? "p-px" : "p-0.5"
      }`}
    />
  ) : null;

  const nameEl = (
    <span className={nameCls} style={nameStyle}>
      {name}
    </span>
  );

  if (variant === "stacked") {
    return (
      <span className={`flex flex-col items-center gap-1.5 text-center min-w-0 ${className}`} title={name}>
        {logo ?? (
          <span
            className={`${LOGO[size]} rounded-md border flex items-center justify-center text-[10px] font-bold ${chipClass}`}
            style={customColor ? { color: customColor } : undefined}
          >
            {name.slice(0, 2).toUpperCase()}
          </span>
        )}
        {nameEl}
      </span>
    );
  }

  if (variant === "logo-only") {
    return (
      <span
        className={`inline-flex items-center justify-center ${chip ? `rounded-md border px-1.5 py-1 ${chipClass}` : ""} ${className}`}
        title={name}
      >
        {logo ?? nameEl}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-2 min-w-0 ${
        size === "sm" ? "h-5" : ""
      } ${chip ? `rounded-md border px-2 py-1 ${chipClass}` : ""} ${className}`}
      title={isStorefrontProvider(provider) ? `${name} · local que vende en NODO` : name}
    >
      {logo}
      {nameEl}
      {isStorefrontProvider(provider) && (
        <span className="flex-shrink-0 rounded border border-emerald-500/40 bg-emerald-500/10 px-1 text-[9px] font-semibold uppercase tracking-wide leading-[14px] text-emerald-300">
          Local
        </span>
      )}
    </span>
  );
}
