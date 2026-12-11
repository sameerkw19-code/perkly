-- Perkly Workshops (program 'workshops'): classes and workshops. The business keeps groups, each with a schedule of
-- sessions; it registers the participants itself (no public sign-up), and each participant gets a wallet card with the
-- next session, attendance, the sessions left and the next payment date. A participant is a customers row of the
-- business; the business takes attendance per session and sends messages to a group.
CREATE TABLE ws_groups (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  name TEXT NOT NULL,
  teacher TEXT,
  place TEXT,
  -- Weekdays of the regular meetings, Sunday = 0 ("0,3" = Sundays and Wednesdays). Empty: sessions added by hand.
  days TEXT NOT NULL DEFAULT '',
  -- Start time ("17:00", Israel time) and length in minutes.
  time TEXT NOT NULL,
  minutes INTEGER NOT NULL DEFAULT 60,
  -- The first day of the course ("2026-12-13") and its last day, or none (an ongoing class).
  start_date TEXT NOT NULL,
  end_date TEXT,
  -- A course of a fixed number of sessions (stops after that many), or none.
  sessions_total INTEGER,
  -- As written ("320 ₪ לחודש"), shown on the back of the card.
  price TEXT,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX ws_groups_business ON ws_groups(business, archived);

-- One meeting of a group. Regular meetings come from the schedule; the business can add, move or cancel one.
CREATE TABLE ws_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  grp TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  -- When it starts (UTC), for the reminders and the "next session" on the card.
  starts_at TEXT NOT NULL,
  place TEXT,
  note TEXT,
  -- 'schedule' (from the weekly schedule) or 'manual' (added by the business).
  source TEXT NOT NULL DEFAULT 'schedule',
  canceled TEXT,
  created TEXT NOT NULL
);
CREATE INDEX ws_sessions_grp ON ws_sessions(grp, starts_at);
CREATE INDEX ws_sessions_time ON ws_sessions(starts_at) WHERE canceled IS NULL;

-- Attendance: one row per participant per session the business marked (present = 1 or absent = 0).
CREATE TABLE ws_attendance (
  session TEXT NOT NULL,
  customer TEXT NOT NULL,
  business TEXT NOT NULL,
  present INTEGER NOT NULL,
  created TEXT NOT NULL,
  created_by TEXT,
  PRIMARY KEY (session, customer)
);
CREATE INDEX ws_attendance_customer ON ws_attendance(customer, present);

-- The participant: their group, the card's private key (card_hash = sha256(key)), and a contact (usually a parent).
ALTER TABLE customers ADD COLUMN ws_group TEXT;
ALTER TABLE customers ADD COLUMN ws_key TEXT;
ALTER TABLE customers ADD COLUMN ws_contact TEXT;
ALTER TABLE customers ADD COLUMN ws_phone TEXT;
CREATE INDEX customers_ws_group ON customers(ws_group) WHERE ws_group IS NOT NULL;
CREATE UNIQUE INDEX customers_ws_key ON customers(ws_key) WHERE ws_key IS NOT NULL;

-- The business's phone for participants, on the back of every card.
ALTER TABLE businesses ADD COLUMN ws_phone TEXT;

-- Reminders before every session (days before at a time, or hours before), set once by the business.
CREATE TABLE ws_reminders (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  days INTEGER,
  at TEXT,
  hours INTEGER,
  text TEXT NOT NULL,
  email INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX ws_reminders_business ON ws_reminders(business, archived);
-- A reminder goes once per session.
CREATE TABLE ws_reminder_sent (
  reminder TEXT NOT NULL,
  session TEXT NOT NULL,
  sent TEXT NOT NULL,
  PRIMARY KEY (reminder, session)
);

-- Messages the business sent to a group (or to everyone), for its history.
CREATE TABLE ws_messages (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  grp TEXT,
  text TEXT NOT NULL,
  recipients INTEGER NOT NULL,
  emailed INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  created_by TEXT
);
CREATE INDEX ws_messages_business ON ws_messages(business, created);

-- The class attendance card moves into Perkly Workshops. Its participants keep their cards, their payment date and
-- their attendance history; they have no group until the business puts them in one.
UPDATE businesses SET program = 'workshops' WHERE program = 'attendance';
