import { ForbiddenException, Injectable } from "@nestjs/common";
import { TgsAccessService } from "../tgs/tgs.access";
import type { TenantContext } from "../tenants/tenant-context.service";

/** La cuenta de marca de Cooler Master se reconoce por el nombre de la organización. */
const COOLER_MASTER_NAME = /cooler\s*master/i;

/**
 * Catálogo de Cooler Master Argentina (prueba): solo lo ven el comercio de
 * testuser1 (el mismo de SISTEMA TGS) y la cuenta de marca de Cooler Master.
 * Los datos son de un catálogo de terceros: nunca salen sin pasar por acá.
 */
@Injectable()
export class CmCatalogAccessService {
  constructor(private readonly tgs: TgsAccessService) {}

  async isAllowed(tenant: TenantContext | null | undefined): Promise<boolean> {
    if (!tenant) return false;
    if (tenant.tenantType === "BRAND" && COOLER_MASTER_NAME.test(tenant.tenantName ?? "")) return true;
    // testuser espeja a testuser1 (commercialTenantId): los dos lo ven.
    const allowed = await this.tgs.allowedTenantId();
    return Boolean(allowed && (tenant.tenantId === allowed || tenant.commercialTenantId === allowed));
  }

  async assertAllowed(tenant: TenantContext): Promise<void> {
    if (await this.isAllowed(tenant)) return;
    throw new ForbiddenException("El catálogo de Cooler Master no está disponible para tu organización.");
  }
}
