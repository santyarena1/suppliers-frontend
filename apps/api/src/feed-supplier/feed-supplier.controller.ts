import { Controller, Get, Param, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { CurrentTenant } from "../common/decorators/current-tenant.decorator";
import type { TenantContext } from "../tenants/tenant-context.service";
import { TenantGuard } from "../tenants/tenant.guard";
import { FeedSupplierService } from "./feed-supplier.service";

/** Distribuidores con catálogo abierto que toman pedidos por WhatsApp. */
@UseGuards(AuthGuard("jwt"), TenantGuard)
@Controller("my")
export class FeedSupplierController {
  constructor(private readonly service: FeedSupplierService) {}

  @Get("provider-sellers/:provider")
  sellers(@CurrentTenant() tenant: TenantContext, @Param("provider") provider: string) {
    return this.service.sellers(tenant, provider);
  }
}
