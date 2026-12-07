ALTER TABLE "documents" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ALTER COLUMN "url" DROP NOT NULL;--> statement-breakpoint
-- Names and statuses change; a document wanted but not yet processed is still wanted.
UPDATE "documents" SET "type" = 'shipping label' WHERE "type" = 'shipment label';--> statement-breakpoint
UPDATE "documents" SET "status" = 'on file' WHERE "status" = 'processed';--> statement-breakpoint
UPDATE "documents" SET "status" = 'requested' WHERE "status" = 'awaiting processing';--> statement-breakpoint
-- Only sample data can lack the company its type needs, as nothing was ever deployed.
DELETE FROM "documents" WHERE NOT (
  ("type" IN ('bill of lading', 'proof of delivery', 'carrier insurance') AND "carrier_id" IS NOT NULL)
  OR ("type" IN ('shipping label', 'packing list', 'custom paperwork') AND "client_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_type" CHECK ("type" in ('bill of lading', 'proof of delivery', 'carrier insurance', 'shipping label', 'packing list', 'custom paperwork'));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_status" CHECK ("status" in ('requested', 'on file', 'flagged', 'blocked'));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_has_owner" CHECK (("type" in ('bill of lading', 'proof of delivery', 'carrier insurance') and "carrier_id" is not null) or ("type" in ('shipping label', 'packing list', 'custom paperwork') and "client_id" is not null));