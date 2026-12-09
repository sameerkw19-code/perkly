-- The counter kit is no longer part of any plan sold through Polar (Polar sells digital products only). Businesses that
-- signed up to a plan that included it before this change still get it: they are marked here, and only they become owed.
ALTER TABLE businesses ADD COLUMN kit_promised INTEGER NOT NULL DEFAULT 0;
UPDATE businesses SET kit_promised = 1
 WHERE kit_due IS NULL
   AND id IN (SELECT business FROM subscriptions WHERE commit_start IS NOT NULL AND status IN ('trialing', 'active', 'past_due'));
