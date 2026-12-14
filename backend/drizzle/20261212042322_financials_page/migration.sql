CREATE TABLE "billing_settings" (
	"id" integer PRIMARY KEY,
	"markup_percent" numeric(5,2) NOT NULL,
	"late_fee_monthly_percent" numeric(5,2) NOT NULL,
	CONSTRAINT "billing_settings_one_row" CHECK ("id" = 1),
	CONSTRAINT "billing_settings_markup" CHECK ("markup_percent" >= 0),
	CONSTRAINT "billing_settings_late_fee" CHECK ("late_fee_monthly_percent" >= 0)
);
--> statement-breakpoint
CREATE TABLE "invoice_adjustments" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "invoice_adjustments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"invoice_id" integer NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(12,2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_adjustments_kind" CHECK ("kind" in ('charge', 'discount')),
	CONSTRAINT "invoice_adjustments_amount" CHECK ("amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "invoice_communications" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "invoice_communications_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"invoice_id" integer NOT NULL,
	"channel" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"note" text NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_communications_channel" CHECK ("channel" in ('Email', 'Phone', 'Portal message', 'In person'))
);
--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "accounting_contact_name" text;--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "accounting_contact_email" text;--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "accounting_contact_phone" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "number" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "deadline" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "markup_percent" numeric(5,2);--> statement-breakpoint
-- Existing invoices: numbered through each year of their creation, due 30 days on, at the starting markup, in the new statuses.
UPDATE "invoices" SET "number" = numbered."number", "deadline" = "invoices"."created_at" + interval '30 days', "markup_percent" = 20
  FROM (SELECT "id", 'LF-' || to_char("created_at", 'YYYY') || '-' || lpad((row_number() OVER (PARTITION BY to_char("created_at", 'YYYY') ORDER BY "id"))::text, 4, '0') AS "number" FROM "invoices") AS numbered
  WHERE numbered."id" = "invoices"."id";--> statement-breakpoint
UPDATE "invoices" SET "status" = CASE "status" WHEN 'created' THEN 'drafted' WHEN 'draft' THEN 'drafted' WHEN 'payment received' THEN 'paid' ELSE "status" END;--> statement-breakpoint
UPDATE "invoices" SET "status" = 'drafted' WHERE "status" NOT IN ('drafted', 'finalized', 'sent', 'blocked', 'flagged', 'partial payment received', 'disputed', 'paid');--> statement-breakpoint
-- One live invoice for an order: later duplicates are set aside as deleted.
UPDATE "invoices" SET "deleted_at" = now() WHERE "deleted_at" IS NULL AND "id" NOT IN (SELECT min("id") FROM "invoices" WHERE "deleted_at" IS NULL GROUP BY "order_id");--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "number" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "deadline" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "markup_percent" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "url" text;--> statement-breakpoint
ALTER TABLE "carrier_invoices" ALTER COLUMN "url" DROP NOT NULL;--> statement-breakpoint
UPDATE "carrier_invoices" SET "status" = CASE "status" WHEN 'received' THEN 'unprocessed' WHEN 'processed' THEN 'paid' ELSE "status" END;--> statement-breakpoint
UPDATE "carrier_invoices" SET "status" = 'unprocessed' WHERE "status" NOT IN ('unprocessed', 'blocked', 'flagged', 'validated', 'disputed', 'paid');--> statement-breakpoint
-- A carrier sends each number once: later duplicates are set aside as deleted.
UPDATE "carrier_invoices" SET "deleted_at" = now() WHERE "deleted_at" IS NULL AND "id" NOT IN (SELECT min("id") FROM "carrier_invoices" WHERE "deleted_at" IS NULL GROUP BY "carrier_id", lower("invoice_number"));--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_number_key" UNIQUE("number");--> statement-breakpoint
CREATE UNIQUE INDEX "carrier_invoices_live_number" ON "carrier_invoices" ("carrier_id",lower("invoice_number")) WHERE "deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_live_order" ON "invoices" ("order_id") WHERE "deleted_at" is null;--> statement-breakpoint
ALTER TABLE "invoice_adjustments" ADD CONSTRAINT "invoice_adjustments_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "invoice_communications" ADD CONSTRAINT "invoice_communications_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "invoice_communications" ADD CONSTRAINT "invoice_communications_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "carrier_invoices" ADD CONSTRAINT "carrier_invoices_status" CHECK ("status" in ('unprocessed', 'blocked', 'flagged', 'validated', 'disputed', 'paid'));--> statement-breakpoint
ALTER TABLE "carrier_invoices" ADD CONSTRAINT "carrier_invoices_amount_not_negative" CHECK ("amount" >= 0);--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_accounting_contact" CHECK (("accounting_contact_name" is null) = ("accounting_contact_email" is null) and ("accounting_contact_name" is null) = ("accounting_contact_phone" is null));--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_status" CHECK ("status" in ('drafted', 'finalized', 'sent', 'blocked', 'flagged', 'partial payment received', 'disputed', 'paid'));--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_amount_not_negative" CHECK ("amount" >= 0);--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_markup_not_negative" CHECK ("markup_percent" >= 0);