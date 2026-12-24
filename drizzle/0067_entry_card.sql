-- The entry card (program 'entry'): a membership for pools, gyms, country clubs and the like.
-- A member enters while their season is valid (customers.due_date = the last day, unlimited entries), or with
-- prepaid entries (pass_left / pass_until, as on the pass card). Guests use prepaid guest entries (guests_left),
-- or pay at the desk. One card can hold a family (entry_members). The gate shows a photo so staff can see who it is.
ALTER TABLE customers ADD COLUMN guests_left INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN photo TEXT;
-- Warn at the gate when the same card came in this many minutes ago (0 = off), so a card isn't passed around.
ALTER TABLE businesses ADD COLUMN entry_repass INTEGER NOT NULL DEFAULT 30;
CREATE TABLE entry_members (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  customer TEXT NOT NULL,
  name TEXT NOT NULL,
  photo TEXT,
  created TEXT NOT NULL,
  removed TEXT
);
CREATE INDEX entry_members_customer ON entry_members(customer, removed);
-- Member photos are personal: kept apart from the public card images (assets), shown only to the business's team
-- and on the member's own card.
CREATE TABLE member_photos (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  customer TEXT NOT NULL,
  member TEXT,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  data BLOB NOT NULL,
  created TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE INDEX member_photos_customer ON member_photos(customer);
-- Entries today at the gate (kind 'enter'), counted per business.
CREATE INDEX IF NOT EXISTS events_business_kind ON events(business, kind, created);
