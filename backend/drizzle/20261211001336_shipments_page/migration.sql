CREATE TABLE "shipment_stops" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shipment_stops_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"shipment_id" integer NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"latitude" numeric(9,6) NOT NULL,
	"longitude" numeric(9,6) NOT NULL,
	CONSTRAINT "shipment_stops_position" UNIQUE("shipment_id","position"),
	CONSTRAINT "shipment_stops_position_from_one" CHECK ("position" >= 1),
	CONSTRAINT "shipment_stops_latitude" CHECK ("latitude" between -90 and 90),
	CONSTRAINT "shipment_stops_longitude" CHECK ("longitude" between -180 and 180)
);
--> statement-breakpoint
ALTER TABLE "shipments" DROP CONSTRAINT "shipments_carrier_invoice_id_carrier_invoices_id_fkey";--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "container" text;--> statement-breakpoint
UPDATE "items" SET "container" = 'alone';--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "container" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "mode" text;--> statement-breakpoint
UPDATE "shipments" SET "mode" = 'Road FTL';--> statement-breakpoint
ALTER TABLE "shipments" ALTER COLUMN "mode" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "pickup_warehouse_id" integer;--> statement-breakpoint
ALTER TABLE "carrier_invoices" ADD CONSTRAINT "carrier_invoices_carrier_id" UNIQUE("carrier_id","id");--> statement-breakpoint
ALTER TABLE "shipment_stops" ADD CONSTRAINT "shipment_stops_shipment_id_shipments_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id");--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_pickup_warehouse_id_warehouse_codes_id_fkey" FOREIGN KEY ("pickup_warehouse_id") REFERENCES "warehouse_codes"("id");--> statement-breakpoint
-- An invoice may only be linked to a shipment of its own carrier; links that aren't are dropped.
UPDATE "shipments" SET "carrier_invoice_id" = NULL WHERE "carrier_invoice_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "carrier_invoices" ci WHERE ci."id" = "shipments"."carrier_invoice_id" AND ci."carrier_id" = "shipments"."carrier_id");--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_carrier_invoice_fkey" FOREIGN KEY ("carrier_id","carrier_invoice_id") REFERENCES "carrier_invoices"("carrier_id","id");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_container" CHECK ("container" in ('box', 'crate', 'pallet', 'alone'));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_status" CHECK ("status" in ('pending', 'incoming', 'in transit', 'arrived', 'delayed', 'flagged', 'delivered'));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_mode" CHECK ("mode" in ('Road FTL', 'Road LTL', 'Reefer', 'Drayage', 'Rail intermodal', 'Ocean FCL', 'Ocean LCL', 'Air'));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_container" CHECK ("container" in ('box', 'crate', 'pallet', 'alone'));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_item_count" CHECK ("item_count" > 0);--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_invoice_has_carrier" CHECK ("carrier_invoice_id" is null or "carrier_id" is not null);