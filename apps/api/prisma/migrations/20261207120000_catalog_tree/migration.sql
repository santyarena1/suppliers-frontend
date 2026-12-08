-- Árbol de categorías de NODO: vista del comercio. La categoría del distribuidor
-- (category/subcategory) no se toca; el árbol va en columnas aparte.
ALTER TABLE "ProviderSyncCache" ADD COLUMN "treeCode" TEXT;
ALTER TABLE "ProviderSyncCache" ADD COLUMN "treeVia" TEXT;
ALTER TABLE "ProviderSyncCache" ADD COLUMN "treeLocked" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "ProviderSyncCache_treeCode_idx" ON "ProviderSyncCache"("treeCode");

-- Lo que le falta a cada producto activo (foto, descripción, categoría, datos de la ficha).
CREATE TABLE "CatalogGap" (
  "id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "externalId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "brand" TEXT,
  "treeCode" TEXT,
  "missing" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "missingSpecs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "priority" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastAttemptAt" TIMESTAMP(3),
  "note" TEXT,
  "proposal" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CatalogGap_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CatalogGap_provider_externalId_key" ON "CatalogGap"("provider", "externalId");
CREATE INDEX "CatalogGap_status_priority_idx" ON "CatalogGap"("status", "priority");
CREATE INDEX "CatalogGap_treeCode_idx" ON "CatalogGap"("treeCode");

-- Corridas del agente que completa el catálogo (semanal o a mano).
CREATE TABLE "CatalogCompletionRun" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'RUNNING',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "stats" JSONB NOT NULL DEFAULT '{}',
  "estCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "summary" TEXT,
  "error" TEXT,
  CONSTRAINT "CatalogCompletionRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CatalogCompletionRun_startedAt_idx" ON "CatalogCompletionRun"("startedAt");

-- Tope semanal del agente.
ALTER TABLE "CatalogEnrichmentSettings" ADD COLUMN "agentEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "CatalogEnrichmentSettings" ADD COLUMN "agentWeeklyBudgetUsd" DOUBLE PRECISION NOT NULL DEFAULT 10;
