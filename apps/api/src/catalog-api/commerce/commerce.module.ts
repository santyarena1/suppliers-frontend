import { Module } from "@nestjs/common";
import { CartModule } from "../../cart/cart.module";
import { OrdersModule } from "../../orders/orders.module";
import { ProvidersModule } from "../../providers/providers.module";
import { TenantsModule } from "../../tenants/tenants.module";
import { CatalogApiModule } from "../catalog-api.module";
import { V1CartController, V1CheckoutController } from "../v1/v1-commerce.controller";
import { ActingContextService } from "./acting-context.service";
import { V1CartService } from "./v1-cart.service";
import { V1CheckoutService } from "./v1-checkout.service";

/**
 * API v1 de carrito y pedidos (Etapa 0 de la integración con AcuStock): la key
 * arma el carrito del local y confirma pedidos en nombre del dueño. Va aparte
 * de CatalogApiModule para no meter carrito y pedidos en su grafo de módulos.
 */
@Module({
  imports: [CatalogApiModule, CartModule, OrdersModule, ProvidersModule, TenantsModule],
  controllers: [V1CartController, V1CheckoutController],
  providers: [ActingContextService, V1CartService, V1CheckoutService],
})
export class CatalogApiCommerceModule {}
