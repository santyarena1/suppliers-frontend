-- API v1: carrito y pedidos por API key (cart:write / orders:write).
-- La key queda atada al usuario dueño; el pedido guarda su Idempotency-Key y las referencias del carrito.
ALTER TABLE "ApiClient" ADD COLUMN "actingUserId" TEXT;

ALTER TABLE "ProviderOrder" ADD COLUMN "apiClientId" TEXT;
ALTER TABLE "ProviderOrder" ADD COLUMN "apiIdempotencyKey" TEXT;
ALTER TABLE "ProviderOrder" ADD COLUMN "apiLineRefs" JSONB;
CREATE UNIQUE INDEX "ProviderOrder_tenantId_apiIdempotencyKey_key" ON "ProviderOrder"("tenantId", "apiIdempotencyKey");

-- Para qué es cada parte de una línea del carrito agregada por la API (venta/renglón de AcuStock).
CREATE TABLE "ApiCartRef" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "apiClientId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "externalId" TEXT NOT NULL,
  "qty" INTEGER NOT NULL,
  "referencia" TEXT,
  "solicitadoPor" TEXT,
  "precioVisto" DECIMAL(14,4),
  "costAtAdd" DECIMAL(14,4),
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "idempotencyKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ApiCartRef_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ApiCartRef_tenantId_idempotencyKey_key" ON "ApiCartRef"("tenantId", "idempotencyKey");
CREATE INDEX "ApiCartRef_tenantId_provider_externalId_idx" ON "ApiCartRef"("tenantId", "provider", "externalId");
ALTER TABLE "ApiCartRef" ADD CONSTRAINT "ApiCartRef_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
