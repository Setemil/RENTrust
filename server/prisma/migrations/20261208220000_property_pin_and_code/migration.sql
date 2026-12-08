-- Each property gets a unique code (printed as a QR code) and a GPS pin.
ALTER TABLE "properties" ADD COLUMN "code" TEXT;
ALTER TABLE "properties" ADD COLUMN "lat" DOUBLE PRECISION;
ALTER TABLE "properties" ADD COLUMN "lng" DOUBLE PRECISION;
ALTER TABLE "properties" ADD COLUMN "pin_accuracy_m" INTEGER;
ALTER TABLE "properties" ADD COLUMN "pinned_at" TIMESTAMPTZ(3);
ALTER TABLE "properties" ADD COLUMN "location_verified_at" TIMESTAMPTZ(3);

-- Codes for properties that already exist, in the same RT-XXXX-XXXX shape the app makes.
UPDATE "properties"
SET "code" = 'RT-' || upper(substr(md5(random()::text || "id"::text), 1, 4)) || '-' || upper(substr(md5(random()::text || "id"::text), 1, 4));

ALTER TABLE "properties" ALTER COLUMN "code" SET NOT NULL;
CREATE UNIQUE INDEX "properties_code_key" ON "properties"("code");
