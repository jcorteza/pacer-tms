ALTER TABLE "shifts" ADD COLUMN "preset" text;--> statement-breakpoint
-- Shifts already saved get the preset starting closest to them on their warehouse's clock.
UPDATE "shifts" SET "preset" = CASE
  WHEN ("shifts"."starts_at" AT TIME ZONE "warehouse_codes"."timezone")::time < '07:00' THEN 'early'
  WHEN ("shifts"."starts_at" AT TIME ZONE "warehouse_codes"."timezone")::time <= '11:00' THEN 'mid'
  ELSE 'late'
END
FROM "warehouse_codes" WHERE "warehouse_codes"."id" = "shifts"."warehouse_id";--> statement-breakpoint
ALTER TABLE "shifts" ALTER COLUMN "preset" SET NOT NULL;