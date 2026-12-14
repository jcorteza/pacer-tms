-- Users who already exist get a placeholder; the default is dropped so new users must supply a value.
ALTER TABLE "users" ADD COLUMN "title" text NOT NULL DEFAULT 'Unassigned';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "title" DROP DEFAULT;--> statement-breakpoint
-- Users who already exist get a placeholder; the default is dropped so new users must supply a value.
ALTER TABLE "users" ADD COLUMN "location" text NOT NULL DEFAULT 'Unassigned';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "location" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "manager_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_manager_id_users_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_not_own_manager" CHECK ("manager_id" <> "id");