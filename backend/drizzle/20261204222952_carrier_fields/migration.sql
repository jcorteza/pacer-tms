ALTER TABLE "carriers" RENAME COLUMN "carrier_number" TO "fmcsa_number";--> statement-breakpoint
ALTER TABLE "carriers" RENAME COLUMN "carrier_number_type" TO "fmcsa_type";--> statement-breakpoint
ALTER TABLE "carriers" DROP CONSTRAINT "carriers_number_type";--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "scac" text;--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "preferred" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "modes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "routes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "rate" numeric(12,2);--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "rate_unit" text;--> statement-breakpoint
ALTER TABLE "carriers" ADD COLUMN "minimum_charge" numeric(12,2);--> statement-breakpoint
CREATE UNIQUE INDEX "carriers_live_name" ON "carriers" (lower("name")) WHERE "deleted_at" is null;--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_fmcsa_type" CHECK ("fmcsa_type" in ('usdot', 'mc'));--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_scac" CHECK ("scac" ~ '^[A-Z]{2,4}$');--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_modes" CHECK ("modes" <@ array['Road FTL', 'Road LTL', 'Reefer', 'Drayage', 'Rail intermodal', 'Ocean FCL', 'Ocean LCL', 'Air']::text[]);--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_service_levels" CHECK ("service_levels" <@ array['ground', 'expedited', 'air', 'ocean', 'freight forwarding']::text[]);--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_rate_unit" CHECK ("rate_unit" in ('mile', 'container', 'kg', 'cwt', 'move'));--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_rate_has_unit" CHECK ("rate" is null or "rate_unit" is not null);--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_rate_not_negative" CHECK ("rate" >= 0);--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_minimum_not_negative" CHECK ("minimum_charge" >= 0);