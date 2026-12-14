ALTER TABLE "invoice_communications" RENAME COLUMN "note" TO "description";--> statement-breakpoint
-- There is no portal to message through: those entries were emails.
UPDATE "invoice_communications" SET "channel" = 'Email' WHERE "channel" = 'Portal message';--> statement-breakpoint
ALTER TABLE "invoice_communications" DROP CONSTRAINT "invoice_communications_channel", ADD CONSTRAINT "invoice_communications_channel" CHECK ("channel" in ('Email', 'Phone', 'In person'));