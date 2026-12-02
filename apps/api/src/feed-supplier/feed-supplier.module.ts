import { Module } from "@nestjs/common";
import { CatalogModule } from "../catalog/catalog.module";
import { ProvidersModule } from "../providers/providers.module";
import { TenantsModule } from "../tenants/tenants.module";
import { FeedSupplierController } from "./feed-supplier.controller";
import { FeedSupplierService } from "./feed-supplier.service";

/** Distribuidores con catálogo JSON abierto (Deertech), como proveedores por lista ocultos. */
@Module({
  imports: [ProvidersModule, TenantsModule, CatalogModule],
  controllers: [FeedSupplierController],
  providers: [FeedSupplierService],
})
export class FeedSupplierModule {}
