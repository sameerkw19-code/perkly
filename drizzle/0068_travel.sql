-- Perkly Travel (program 'travel'): a travel agency sends each passenger a card for their trip, in the wallet and
-- by email. The card is the passenger's trip folder (flight, dates, hotel, the agency's phone and a private link to
-- the trip PDF), not the airline's boarding pass. Each passenger is a customers row of the agency, tied to a trip.
CREATE TABLE trips (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  -- The agency's booking number, shown to the agent only.
  ref TEXT,
  dest TEXT NOT NULL,
  -- The outbound flight: date ("2026-12-20") and time ("06:15", local at the departure airport), airports (codes).
  out_flight TEXT,
  out_from TEXT,
  out_to TEXT,
  out_date TEXT NOT NULL,
  out_time TEXT,
  -- The flight back (optional).
  ret_flight TEXT,
  ret_from TEXT,
  ret_to TEXT,
  ret_date TEXT,
  ret_time TEXT,
  hotel TEXT,
  notes TEXT,
  -- The trip PDF (trip_files), deleted 30 days after the trip ends.
  file TEXT,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX trips_business ON trips(business, out_date);
CREATE INDEX trips_out ON trips(out_date) WHERE archived IS NULL;
-- The PDF, in parts (a database value holds at most about 2 MB).
CREATE TABLE trip_files (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  trip TEXT NOT NULL,
  name TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  parts INTEGER NOT NULL,
  created TEXT NOT NULL
);
CREATE TABLE trip_file_parts (
  file TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (file, idx)
);
-- The passenger: their trip, the private key of their trip page (/t/<key>, also the QR on the pass) and an
-- optional email for the link and messages. No passport numbers are kept.
ALTER TABLE customers ADD COLUMN trip TEXT;
ALTER TABLE customers ADD COLUMN trip_key TEXT;
ALTER TABLE customers ADD COLUMN email TEXT;
ALTER TABLE customers ADD COLUMN trip_sent TEXT;
CREATE UNIQUE INDEX customers_trip_key ON customers(trip_key);
CREATE INDEX customers_trip ON customers(trip);
-- The agency's phone for travelers, on the back of the card and on the trip page.
ALTER TABLE businesses ADD COLUMN travel_phone TEXT;
-- Reminders the agency sets once, sent to every trip at their time: a number of days before or after the departure
-- or return date at a time of day, or a number of hours before the flight. Wallet notification, and email if chosen.
CREATE TABLE trip_reminders (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  anchor TEXT NOT NULL,
  days INTEGER,
  at TEXT,
  hours INTEGER,
  text TEXT NOT NULL,
  email INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX trip_reminders_business ON trip_reminders(business);
CREATE TABLE trip_reminder_sent (
  reminder TEXT NOT NULL,
  trip TEXT NOT NULL,
  sent TEXT NOT NULL,
  PRIMARY KEY (reminder, trip)
);
-- Messages the agency sent to all its travelers or a group (by flight, departure date, return date, destination).
CREATE TABLE trip_messages (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  text TEXT NOT NULL,
  filter TEXT NOT NULL,
  recipients INTEGER NOT NULL,
  emailed INTEGER NOT NULL,
  created TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE INDEX trip_messages_business ON trip_messages(business, created);
