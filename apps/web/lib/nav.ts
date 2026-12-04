import {
  Home, Search, ShoppingCart, Boxes, Building2, ClipboardList,
  Settings, Users, GitCompare, Handshake, QrCode, UserCog, MessageSquare, Megaphone,
  Bell, Palette, Target, CircleDot, FolderOpen, GraduationCap, Gamepad2, Newspaper, BarChart3, CreditCard, FileText, Store,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ModuleKey, TenantRole, TenantType } from "@/lib/api";
import type { UserRole } from "@/lib/auth";

/**
 * Navegación declarativa del sidebar.
 *
 * Inicio / Búsqueda / Comparador / Carrito van sueltos (acceso diario).
 * El resto vive en secciones colapsables alineadas a los tipos de
 * organización (`TenantType`): Proveedores (comercio), Cartera (distribuidor),
 * Marcas y Sistema.
 *
 * Sistema:
 *  - Configuración — apariencia, preferencias y ajustes generales del sistema
 *  - Administración — usuarios, orgs, locales/precios, imágenes, diagnóstico
 */

export type NavSectionId = "providers" | "portfolio" | "brands" | "system";

export type NavItemId =
  | "home"
  | "search"
  | "compare"
  | "cart"
  | "quotes"
  | "storefront"
  | "orders"
  | "providers"
  | "clients"
  | "client-orders"
  | "codes"
  | "ads"
  | "chat"
  | "team"
  | "brands-portal"
  | "brands-panel"
  | "brand-actions"
  | "brand-products"
  | "brand-stats"
  | "brand-materials"
  | "brand-trainings"
  | "brand-landing"
  | "brand-accounts"
  | "brand-codes"
  | "brand-ads"
  | "notices"
  | "news"
  | "settings"
  | "subscription"
  | "admin"
  | "sistema-tgs"
  | "cooler-master";

export interface NavItemDef {
  id: NavItemId;
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  module?: ModuleKey;
  /** Tipos de organización que ven este ítem. Se ignora si no hay tenant en sesión. */
  tenantTypes?: TenantType[];
  /** Roles internos. Si falta, cualquier rol de esa organización lo ve. Respaldo de `permission`. */
  tenantRoles?: TenantRole[];
  /** Permiso de la organización que hace falta; manda sobre `tenantRoles` cuando se conocen. */
  permission?: string;
  /** Fallback mientras /me no exponga la membresía. */
  roles?: UserRole[];
  badge?: "cart" | "chat";
  sublabel?: "providers";
  section?: NavSectionId;
  /** Solo el tenant de testuser1 (SISTEMA TGS). Fail-closed en el menú. */
  requiresSistemaTgs?: boolean;
  /** Solo testuser1 y la cuenta de marca Cooler Master (prueba). Fail-closed. */
  requiresCoolerMaster?: boolean;
  /** Compra al distribuidor (costos): el vendedor en modo vendedor no lo ve. */
  buyingOnly?: boolean;
  /** Solo con modo vendedor en el plan (presupuestos). */
  requiresSellerMode?: boolean;
  /** Todavía no está: se muestra con la etiqueta «Pronto». */
  soon?: boolean;
}

export interface NavSectionDef {
  id: NavSectionId;
  label: string;
}

export const NAV_SECTIONS: NavSectionDef[] = [
  { id: "providers", label: "Proveedores" },
  { id: "portfolio", label: "Cartera" },
  { id: "brands", label: "Marcas" },
  { id: "system", label: "Sistema" },
];

export const NAV_ITEMS: NavItemDef[] = [
  { id: "home", href: "/", label: "Inicio", icon: Home, exact: true },
  { id: "search", href: "/search", label: "Búsqueda", icon: Search, module: "search", tenantTypes: ["RETAILER"] },
  { id: "compare", href: "/comparador", label: "Comparador", icon: GitCompare, module: "search", tenantTypes: ["RETAILER"] },
  { id: "cart", href: "/cart", label: "Carrito", icon: ShoppingCart, module: "cart", badge: "cart", sublabel: "providers", tenantTypes: ["RETAILER"], buyingOnly: true },
  { id: "quotes", href: "/presupuestos", label: "Presupuestos", icon: FileText, tenantTypes: ["RETAILER"], requiresSellerMode: true },
  // Vender en NODO (docs/PLAN_VENDER_EN_NODO.md): la tienda del comercio para los demás comercios.
  { id: "storefront", href: "/vender", label: "Vender en NODO", icon: Store, tenantTypes: ["RETAILER"], permission: "providers.manage", buyingOnly: true },
  { id: "chat", href: "/mensajes", label: "Mensajes", icon: MessageSquare, badge: "chat", tenantTypes: ["RETAILER", "DISTRIBUTOR", "BRAND"] },
  {
    id: "sistema-tgs",
    href: "/sistema-tgs",
    label: "SISTEMA TGS",
    icon: Gamepad2,
    requiresSistemaTgs: true,
  },
  {
    id: "cooler-master",
    href: "/cooler-master",
    label: "Cooler Master",
    icon: Boxes,
    requiresCoolerMaster: true,
  },

  {
    id: "orders",
    href: "/pedidos",
    label: "Pedidos",
    icon: ClipboardList,
    module: "cart",
    tenantTypes: ["RETAILER"],
    section: "providers",
    buyingOnly: true,
  },
  {
    id: "providers",
    href: "/proveedores",
    label: "Proveedores",
    icon: Boxes,
    module: "providers",
    tenantTypes: ["RETAILER"],
    section: "providers",
    buyingOnly: true,
  },
  {
    id: "clients",
    href: "/clientes",
    label: "Clientes",
    icon: Handshake,
    tenantTypes: ["DISTRIBUTOR"],
    section: "portfolio",
  },
  {
    id: "client-orders",
    href: "/pedidos",
    label: "Pedidos",
    icon: ClipboardList,
    tenantTypes: ["DISTRIBUTOR"],
    section: "portfolio",
  },
  {
    id: "codes",
    href: "/codigos",
    label: "Códigos de invitación",
    icon: QrCode,
    tenantTypes: ["DISTRIBUTOR"],
    tenantRoles: ["OWNER", "ADMIN"],
    permission: "codes.manage",
    section: "portfolio",
  },
  {
    id: "ads",
    href: "/publicidad",
    label: "Publicidad",
    icon: Megaphone,
    tenantTypes: ["DISTRIBUTOR"],
    tenantRoles: ["OWNER", "ADMIN"],
    permission: "ads.manage",
    section: "portfolio",
  },

  {
    id: "brands-portal",
    href: "/marcas",
    label: "Marcas",
    icon: Building2,
    tenantTypes: ["RETAILER", "DISTRIBUTOR"],
    section: "brands",
  },
  {
    id: "notices",
    href: "/avisos",
    label: "Notificaciones",
    icon: Bell,
    tenantTypes: ["RETAILER", "DISTRIBUTOR"],
    section: "brands",
  },
  {
    id: "brand-products",
    href: "/marca/productos",
    label: "Semáforo de stock",
    icon: CircleDot,
    tenantTypes: ["BRAND"],
    section: "brands",
  },
  {
    id: "brand-stats",
    href: "/marca/estadisticas",
    label: "Estadísticas",
    icon: BarChart3,
    tenantTypes: ["BRAND"],
    section: "brands",
  },
  {
    id: "brand-materials",
    href: "/marca/materiales",
    label: "Materiales",
    icon: FolderOpen,
    tenantTypes: ["BRAND"],
    section: "brands",
  },
  {
    id: "brand-trainings",
    href: "/marca/capacitaciones",
    label: "Capacitaciones",
    icon: GraduationCap,
    tenantTypes: ["BRAND"],
    section: "brands",
  },
  {
    id: "brand-actions",
    href: "/marca/acciones",
    label: "Promociones",
    icon: Target,
    tenantTypes: ["BRAND"],
    section: "brands",
  },
  {
    id: "brand-landing",
    href: "/marca/landing",
    label: "Mi página",
    icon: Palette,
    tenantTypes: ["BRAND"],
    section: "brands",
  },
  {
    id: "brand-accounts",
    href: "/marca/cuentas",
    label: "Comercios vinculados",
    icon: Handshake,
    tenantTypes: ["BRAND"],
    section: "brands",
  },
  {
    id: "brand-codes",
    href: "/codigos",
    label: "Códigos de invitación",
    icon: QrCode,
    tenantTypes: ["BRAND"],
    tenantRoles: ["OWNER", "ADMIN"],
    permission: "codes.manage",
    section: "brands",
  },
  {
    id: "brand-ads",
    href: "/publicidad",
    label: "Publicidad",
    icon: Megaphone,
    tenantTypes: ["BRAND"],
    tenantRoles: ["OWNER", "ADMIN"],
    permission: "ads.manage",
    section: "brands",
  },

  // Novedades: todavía nadie publica notas; queda a la vista como lo que viene.
  {
    id: "news",
    href: "/noticias",
    label: "Novedades",
    icon: Newspaper,
    module: "news",
    tenantTypes: ["RETAILER", "DISTRIBUTOR", "BRAND"],
    section: "system",
    soon: true,
  },
  { id: "settings", href: "/configuracion", label: "Configuración", icon: Settings, section: "system" },
  {
    id: "team",
    href: "/equipo",
    label: "Equipo",
    icon: UserCog,
    tenantTypes: ["RETAILER", "DISTRIBUTOR", "BRAND"],
    section: "system",
  },
  {
    id: "subscription",
    href: "/suscripcion",
    label: "Plan y facturación",
    icon: CreditCard,
    tenantTypes: ["RETAILER"],
    section: "system",
  },
  {
    id: "admin",
    href: "/adminnodo",
    label: "Administración",
    icon: Users,
    module: "admin",
    roles: ["ROLE_ADMIN"],
    section: "system",
  },
];

export interface NavContext {
  role: UserRole | null;
  modules: ModuleKey[] | null;
  /** Presente cuando la sesión conozca la organización activa. */
  tenantType?: TenantType | null;
  tenantRole?: TenantRole | null;
  /** Permisos efectivos en la organización; `null` si todavía no se conocen. */
  permissions?: ReadonlySet<string> | null;
  isSuperadmin?: boolean;
  sistemaTgs?: boolean;
  coolerMaster?: boolean;
  /** Vendedor en modo vendedor (no ve costos): sin carrito, pedidos ni proveedores. */
  seller?: boolean;
  /** El plan del comercio tiene modo vendedor. */
  sellerMode?: boolean;
}

export function isNavItemActive(item: Pick<NavItemDef, "href" | "exact">, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** El href más largo gana — evita que /admin y /admin/marcas queden activos a la vez. */
export function findActiveNavId(items: NavItemDef[], pathname: string): NavItemId | null {
  const matches = items.filter((item) => isNavItemActive(item, pathname));
  if (matches.length === 0) return null;
  return matches.reduce((best, item) => (item.href.length > best.href.length ? item : best)).id;
}

export function canSeeNavItem(item: NavItemDef, ctx: NavContext): boolean {
  if (item.requiresSistemaTgs && !ctx.sistemaTgs) return false;
  if (item.requiresCoolerMaster && !ctx.coolerMaster) return false;
  if (item.buyingOnly && ctx.seller) return false;
  if (item.requiresSellerMode && !ctx.sellerMode) return false;

  if (item.module && ctx.modules !== null && !ctx.modules.includes(item.module)) {
    return false;
  }

  const superadmin = ctx.isSuperadmin || ctx.role === "ROLE_ADMIN";

  if (ctx.tenantType && !superadmin) {
    if (item.tenantTypes && !item.tenantTypes.includes(ctx.tenantType)) return false;
    if (item.permission && ctx.permissions) return ctx.permissions.has(item.permission);
    if (item.tenantRoles && ctx.tenantRole && !item.tenantRoles.includes(ctx.tenantRole)) return false;
    return true;
  }

  if (item.roles && ctx.role && !item.roles.includes(ctx.role)) return false;
  return true;
}

export function visibleNavItems(ctx: NavContext): NavItemDef[] {
  return NAV_ITEMS.filter((item) => canSeeNavItem(item, ctx));
}
