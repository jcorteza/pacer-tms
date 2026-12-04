ALTER TABLE "clients" DROP CONSTRAINT "clients_payment_terms";--> statement-breakpoint
ALTER TABLE "clients" DROP COLUMN "payment_terms";--> statement-breakpoint
ALTER TABLE "clients" ALTER COLUMN "billing_contact" DROP NOT NULL;