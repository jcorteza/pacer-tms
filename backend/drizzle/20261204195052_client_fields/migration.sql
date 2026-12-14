ALTER TABLE "clients" RENAME COLUMN "billing_address" TO "address";--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "state" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "zip" text;--> statement-breakpoint
-- The old single line was "street, city, ST ZIP"; anything else stays whole in the address.
UPDATE "clients" SET
  "city" = coalesce(substring("address" from ', ([^,]+), [A-Z]{2} [0-9]{5}$'), ''),
  "state" = coalesce(substring("address" from ', ([A-Z]{2}) [0-9]{5}$'), ''),
  "zip" = coalesce(substring("address" from ' ([0-9]{5})$'), ''),
  "address" = regexp_replace("address", ', [^,]+, [A-Z]{2} [0-9]{5}$', '');--> statement-breakpoint
ALTER TABLE "clients" ALTER COLUMN "city" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ALTER COLUMN "state" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ALTER COLUMN "zip" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "payment_terms" text DEFAULT 'net_30' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "clients_live_name" ON "clients" (lower("name")) WHERE "deleted_at" is null;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_payment_terms" CHECK ("payment_terms" in ('due_on_receipt', 'net_15', 'net_30', 'net_45'));