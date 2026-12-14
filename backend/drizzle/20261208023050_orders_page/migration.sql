CREATE TABLE "order_items" (
	"order_id" integer,
	"item_id" integer,
	"quantity" integer NOT NULL,
	CONSTRAINT "order_items_pkey" PRIMARY KEY("order_id","item_id"),
	CONSTRAINT "order_items_quantity" CHECK ("quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "orders" RENAME COLUMN "po" TO "client_reference";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_address_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "client_reference" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "shipping_addresses" ADD CONSTRAINT "shipping_addresses_client_id" UNIQUE("client_id","id");--> statement-breakpoint
-- An existing order goes to its shipments' address, or else to one of its client's. Only sample data exists.
UPDATE "orders" SET "delivery_address_id" = coalesce(
  (SELECT "delivery_address_id" FROM "shipments" WHERE "shipments"."order_id" = "orders"."id" ORDER BY "shipments"."id" LIMIT 1),
  (SELECT "id" FROM "shipping_addresses" WHERE "shipping_addresses"."client_id" = "orders"."client_id" ORDER BY "id" LIMIT 1));--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "delivery_address_id" SET NOT NULL;--> statement-breakpoint
-- What an existing order is for is what its shipments carry.
INSERT INTO "order_items" ("order_id", "item_id", "quantity")
  SELECT "order_id", "item_id", sum("item_count") FROM "shipments" GROUP BY "order_id", "item_id";--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_item_id_items_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_delivery_address_fkey" FOREIGN KEY ("client_id","delivery_address_id") REFERENCES "shipping_addresses"("client_id","id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_status" CHECK ("status" in ('open', 'in progress', 'closed', 'fulfilled', 'flagged'));