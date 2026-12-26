import { Injectable } from "@nestjs/common";
import type { CatalogApiScope } from "@nodo/shared";
import { TenantContextService, type TenantContext } from "../../tenants/tenant-context.service";
import type { ApiPrincipal } from "../auth/api-principal";
import { Errors } from "../core/api-error";
import { OrdersApiService, ordersForbidden } from "../orders/orders-api.service";

/**
 * Carrito y pedidos por API: la key compra en nombre del dueño del comercio
 * (`ApiClient.actingUserId`). Se arma su contexto de organización como si
 * estuviera logueado, así se aplican los mismos permisos, plan y reglas que en
 * la web. Por ahora solo para The Gamer Shop.
 */
@Injectable()
export class ActingContextService {
  constructor(
    private readonly tenants: TenantContextService,
    private readonly ordersApi: OrdersApiService
  ) {}

  async forPrincipal(principal: ApiPrincipal, scope: CatalogApiScope): Promise<TenantContext> {
    if (!principal.scopes.includes(scope)) throw Errors.scopeRequired(scope);
    if (!(await this.ordersApi.isAllowedTenant(principal.tenantId))) throw ordersForbidden();
    if (!principal.actingUserId) {
      throw Errors.actingUserInvalid("Esta key no está atada a una persona. El dueño tiene que volver a guardar sus permisos en NODO → Configuración → API.");
    }
    const ctx = await this.tenants.forUser(principal.actingUserId);
    if (!ctx || ctx.tenantId !== principal.tenantId) {
      throw Errors.actingUserInvalid("La persona de esta key ya no está activa en el comercio. El dueño tiene que volver a guardar sus permisos.");
    }
    if (ctx.tenantRole !== "OWNER") {
      throw Errors.actingUserInvalid("La key tiene que estar atada al dueño del comercio (sus pedidos salen sin aprobación).");
    }
    return ctx;
  }
}
