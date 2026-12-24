-- After a purchase on a balance card, the business can send "thanks, you earned X for your next purchase" to the
-- card on the customer's phone (off until the owner turns it on in the card's messages). The last purchase's earning
-- and time are kept on the customer so the iPhone pass can show the message (and notify) for a few days.
ALTER TABLE customers ADD COLUMN buy_earned INTEGER;
ALTER TABLE customers ADD COLUMN buy_at TEXT;
