-- Ficha completa de cada producto de la marca (catálogo importado).
ALTER TABLE "BrandItem" ADD COLUMN "category" TEXT;
ALTER TABLE "BrandItem" ADD COLUMN "groupName" TEXT;
ALTER TABLE "BrandItem" ADD COLUMN "isNew" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "BrandItem" ADD COLUMN "details" JSONB;
