-- Perkly Travel, around the client: each client of an agency has a file with a number, the family (each person with
-- their own passport details, an encrypted passport photo and their own flights), the deals (a trip: destination,
-- dates, price, insurance), the payments, the documents and everything sent to them. Flights are watched against
-- real flight data; a change shows on the client's file and goes to the people on that flight.
--
-- Sensitive values (ID numbers, passport numbers, passport photos and documents) are encrypted with the key in the
-- TRAVEL_DATA_KEY secret before they are written ("v1:" + base64 of IV and AES-GCM ciphertext). Only the last
-- digits are kept in the clear, to show and to search. Every opening of a sensitive value is logged.

CREATE TABLE trv_clients (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  -- The agency's client number, from 1001.
  number INTEGER NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  address TEXT,
  notes TEXT,
  -- Flight updates by SMS (to the client's phone and the travelers'), by default on.
  sms INTEGER NOT NULL DEFAULT 1,
  marketing INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  created_by TEXT,
  archived TEXT
);
CREATE UNIQUE INDEX trv_clients_number ON trv_clients(business, number);
CREATE INDEX trv_clients_business ON trv_clients(business, updated);

-- The people of a client: the client himself ('self') and his family or companions.
CREATE TABLE trv_people (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  client TEXT NOT NULL,
  relation TEXT NOT NULL DEFAULT 'self',
  -- As in the passport (Latin letters), and the Hebrew name if different.
  name TEXT NOT NULL,
  name_latin TEXT,
  birth_date TEXT,
  phone TEXT,
  email TEXT,
  id_enc TEXT,
  id_last4 TEXT,
  passport_enc TEXT,
  passport_last4 TEXT,
  passport_country TEXT,
  passport_expiry TEXT,
  -- The passport photo (trv_files), deleted PHOTO_KEEP_DAYS after the person's last trip ended.
  passport_photo TEXT,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX trv_people_client ON trv_people(client);
CREATE INDEX trv_people_business ON trv_people(business, id_last4);

-- A deal is a trip of the client: it lives in the existing trips table (its passengers' wallet cards hang on it).
ALTER TABLE trips ADD COLUMN client TEXT;
ALTER TABLE trips ADD COLUMN status TEXT NOT NULL DEFAULT 'booked';
-- The price to the client, in agorot.
ALTER TABLE trips ADD COLUMN price INTEGER;
-- Travel insurance: 'yes', 'no', or NULL when not known yet; the insurer and the policy number.
ALTER TABLE trips ADD COLUMN insurance TEXT;
ALTER TABLE trips ADD COLUMN insurer TEXT;
ALTER TABLE trips ADD COLUMN policy TEXT;
CREATE INDEX trips_client ON trips(client);

-- The flights of a deal, any number of them (connections too), each with its own travelers.
CREATE TABLE trv_flights (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  trip TEXT NOT NULL,
  -- 'out' for flights there, 'ret' for flights back, 'other' for anything else.
  leg TEXT NOT NULL DEFAULT 'out',
  -- "LY381": the airline's code and the number.
  ident TEXT NOT NULL,
  -- The departure date at the airport of departure, and the scheduled local times ("07:40").
  dep_date TEXT NOT NULL,
  dep_time TEXT,
  from_code TEXT,
  to_code TEXT,
  arr_date TEXT,
  arr_time TEXT,
  -- What the flight data says now (local times "2026-06-14 07:55" at each airport, and UTC instants).
  status TEXT NOT NULL DEFAULT 'scheduled',
  dep_sched TEXT,
  dep_est TEXT,
  dep_act TEXT,
  arr_sched TEXT,
  arr_est TEXT,
  arr_act TEXT,
  dep_utc TEXT,
  arr_utc TEXT,
  dep_terminal TEXT,
  dep_gate TEXT,
  arr_terminal TEXT,
  arr_gate TEXT,
  baggage TEXT,
  dep_tz TEXT,
  arr_tz TEXT,
  -- Which source answered last, its id for the flight, and the push alert set up with it.
  source TEXT,
  source_ref TEXT,
  alert_id TEXT,
  checked TEXT,
  next_check TEXT,
  changed TEXT,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX trv_flights_trip ON trv_flights(trip);
CREATE INDEX trv_flights_check ON trv_flights(next_check) WHERE archived IS NULL;
CREATE INDEX trv_flights_business ON trv_flights(business, dep_date);

CREATE TABLE trv_flight_people (
  flight TEXT NOT NULL,
  person TEXT NOT NULL,
  PRIMARY KEY (flight, person)
);
CREATE INDEX trv_flight_people_person ON trv_flight_people(person);

-- What changed in a flight, and how many people were told.
CREATE TABLE trv_flight_events (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  flight TEXT NOT NULL,
  kind TEXT NOT NULL,
  before TEXT,
  after TEXT,
  text TEXT NOT NULL,
  told INTEGER NOT NULL DEFAULT 0,
  seen TEXT,
  at TEXT NOT NULL
);
CREATE INDEX trv_flight_events_business ON trv_flight_events(business, at);
CREATE INDEX trv_flight_events_flight ON trv_flight_events(flight, at);

-- The passenger's wallet card belongs to a person (one card per person per deal).
ALTER TABLE customers ADD COLUMN trv_person TEXT;
CREATE INDEX customers_trv_person ON customers(trv_person);

-- The client's account: charges (what the client owes) and payments and refunds (what came in or went back). A
-- record only: no card is charged from here and no tax invoice is issued.
CREATE TABLE trv_ledger (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  client TEXT NOT NULL,
  trip TEXT,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method TEXT,
  date TEXT NOT NULL,
  reference TEXT,
  note TEXT,
  created TEXT NOT NULL,
  created_by TEXT,
  voided TEXT,
  voided_by TEXT
);
CREATE INDEX trv_ledger_client ON trv_ledger(client, date);

-- Documents and passport photos, encrypted, in parts.
CREATE TABLE trv_files (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  client TEXT NOT NULL,
  person TEXT,
  trip TEXT,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  parts INTEGER NOT NULL,
  created TEXT NOT NULL,
  created_by TEXT,
  delete_after TEXT
);
CREATE INDEX trv_files_client ON trv_files(client);
CREATE TABLE trv_file_parts (
  file TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (file, idx)
);

-- Who opened what sensitive value, and when.
CREATE TABLE trv_access (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  client TEXT NOT NULL,
  person TEXT,
  what TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX trv_access_client ON trv_access(client, at);

-- Everything sent to a client's people: flight changes, reminders, messages; by wallet, email or SMS.
CREATE TABLE trv_notices (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  client TEXT,
  person TEXT,
  flight TEXT,
  channel TEXT NOT NULL,
  dest TEXT,
  status TEXT NOT NULL,
  error TEXT,
  text TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX trv_notices_client ON trv_notices(client, at);
CREATE INDEX trv_notices_business ON trv_notices(business, at);

-- The agency's SMS sender name (3 to 11 letters or digits, as registered with the SMS provider).
ALTER TABLE businesses ADD COLUMN travel_sms_from TEXT;
-- The flight data budget: queries used this month by the agency (reset each month).
CREATE TABLE trv_usage (
  month TEXT NOT NULL,
  source TEXT NOT NULL,
  queries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (month, source)
);
