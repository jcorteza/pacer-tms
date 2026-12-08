ALTER TABLE "orders" ADD COLUMN "fulfilled_at" timestamp with time zone;
--> statement-breakpoint
-- An order already delivered was fulfilled by then; its closing date is the nearest we have.
UPDATE "orders" SET "fulfilled_at" = coalesce("closed_at", "created_at") WHERE "status" IN ('fulfilled', 'closed');
