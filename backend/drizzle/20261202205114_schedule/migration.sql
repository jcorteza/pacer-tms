CREATE TABLE "shifts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shifts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"deleted_at" timestamp with time zone,
	"user_id" uuid NOT NULL,
	"warehouse_id" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	CONSTRAINT "shifts_ends_after_start" CHECK ("ends_at" > "starts_at"),
	CONSTRAINT "shifts_at_most_18_hours" CHECK ("ends_at" - "starts_at" <= interval '18 hours')
);
--> statement-breakpoint
CREATE TABLE "time_off" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "time_off_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	CONSTRAINT "time_off_type" CHECK ("type" in ('vacation', 'sick', 'leave')),
	CONSTRAINT "time_off_dates" CHECK ("end_date" >= "start_date")
);
--> statement-breakpoint
CREATE TABLE "user_statuses" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "user_statuses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL UNIQUE,
	"status" text NOT NULL,
	CONSTRAINT "user_statuses_status" CHECK ("status" in ('on_shift', 'training', 'lunch', 'break', 'off'))
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "warehouse_id" integer;--> statement-breakpoint
-- A site with an unrecognised state stops the whole migration, rather than getting a guessed time zone.
DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(format('%s (state "%s")', "name", "state"), ', ') INTO bad FROM "warehouse_codes"
    WHERE "state" NOT IN ('AK', 'AL', 'AR', 'AZ', 'CA', 'CO', 'CT', 'DC', 'DE', 'FL', 'GA', 'HI', 'IA', 'ID', 'IL', 'IN', 'KS', 'KY', 'LA', 'MA', 'MD', 'ME', 'MI', 'MN', 'MO', 'MS', 'MT', 'NC', 'ND', 'NE', 'NH', 'NJ', 'NM', 'NV', 'NY', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VA', 'VT', 'WA', 'WI', 'WV', 'WY');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Fix the state of these warehouses, then migrate again: %', bad;
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "warehouse_codes" ADD COLUMN "timezone" text;--> statement-breakpoint
-- Existing sites get their state's main time zone.
UPDATE "warehouse_codes" SET "timezone" = CASE
  WHEN "state" IN ('CT', 'DC', 'DE', 'FL', 'GA', 'IN', 'KY', 'MA', 'MD', 'ME', 'MI', 'NC', 'NH', 'NJ', 'NY', 'OH', 'PA', 'RI', 'SC', 'VA', 'VT', 'WV') THEN 'America/New_York'
  WHEN "state" IN ('AL', 'AR', 'IA', 'IL', 'KS', 'LA', 'MN', 'MO', 'MS', 'ND', 'NE', 'OK', 'SD', 'TN', 'TX', 'WI') THEN 'America/Chicago'
  WHEN "state" IN ('CO', 'MT', 'NM', 'UT', 'WY') THEN 'America/Denver'
  WHEN "state" IN ('ID') THEN 'America/Boise'
  WHEN "state" IN ('AZ') THEN 'America/Phoenix'
  WHEN "state" IN ('CA', 'NV', 'OR', 'WA') THEN 'America/Los_Angeles'
  WHEN "state" IN ('AK') THEN 'America/Anchorage'
  WHEN "state" IN ('HI') THEN 'Pacific/Honolulu'
END;--> statement-breakpoint
ALTER TABLE "warehouse_codes" ALTER COLUMN "timezone" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "shifts_warehouse_start" ON "shifts" ("warehouse_id","starts_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_warehouse_id_warehouse_codes_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_codes"("id");--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_warehouse_id_warehouse_codes_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_codes"("id");--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_statuses" ADD CONSTRAINT "user_statuses_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;