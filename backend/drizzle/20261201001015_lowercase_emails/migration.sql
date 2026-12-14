-- Emails are now saved in lowercase, so lowercase the ones already stored or those users couldn't sign in.
-- Fails on the unique email constraint if two accounts differ only by capitals or spaces; resolve those first.
UPDATE "users" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));
