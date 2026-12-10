-- Sign-up starts with the visitor's contact details (name, phone, business), saved at once as a lead, so Perkly can
-- call back anyone who stopped half-way. `source`: 'contact' (the "talk to us" form) or 'start' (the sign-up).
-- `business_id`: set when that sign-up created its business (then paid or not shows in /admin/leads).
ALTER TABLE leads ADD COLUMN source TEXT NOT NULL DEFAULT 'contact';
ALTER TABLE leads ADD COLUMN updated TEXT;
ALTER TABLE leads ADD COLUMN business_id TEXT;
CREATE INDEX leads_source ON leads(source, created);
