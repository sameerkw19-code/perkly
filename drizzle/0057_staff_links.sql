-- One staff link for several workers: how many may join with it, and how many did. A link is used up when the last
-- one joins (then `used` is set, as for a single-use link).
ALTER TABLE invites ADD COLUMN max_uses INTEGER NOT NULL DEFAULT 1;
ALTER TABLE invites ADD COLUMN uses INTEGER NOT NULL DEFAULT 0;
