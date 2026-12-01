-- Quién subió cada archivo: una marca solo puede tomar como material lo que subió ella.
ALTER TABLE "StoredAsset" ADD COLUMN "uploadedByUserId" TEXT;
