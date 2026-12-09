-- The events card (program 'events'): the company's events, and each member's booking at an event (lib/events.ts).
-- `seats` 0 = no limit. `price` is shown as written ("50 ₪"); an event with a price waits for the payment, made outside Perkly.
CREATE TABLE ev_shows (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '',
  seats INTEGER NOT NULL DEFAULT 0,
  price TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  per_booking INTEGER NOT NULL DEFAULT 10,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  canceled TEXT
);
CREATE INDEX ev_shows_business ON ev_shows(business, starts_at);

-- One member's places at one event. status: waiting | unpaid | confirmed | canceled. `source`: member | staff.
CREATE TABLE ev_bookings (
  id TEXT PRIMARY KEY NOT NULL,
  show TEXT NOT NULL,
  business TEXT NOT NULL,
  customer TEXT NOT NULL,
  seats INTEGER NOT NULL,
  status TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'member',
  paid TEXT,
  entered TEXT,
  reminded TEXT,
  created TEXT NOT NULL,
  updated TEXT NOT NULL
);
CREATE INDEX ev_bookings_show ON ev_bookings(show, status, created);
CREATE INDEX ev_bookings_customer ON ev_bookings(customer, status);
-- A member has at most one live booking per event (more places = a bigger booking).
CREATE UNIQUE INDEX ev_bookings_one ON ev_bookings(show, customer) WHERE status <> 'canceled';
