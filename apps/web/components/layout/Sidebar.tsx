"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, LogOut, PanelLeft, PanelLeftClose, Plug, Sparkles, Workflow, X } from "lucide-react";
import { useSubscription } from "@/lib/subscription";
import { clearSession, getTenant, getUser, type UserRole } from "@/lib/auth";
import { useChatUnread } from "@/lib/chat-unread";
import { useCart } from "@/lib/cart";
import { invalidateMyModules, useMyModules, useMyPermissions } from "@/lib/permissions";
import { useSellerSession } from "@/lib/sale-price";
import { invalidateTgsEnabled, useTgsEnabled } from "@/lib/tgs";
import { useResults } from "@/lib/results";
import { type Provider } from "@/lib/api";
import { DOT_CLASS, providerDotTitle, providerDotTone } from "@/lib/providerDot";
import { useMyProviders } from "@/lib/myProviders";
import { useProviderStatuses } from "@/lib/providerStatus";
import ProviderBadge from "@/components/ProviderBadge";
import AddSupplierDialog from "@/components/list-import/AddSupplierDialog";
import CustomPlanModal from "@/components/custom/CustomPlanModal";
import { APP_VERSION, compareVersions, readSeenVersion } from "@/lib/changelog";
import { Plus as PlusIcon } from "lucide-react";
import {
  NAV_SECTIONS,
  type NavItemDef,
  type NavSectionId,
  findActiveNavId,
  isNavItemActive,
  visibleNavItems,
} from "@/lib/nav";
import NodoLogo from "../NodoLogo";
import DollarRateChip from "./DollarRateChip";
import NodoWordmark from "../NodoWordmark";

const COLLAPSED_KEY = "nodo.sidebar.collapsed";
const OPEN_SECTION_KEY = "nodo.sidebar.openSection";
const PROVIDERS_OPEN_KEY = "nodo.sidebar.providersOpen";
const SECTION_IDS = new Set<NavSectionId>(["providers", "portfolio", "brands", "system"]);

const ROLE_LABEL: Partial<Record<UserRole, { text: string; className: string }>> = {
  ROLE_ADMIN: { text: "Administrador", className: "text-brand-400" },
  ROLE_BRAND: { text: "Marca", className: "text-violet-400" },
};

function readOpenSection(): NavSectionId | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(OPEN_SECTION_KEY);
  if (raw && SECTION_IDS.has(raw as NavSectionId)) return raw as NavSectionId;
  return null;
}

function persistOpenSection(id: NavSectionId | null) {
  if (id) localStorage.setItem(OPEN_SECTION_KEY, id);
  else localStorage.removeItem(OPEN_SECTION_KEY);
}


interface Props {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export default function Sidebar({ mobileOpen, onCloseMobile }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const user = getUser();
  const tenant = getTenant();
  const { totalCount, byProvider } = useCart();
  const chatUnread = useChatUnread();
  const providerCount = Object.keys(byProvider).length;
  const myModules = useMyModules();
  const myPermissions = useMyPermissions();
  const sistemaTgs = useTgsEnabled();
  const { isSeller, sellerMode } = useSellerSession();
  const { clearResults } = useResults();
  const { providers: myProviders } = useMyProviders();
  const { statuses, loading: statusesLoading } = useProviderStatuses();
  const linkedProviders = useMemo(
    // Las tiendas de otros comercios (Vender en NODO) no son proveedores propios.
    // Los que fallaron o todavía no tienen precios también van: con punto ámbar, para revisarlos.
    () => myProviders.filter((p) => p.linked && !p.storefront && !p.platformHidden),
    [myProviders],
  );

  const [collapsed, setCollapsed] = useState(false);
  const [openSection, setOpenSection] = useState<NavSectionId | null>(null);
  const [providersOpen, setProvidersOpen] = useState(false);
  const [addSupplierOpen, setAddSupplierOpen] = useState(false);
  const wasOnProviders = useRef(false);

  useEffect(() => {
    setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
    setOpenSection(readOpenSection());
    setProvidersOpen(localStorage.getItem(PROVIDERS_OPEN_KEY) === "1");
  }, []);

  const onProvidersRoute = pathname === "/proveedores" || pathname.startsWith("/proveedores/");

  // Abrir solo al *entrar* al módulo; el chevron puede colapsarlo aunque sigas adentro.
  useEffect(() => {
    if (onProvidersRoute && !wasOnProviders.current) {
      setProvidersOpen(true);
      localStorage.setItem(PROVIDERS_OPEN_KEY, "1");
    }
    wasOnProviders.current = onProvidersRoute;
  }, [onProvidersRoute]);

  const items = useMemo(
    () =>
      visibleNavItems({
        role: user?.role ?? null,
        modules: myModules,
        tenantType: tenant?.type ?? null,
        tenantRole: tenant?.role ?? null,
        permissions: myPermissions,
        isSuperadmin: user?.role === "ROLE_ADMIN",
        sistemaTgs,
        seller: isSeller,
        sellerMode,
      }),
    [user?.role, myModules, myPermissions, tenant?.type, tenant?.role, sistemaTgs, isSeller, sellerMode],
  );

  const pinned = items.filter((item) => !item.section);
  const activeId = findActiveNavId(items, pathname);
  const activeItem = items.find((item) => item.id === activeId);

  useEffect(() => {
    if (!activeItem?.section) return;
    setOpenSection((prev) => {
      if (prev === activeItem.section) return prev;
      persistOpenSection(activeItem.section!);
      return activeItem.section!;
    });
  }, [activeItem?.section]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      return next;
    });
  }

  function toggleSection(id: NavSectionId) {
    setOpenSection((prev) => {
      const next = prev === id ? null : id;
      persistOpenSection(next);
      return next;
    });
  }

  function toggleProvidersOpen() {
    setProvidersOpen((prev) => {
      const next = !prev;
      localStorage.setItem(PROVIDERS_OPEN_KEY, next ? "1" : "0");
      return next;
    });
  }

  function logout() {
    invalidateMyModules();
    invalidateTgsEnabled();
    clearSession();
    window.location.assign("/login");
  }

  const roleMeta = user?.role ? ROLE_LABEL[user.role] : undefined;
  const providersExpanded = providersOpen;

  function renderLink(item: NavItemDef, opts?: { collapsed?: boolean }) {
    if (item.id === "providers" && !opts?.collapsed) {
      return renderProvidersDropdown(item);
    }

    const Icon = item.icon;
    const active = item.id === activeId;
    const badge =
      item.badge === "cart" && totalCount > 0
        ? totalCount
        : item.badge === "chat" && chatUnread > 0
          ? chatUnread
          : undefined;
    const sublabel = item.sublabel === "providers" && providerCount > 0 && badge == null
      ? `${providerCount} prov.`
      : undefined;

    function onNavClick(e: React.MouseEvent<HTMLAnchorElement>) {
      onCloseMobile();
      if (item.id === "search" && pathname.startsWith("/search")) {
        e.preventDefault();
        clearResults();
        router.push("/search");
      }
    }

    return (
      <Link
        key={item.id}
        href={item.href}
        title={opts?.collapsed ? item.label : undefined}
        onClick={onNavClick}
        data-tour={
          item.id === "cart"
            ? "nav-cart"
            : item.href === "/pedidos"
              ? "nav-pedidos"
              : item.href === "/equipo"
                ? "nav-equipo"
                : item.href === "/proveedores"
                  ? "nav-proveedores"
                  : undefined
        }
        className={`flex items-center gap-2.5 rounded-md text-sm transition-all relative ${
          opts?.collapsed ? "justify-center px-2 py-2" : "px-3 py-2"
        } ${
          active
            ? "bg-brand-600/15 text-brand-400 font-medium"
            : "text-surface-400 hover:text-surface-100 hover:bg-surface-800"
        }`}
      >
        <Icon className={`w-4 h-4 flex-shrink-0 ${active ? "text-brand-400" : ""}`} />
        {!opts?.collapsed && (
          <>
            <span className="flex-1 truncate">{item.label}</span>
            {badge != null && (
              <span className="bg-brand-600 text-white text-[10px] font-bold rounded-full min-w-[1.25rem] h-5 px-1.5 flex items-center justify-center">
                {badge}
              </span>
            )}
            {sublabel && <span className="text-[10px] text-surface-500">{sublabel}</span>}
            {item.soon && (
              <span className="rounded-full border border-surface-600 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-surface-400">
                Pronto
              </span>
            )}
          </>
        )}
        {opts?.collapsed && badge != null && (
          <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-brand-500" />
        )}
      </Link>
    );
  }

  function renderProvidersDropdown(item: NavItemDef) {
    const Icon = item.icon;
    const moduleActive = onProvidersRoute;
    const dashboardActive = pathname === "/proveedores";

    return (
      <div key={item.id} className="flex flex-col gap-0.5">
        <div
          className={`flex items-center rounded-md transition-all ${
            moduleActive && dashboardActive
              ? "bg-brand-600/15 text-brand-400 font-medium"
              : moduleActive
                ? "text-brand-400"
                : "text-surface-400 hover:text-surface-100 hover:bg-surface-800"
          }`}
        >
          <Link
            href={item.href}
            data-tour="nav-proveedores"
            onClick={() => {
              setProvidersOpen(true);
              localStorage.setItem(PROVIDERS_OPEN_KEY, "1");
              onCloseMobile();
            }}
            className="flex flex-1 items-center gap-2.5 px-3 py-2 text-sm min-w-0"
          >
            <Icon className={`w-4 h-4 flex-shrink-0 ${moduleActive ? "text-brand-400" : ""}`} />
            <span className="flex-1 truncate">{item.label}</span>
            {linkedProviders.length > 0 && (
              <span className="text-[10px] text-surface-500 tabular-nums">{linkedProviders.length}</span>
            )}
          </Link>
          <button
            type="button"
            aria-label={providersExpanded ? "Ocultar proveedores" : "Mostrar proveedores"}
            aria-expanded={providersExpanded}
            onClick={toggleProvidersOpen}
            className="px-2 py-2 text-surface-500 hover:text-surface-200 transition-colors"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${providersExpanded ? "" : "-rotate-90"}`} />
          </button>
        </div>

        {providersExpanded && (
          <div className="ml-3 pl-2.5 border-l border-surface-800 flex flex-col gap-0.5 py-0.5">
            {linkedProviders.length === 0 ? (
              <p className="px-2.5 py-1.5 text-[11px] text-surface-600">Sin proveedores vinculados</p>
            ) : (
              linkedProviders.map(({ provider, name, inSearch, configured, syncPaused }) => {
                const href = `/proveedores/${provider}`;
                const active = isNavItemActive({ href, exact: true }, pathname);
                return (
                  <Link
                    key={provider}
                    href={href}
                    onClick={onCloseMobile}
                    className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs transition-all min-w-0 ${
                      active
                        ? "bg-brand-600/15 text-brand-400 font-medium"
                        : "text-surface-400 hover:text-surface-100 hover:bg-surface-800"
                    }`}
                  >
                    {(() => {
                      const st = statuses[provider as Provider];
                      const broken = syncPaused || configured === false;
                      const tone = broken ? "warn" : providerDotTone(provider, st, st?.listFreshness, statusesLoading, inSearch !== false);
                      return (
                        <span
                          className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${DOT_CLASS[tone]}`}
                          title={
                            syncPaused
                              ? "Pausado por errores: entrá para ver qué corregir"
                              : configured === false
                                ? "Todavía no tiene precios: entrá para terminar de conectarlo"
                                : tone === "loading"
                                  ? undefined
                                  : providerDotTitle(provider, tone, st?.listFreshness)
                          }
                        />
                      );
                    })()}
                    <ProviderBadge
                      provider={provider}
                      label={name}
                      variant="inline"
                      size="sm"
                      className="!gap-1.5 min-w-0"
                      nameClassName={active ? "!text-brand-400" : ""}
                    />
                  </Link>
                );
              })
            )}
            <button
              type="button"
              onClick={() => {
                setAddSupplierOpen(true);
                onCloseMobile();
              }}
              className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-surface-500 hover:text-surface-100 hover:bg-surface-800 transition-all"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              Agregar proveedor
            </button>
          </div>
        )}
        <AddSupplierDialog open={addSupplierOpen} onClose={() => setAddSupplierOpen(false)} kind="provider" />
      </div>
    );
  }

  const iconMode = collapsed && !mobileOpen;

  return (
    <aside
      className={`flex-shrink-0 border-r border-surface-800 flex flex-col bg-surface-900 transition-all overflow-hidden
        fixed lg:sticky top-0 left-0 z-50 lg:z-auto
        h-dvh
        ${iconMode ? "lg:w-16" : "w-64 lg:w-56"}
        ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
    >
      <div className={`shrink-0 py-5 border-b border-surface-800 flex items-center ${iconMode ? "px-2 justify-center" : "px-5 justify-between"}`}>
        <div className={`flex items-center ${iconMode ? "" : "gap-2.5"}`}>
          <NodoLogo className="w-7 h-7" />
          {!iconMode && (
            <div>
              <NodoWordmark className="h-3.5" />
              <p className="text-xs text-surface-400 mt-1">Proveedores</p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden text-surface-400 hover:text-white"
          aria-label="Cerrar menú"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className={`flex-1 min-h-0 py-4 flex flex-col gap-0.5 overflow-y-auto ${iconMode ? "px-2" : "px-3"}`}>
        {pinned.map((item) => renderLink(item, { collapsed: iconMode }))}

        {NAV_SECTIONS.map((section) => {
          const sectionItems = items.filter((item) => item.section === section.id);
          if (sectionItems.length === 0) return null;
          const open = openSection === section.id;
          const sectionActive = sectionItems.some((item) => item.id === activeId);

          if (iconMode) {
            return (
              <div key={section.id} className="mt-3 flex flex-col gap-0.5">
                <div className="mx-auto w-6 border-t border-surface-800 mb-1" />
                {sectionItems.map((item) => renderLink(item, { collapsed: true }))}
              </div>
            );
          }

          return (
            <div key={section.id} className="mt-3">
              <button
                type="button"
                onClick={() => toggleSection(section.id)}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-md text-[10px] font-semibold uppercase tracking-widest transition-colors ${
                  sectionActive ? "text-surface-300" : "text-surface-600 hover:text-surface-400"
                }`}
              >
                {section.label}
                <ChevronDown className={`w-3 h-3 transition-transform ${open ? "" : "-rotate-90"}`} />
              </button>
              {open && (
                <div className="flex flex-col gap-0.5 mt-0.5">
                  {sectionItems.map((item) => renderLink(item))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className={`shrink-0 border-t border-surface-800 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] ${iconMode ? "px-2" : "px-3"}`}>
        {tenant?.type === "RETAILER" && <ConnectErpLink iconMode={iconMode} />}
        {tenant?.type === "RETAILER" && (
          <ApiIntegrationLink active={pathname === "/integracion-api" || pathname.startsWith("/configuracion/api")} iconMode={iconMode} />
        )}
        <DollarRateChip iconMode={iconMode} />
        <div className={`mb-2 flex items-center gap-1 ${iconMode ? "flex-col" : "justify-between"}`}>
          <VersionLink iconMode={iconMode} active={pathname.startsWith("/actualizaciones")} />
          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? "Expandir menú" : "Colapsar menú"}
            className="hidden lg:flex items-center justify-center px-2 py-1.5 text-surface-500 hover:text-surface-200 rounded-md hover:bg-surface-800 transition-colors"
          >
            {collapsed ? <PanelLeft className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <div className={`rounded-md bg-surface-800 flex items-center ${iconMode ? "justify-center p-2" : "justify-between px-3 py-2"}`}>
          {!iconMode && (
            <div className="min-w-0">
              <p className="text-xs font-medium text-surface-100 truncate">{user?.username}</p>
              {tenant && (
                <p className="text-[10px] text-surface-400 truncate">{tenant.name}</p>
              )}
              {roleMeta && (
                <p className={`text-[10px] font-medium ${roleMeta.className}`}>{roleMeta.text}</p>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={logout}
            title="Cerrar sesión"
            className="text-surface-500 hover:text-surface-200 transition-colors flex-shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}

/**
 * Versión de NODO, chiquita abajo a la izquierda: lleva a "Qué hay de nuevo".
 * Con un punto mientras haya una versión que la persona no vio.
 */
function VersionLink({ iconMode, active }: { iconMode: boolean; active: boolean }) {
  const [unseen, setUnseen] = useState(false);
  useEffect(() => {
    const sync = () => {
      const seen = readSeenVersion(getUser()?.id);
      setUnseen(!seen || compareVersions(APP_VERSION, seen) > 0);
    };
    sync();
    window.addEventListener("nodo:changelog-seen", sync);
    return () => window.removeEventListener("nodo:changelog-seen", sync);
  }, []);
  return (
    <Link
      href="/actualizaciones"
      title="Qué hay de nuevo en NODO"
      className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] transition-colors ${
        active
          ? "border-surface-600 bg-surface-800 text-white"
          : unseen
            ? "border-brand-500/40 bg-brand-500/10 text-brand-100 hover:border-brand-400/60"
            : "border-surface-800 text-surface-300 hover:border-surface-600 hover:text-white"
      } ${iconMode ? "justify-center px-1" : ""}`}
    >
      <Sparkles className={`h-3.5 w-3.5 flex-shrink-0 ${unseen ? "text-brand-300" : "text-surface-500"}`} />
      {!iconMode && <span className="truncate font-medium">Novedades</span>}
      {!iconMode && <span className="font-mono text-[10px] text-surface-500">v{APP_VERSION}</span>}
      {unseen && !iconMode && <span className="ml-auto rounded-full bg-brand-500 px-1.5 py-px text-[9px] font-bold uppercase text-white">Nuevo</span>}
      {unseen && iconMode && <span className="h-1.5 w-1.5 rounded-full bg-brand-400" aria-label="Hay novedades sin ver" />}
    </Link>
  );
}

/**
 * "Conectá tu sistema de gestión": abre la presentación de NODO Custom con el
 * pedido de relevamiento. Fijo arriba de Integración API.
 */
function ConnectErpLink({ iconMode }: { iconMode: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Conectá tu sistema de gestión (ERP) con NODO Custom"
        className={`group mb-2 flex w-full items-center rounded-lg border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 to-transparent text-left text-surface-100 transition-colors hover:border-emerald-400/50 hover:text-white ${
          iconMode ? "justify-center p-2" : "gap-2.5 px-3 py-2"
        }`}
      >
        <Workflow className="h-4 w-4 flex-shrink-0 text-emerald-300" />
        {!iconMode && (
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium">Conectá tu sistema</span>
            <span className="block truncate text-[10px] text-surface-400">ERP o gestión · NODO Custom</span>
          </span>
        )}
      </button>
      <CustomPlanModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * Integración API: a la vista de todos los comercios (lo tengan o no), abajo
 * de todo y destacado. Lleva a la presentación del módulo o a su configuración.
 */
function ApiIntegrationLink({ active, iconMode }: { active: boolean; iconMode: boolean }) {
  const { subscription } = useSubscription();
  const caps = subscription?.capabilities as Record<string, unknown> | undefined;
  const hasIt = caps?.catalogApi === true;
  return (
    <Link
      href="/integracion-api"
      title="Integración API"
      className={`group relative mb-2 flex items-center rounded-lg border transition-colors ${
        iconMode ? "justify-center p-2" : "gap-2.5 px-3 py-2"
      } ${
        active
          ? "border-brand-500/60 bg-brand-600/15 text-white"
          : "border-brand-500/25 bg-gradient-to-r from-brand-600/15 to-transparent text-surface-100 hover:border-brand-400/50 hover:text-white"
      }`}
    >
      <Plug className="w-4 h-4 flex-shrink-0 text-brand-300" />
      {!iconMode && <span className="whitespace-nowrap text-[13px] font-medium">Integración API</span>}
      {!hasIt && (
        <span
          className={`rounded-full bg-brand-500 text-[9px] font-bold uppercase tracking-wide text-white ${
            iconMode ? "absolute -right-1 -top-1 h-2.5 w-2.5" : "ml-auto px-1 py-px text-[8px]"
          }`}
        >
          {iconMode ? "" : "Nuevo"}
        </span>
      )}
    </Link>
  );
}
