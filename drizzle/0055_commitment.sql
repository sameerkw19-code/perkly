-- The one-year commitment plan: when it started (the first charge), until when an early cancellation keeps charging,
-- and whether the subscription is now set to end (by the rules, or by the owner after the commitment).
ALTER TABLE subscriptions ADD COLUMN commit_start TEXT;
ALTER TABLE subscriptions ADD COLUMN commit_hold TEXT;
ALTER TABLE subscriptions ADD COLUMN commit_ending INTEGER;
