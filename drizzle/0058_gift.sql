-- A gift from the owner on a balance or points card: the message the customer got (shown on the iPhone pass and sent
-- to Google Wallet), when, and the business's own wording for the next gift.
ALTER TABLE customers ADD COLUMN gift_msg TEXT;
ALTER TABLE customers ADD COLUMN gift_at TEXT;
ALTER TABLE businesses ADD COLUMN gift_text TEXT;
