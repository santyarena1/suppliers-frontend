import { Controller, Get, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { CurrentTenant, CurrentTenantOrNone } from "../common/decorators/current-tenant.decorator";
import { TenantGuard } from "../tenants/tenant.guard";
import type { TenantContext } from "../tenants/tenant-context.service";
import { CmCatalogAccessService } from "./cm-catalog.access";
import catalog from "./cooler-master.json";

@UseGuards(AuthGuard("jwt"), TenantGuard)
@Controller("cm-catalog")
export class CmCatalogController {
  constructor(private readonly access: CmCatalogAccessService) {}

  /** Para el sidebar: 200 siempre. */
  @Get("enabled")
  async enabled(@CurrentTenantOrNone() tenant: TenantContext | null) {
    return { enabled: await this.access.isAllowed(tenant) };
  }

  @Get()
  async get(@CurrentTenant() tenant: TenantContext) {
    await this.access.assertAllowed(tenant);
    return catalog;
  }
}
