-- Evently (program 'evently'): events and parties, stand-up and shows. The organizer builds an event with ticket
-- sections (standing, or numbered seats in rows on a map of the hall), the audience reserves on a public page, the
-- organizer marks the order paid (no card payments in this first version), and each ticket is a wallet card that the
-- door scans once. A ticket is also a customers row of the organizer (for the wallet), with its own private key.
CREATE TABLE evt_events (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT,
  venue TEXT,
  address TEXT,
  about TEXT,
  -- The day and the start time (Israel time), the doors opening time, and the start in UTC.
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  doors TEXT,
  starts_at TEXT NOT NULL,
  -- draft (not on sale), on_sale, closed (no more reservations), canceled.
  status TEXT NOT NULL DEFAULT 'draft',
  -- The public page: /e/<public_key>.
  public_key TEXT NOT NULL,
  -- An unpaid reservation is released after this many hours; at most this many tickets in one order.
  hold_hours INTEGER NOT NULL DEFAULT 48,
  max_per_order INTEGER NOT NULL DEFAULT 10,
  -- How to pay (a bank transfer, Bit, at the box office...), shown to the buyer after reserving.
  pay_note TEXT,
  -- The map of the hall: a background picture (evt_maps), drawn behind the sections.
  map TEXT,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX evt_events_business ON evt_events(business, starts_at);
CREATE UNIQUE INDEX evt_events_key ON evt_events(public_key);

-- A section of tickets: standing ('ga', up to `capacity`) or numbered seats ('seats': `rows` rows of `per_row` seats,
-- rows lettered from A or numbered from 1). Price in agorot. Its place on the map: x, y, w, h in percent.
CREATE TABLE evt_sections (
  id TEXT PRIMARY KEY NOT NULL,
  event TEXT NOT NULL,
  business TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#7558E8',
  capacity INTEGER,
  rows INTEGER,
  per_row INTEGER,
  row_start TEXT NOT NULL DEFAULT 'A',
  x REAL NOT NULL DEFAULT 10,
  y REAL NOT NULL DEFAULT 30,
  w REAL NOT NULL DEFAULT 80,
  h REAL NOT NULL DEFAULT 50,
  position INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX evt_sections_event ON evt_sections(event, position);

-- The numbered seats of a seated section. `blocked`: not for sale (technical, held back by the organizer).
CREATE TABLE evt_seats (
  id TEXT PRIMARY KEY NOT NULL,
  event TEXT NOT NULL,
  section TEXT NOT NULL,
  row_label TEXT NOT NULL,
  seat_no INTEGER NOT NULL,
  ri INTEGER NOT NULL,
  si INTEGER NOT NULL,
  blocked INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX evt_seats_place ON evt_seats(section, ri, si);
CREATE INDEX evt_seats_event ON evt_seats(event);

-- An order: who reserved, how many tickets, and its state: reserved (waiting for payment, until hold_until),
-- paid, canceled, expired. `key`: the buyer's private link (/o/<key>). `request`: the page's id for this order,
-- so a repeat (a lost answer) never makes a second order.
CREATE TABLE evt_orders (
  id TEXT PRIMARY KEY NOT NULL,
  event TEXT NOT NULL,
  business TEXT NOT NULL,
  ref TEXT NOT NULL,
  key TEXT NOT NULL,
  request TEXT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  status TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  tickets INTEGER NOT NULL DEFAULT 0,
  hold_until TEXT,
  source TEXT NOT NULL DEFAULT 'public',
  note TEXT,
  consent_terms TEXT,
  consent_marketing INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  paid_at TEXT,
  paid_by TEXT,
  canceled_at TEXT
);
CREATE INDEX evt_orders_event ON evt_orders(event, status, created);
CREATE UNIQUE INDEX evt_orders_key ON evt_orders(key);
CREATE UNIQUE INDEX evt_orders_request ON evt_orders(request) WHERE request IS NOT NULL;
CREATE INDEX evt_orders_hold ON evt_orders(hold_until) WHERE status = 'reserved';

-- One ticket: its section and seat (none for standing), its number, its state (reserved until the order is paid,
-- valid, canceled) and when it came in. `customer`: its customers row (the wallet card, card_hash = sha256(key)).
CREATE TABLE evt_tickets (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL,
  event TEXT NOT NULL,
  business TEXT NOT NULL,
  section TEXT NOT NULL,
  seat TEXT,
  number TEXT NOT NULL,
  holder TEXT NOT NULL,
  customer TEXT NOT NULL,
  status TEXT NOT NULL,
  entered TEXT,
  created TEXT NOT NULL
);
CREATE INDEX evt_tickets_order ON evt_tickets(order_id);
CREATE INDEX evt_tickets_event ON evt_tickets(event, section, status);
CREATE UNIQUE INDEX evt_tickets_customer ON evt_tickets(customer);
CREATE UNIQUE INDEX evt_tickets_number ON evt_tickets(event, number);
-- A seat is sold once: two buyers racing for the same seat can't both get it.
CREATE UNIQUE INDEX evt_tickets_seat ON evt_tickets(seat) WHERE seat IS NOT NULL AND status <> 'canceled';

-- Every scan at the door, with its result (in, already in, unpaid, canceled, another event, unknown).
-- `id` is the door's id for the scan, so a repeat (a lost answer) is answered the same and counted once.
CREATE TABLE evt_scans (
  id TEXT PRIMARY KEY NOT NULL,
  event TEXT NOT NULL,
  business TEXT NOT NULL,
  ticket TEXT,
  result TEXT NOT NULL,
  at TEXT NOT NULL,
  by TEXT
);
CREATE INDEX evt_scans_event ON evt_scans(event, at);

-- The hall's picture (PNG, JPEG or WebP, up to 1.5 MB).
CREATE TABLE evt_maps (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  event TEXT NOT NULL,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created TEXT NOT NULL
);

-- The ticket's private key (the card's secret) on its customers row.
ALTER TABLE customers ADD COLUMN evt_key TEXT;
CREATE UNIQUE INDEX customers_evt_key ON customers(evt_key) WHERE evt_key IS NOT NULL;
