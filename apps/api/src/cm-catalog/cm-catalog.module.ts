import { Module } from "@nestjs/common";
import { TenantsModule } from "../tenants/tenants.module";
import { TgsModule } from "../tgs/tgs.module";
import { CmCatalogAccessService } from "./cm-catalog.access";
import { CmCatalogController } from "./cm-catalog.controller";

@Module({
  imports: [TenantsModule, TgsModule],
  controllers: [CmCatalogController],
  providers: [CmCatalogAccessService],
})
export class CmCatalogModule {}
