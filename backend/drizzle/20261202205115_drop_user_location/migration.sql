-- A location naming a site becomes that warehouse; anything else is the corporate office.
UPDATE "users" SET "warehouse_id" = "warehouse_codes"."id" FROM "warehouse_codes"
  WHERE "warehouse_codes"."name" = "users"."location" AND "warehouse_codes"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "location";