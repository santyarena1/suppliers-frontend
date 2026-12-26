import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { SessionCookieInterceptor } from "./auth/session-cookie.interceptor";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerModule } from "@nestjs/throttler";
import { ClientIpThrottlerGuard } from "./common/guards/client-ip-throttler.guard";
import { MonitoringModule } from "./monitoring/monitoring.module";
import { InboxModule } from "./inbox/inbox.module";
import { PrismaModule } from "./prisma/prisma.module";
import { CryptoModule } from "./common/crypto/crypto.module";
import { MailModule } from "./mail/mail.module";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { ResponseInterceptor } from "./common/interceptors/response.interceptor";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { CredentialsModule } from "./credentials/credentials.module";
import { CartModule } from "./cart/cart.module";
import { OrdersModule } from "./orders/orders.module";
import { HealthModule } from "./health/health.module";
import { ProvidersModule } from "./providers/providers.module";
import { PricingModule } from "./pricing/pricing.module";
import { QuotesModule } from "./quotes/quotes.module";
import { PcBuilderModule } from "./pc-builder/pc-builder.module";
import { AdminModule } from "./admin/admin.module";
import { TenantsModule } from "./tenants/tenants.module";
import { ChatModule } from "./chat/chat.module";
import { RetailModule } from "./retail/retail.module";
import { RetailSupplierModule } from "./retail-supplier/retail-supplier.module";
import { FeedSupplierModule } from "./feed-supplier/feed-supplier.module";
import { AssetsModule } from "./assets/assets.module";
import { ImagesModule } from "./images/images.module";
import { PlatformContentModule } from "./platform-content/platform-content.module";
import { CatalogTreeModule } from "./catalog-tree/catalog-tree.module";
import { AdsModule } from "./ads/ads.module";
import { BrandsModule } from "./brands/brands.module";
import { TgsModule } from "./tgs/tgs.module";
import { NewsModule } from "./news/news.module";
import { ListImportModule } from "./list-import/list-import.module";
import { StorefrontModule } from "./storefront/storefront.module";
import { OnboardingModule } from "./onboarding/onboarding.module";
import { SubscriptionsModule } from "./subscriptions/subscriptions.module";
import { CatalogApiManageModule, CatalogApiModule } from "./catalog-api/catalog-api.module";
import { CatalogApiCommerceModule } from "./catalog-api/commerce/commerce.module";
import { EnrichmentModule } from "./enrichment/enrichment.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    MonitoringModule,
    InboxModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: Number(config.get("THROTTLE_TTL") ?? 60) * 1000,
            limit: Number(config.get("THROTTLE_LIMIT") ?? 100),
          },
        ],
      }),
    }),
    PrismaModule,
    CryptoModule,
    MailModule,
    AuthModule,
    UsersModule,
    CredentialsModule,
    CartModule,
    OrdersModule,
    HealthModule,
    ProvidersModule,
    PricingModule,
    QuotesModule,
    PcBuilderModule,
    AdminModule,
    TenantsModule,
    ChatModule,
    RetailModule,
    RetailSupplierModule,
    FeedSupplierModule,
    AssetsModule,
    ImagesModule,
    PlatformContentModule,
    CatalogTreeModule,
    AdsModule,
    BrandsModule,
    TgsModule,
    NewsModule,
    ListImportModule,
    StorefrontModule,
    OnboardingModule,
    SubscriptionsModule,
    CatalogApiModule,
    CatalogApiManageModule,
    CatalogApiCommerceModule,
    EnrichmentModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ClientIpThrottlerGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    // Va después: ve la respuesta antes del sobre y pasa el JWT a la cookie HttpOnly.
    { provide: APP_INTERCEPTOR, useClass: SessionCookieInterceptor },
  ],
})
export class AppModule {}
