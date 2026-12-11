-- The lead center (/admin/leads). Every sign-up is followed from its first step, so Perkly sees where each visitor stopped.
-- `stage`: the last step a sign-up finished (contact, kind, card, design, account, business). Only moves forward.
--   Paying is read from subscriptions, not stored here.
-- `status` (already there, default 'new'): Perkly's own follow-up: new, waiting, handled, customer, not_interested.
-- `program`: the card type the visitor picked. `card`: the card they designed (JSON: reward, target, palette, pct).
-- `notes`: Perkly's notes. `help_at`: when the visitor asked Perkly to help (call them). `consent_at`: when they agreed
-- to marketing (consent_marketing = 1). `kind` (already there) now also holds the sign-up's type of business.
ALTER TABLE leads ADD COLUMN stage TEXT;
ALTER TABLE leads ADD COLUMN program TEXT;
ALTER TABLE leads ADD COLUMN card TEXT;
ALTER TABLE leads ADD COLUMN notes TEXT;
ALTER TABLE leads ADD COLUMN help_at TEXT;
ALTER TABLE leads ADD COLUMN consent_at TEXT;
-- Sign-ups so far: those with a business got that far; the others gave their details.
UPDATE leads SET stage = CASE WHEN business_id IS NOT NULL THEN 'business' ELSE 'contact' END WHERE source = 'start';
-- A returning visitor (same phone) continues their earlier sign-up instead of starting a new row.
CREATE INDEX leads_phone ON leads(phone, source);
