ALTER TABLE "carriers" DROP CONSTRAINT "carriers_service_levels";--> statement-breakpoint
-- ground, expedited and air have new names; ocean and freight forwarding are modes and services, not levels.
UPDATE "carriers" SET "service_levels" = array_remove(array_remove(
  array_replace(array_replace(array_replace("service_levels", 'ground', 'Standard'), 'expedited', 'Expedited'), 'air', 'Express'),
  'ocean'), 'freight forwarding');--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_service_levels" CHECK ("service_levels" <@ array['Standard', 'Expedited', 'Same-day', 'Threshold', 'White glove', 'Deferred', 'Express', 'Express direct']::text[]);
