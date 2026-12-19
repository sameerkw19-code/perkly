-- Perkly Clinic and Perkly Vet: product packages on top of the existing card, online booking and the vet's pet file.
-- A business in one of them keeps its card program (Clinic: the appointments card; Vet: the periodic-treatment card with
-- the pet file); `suite` only says which product it belongs to (its control center page, its own sign-in page and words).
ALTER TABLE businesses ADD COLUMN suite TEXT;
-- Asking clients for a review a few hours after a visit (off until the owner turns it on and gives the review link).
-- review_hours: how long after the visit (1 to 24). Sent only to clients who agreed to receive updates, at most once
-- in 120 days per client.
ALTER TABLE businesses ADD COLUMN review_on INTEGER NOT NULL DEFAULT 0;
ALTER TABLE businesses ADD COLUMN review_url TEXT;
ALTER TABLE businesses ADD COLUMN review_hours INTEGER NOT NULL DEFAULT 3;
-- The vet's reminders after a vaccine or treatment's date passed without it being given (a week and three weeks
-- after). Off by default, so businesses already on the pet file get nothing new until they turn it on.
ALTER TABLE businesses ADD COLUMN recall_on INTEGER NOT NULL DEFAULT 0;
-- When the client was last asked for a review.
ALTER TABLE customers ADD COLUMN review_at TEXT;
CREATE INDEX IF NOT EXISTS businesses_suite ON businesses(suite);
