-- Opening hours (JSON per weekday, Sunday first; null = closed). Messages to customers go out only while the business
-- is open. NULL: every day 08:00-22:00.
ALTER TABLE businesses ADD COLUMN open_hours TEXT;
-- When the customer last got a birthday greeting (shown on the iPhone pass that day, and "sent" in the staff's list).
ALTER TABLE customers ADD COLUMN bday_at TEXT;
-- iPhone notifications waiting for the business to open: one row per customer, or per business (a message to all).
CREATE TABLE apple_later (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  customer TEXT,
  not_before TEXT NOT NULL
);
CREATE INDEX apple_later_due ON apple_later(not_before);
