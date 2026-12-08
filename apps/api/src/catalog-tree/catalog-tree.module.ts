import { Module } from "@nestjs/common";
import { CatalogModule } from "../catalog/catalog.module";
import { ImagesModule } from "../images/images.module";
import { CatalogTreeAdminController } from "./catalog-tree.controller";
import { CatalogTreeSchedulerService } from "./catalog-tree-scheduler.service";
import { CatalogTreeService } from "./catalog-tree.service";
import { CompletionAgentService } from "./completion-agent.service";

@Module({
  imports: [CatalogModule, ImagesModule],
  controllers: [CatalogTreeAdminController],
  providers: [CatalogTreeService, CompletionAgentService, CatalogTreeSchedulerService],
  exports: [CatalogTreeService],
})
export class CatalogTreeModule {}
