import { Module } from "@nestjs/common";
import { AcuStockClient } from "./acustock.client";
import { PlatformContentController, PlatformContentHealthController } from "./platform-content.controller";
import { PlatformContentSchedulerService } from "./platform-content-scheduler.service";
import { PlatformContentService } from "./platform-content.service";
import { LinkAuditService } from "./link-audit.service";

@Module({
  controllers: [PlatformContentController, PlatformContentHealthController],
  providers: [PlatformContentService, AcuStockClient, PlatformContentSchedulerService, LinkAuditService],
  exports: [PlatformContentService],
})
export class PlatformContentModule {}
