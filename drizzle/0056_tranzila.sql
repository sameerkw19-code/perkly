-- Tranzila (Israeli card processing) next to Polar. A subscription row says which provider runs it (NULL: Polar).
-- With Tranzila, Perkly itself charges each period: `current_period_end` is when the next charge is due.
ALTER TABLE subscriptions ADD COLUMN provider TEXT;
-- Set when the owner cancels: no charges from this time on, and the subscription ends then.
ALTER TABLE subscriptions ADD COLUMN ends_at TEXT;
-- Failed charges in a row, when to try again, and a claim so two overlapping runs never charge twice.
ALTER TABLE subscriptions ADD COLUMN fails INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscriptions ADD COLUMN next_try TEXT;
ALTER TABLE subscriptions ADD COLUMN charging TEXT;

-- The saved card: Tranzila's token (not the card number), its expiry and last 4 digits, and the standing order
-- reference that later charges point to.
CREATE TABLE tz_cards (
  business TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id),
  token TEXT NOT NULL,
  exp_month INTEGER NOT NULL,
  exp_year INTEGER NOT NULL,
  last4 TEXT,
  sto_ref INTEGER,
  card_txn TEXT,
  created TEXT NOT NULL,
  updated TEXT NOT NULL
);

-- Every charge attempt: a period's charge or a manual one from the admin.
CREATE TABLE tz_charges (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL REFERENCES businesses(id),
  kind TEXT NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL,
  txn_id TEXT,
  auth_number TEXT,
  error TEXT,
  note TEXT,
  by_user TEXT,
  created TEXT NOT NULL
);
CREATE INDEX tz_charges_business ON tz_charges(business, created);
