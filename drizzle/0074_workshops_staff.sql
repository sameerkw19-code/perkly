-- Perkly Workshops: the team (instructors and coaches), the class ("חוג") a group belongs to, and messages to a class
-- or to everyone an instructor teaches. A class has several groups, one per day and hour; a participant belongs to one
-- group, so their card shows their own days and times.
CREATE TABLE ws_staff (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  -- As the business calls it ("מאמן", "מדריכה").
  role TEXT,
  -- Their color in the weekly calendar ("#7C5CFF").
  color TEXT NOT NULL,
  created TEXT NOT NULL,
  archived TEXT
);
CREATE INDEX ws_staff_business ON ws_staff(business, archived);

-- The class a group belongs to ("שחייה"), and the instructor who teaches it (ws_staff.id). The old free-text teacher
-- stays for groups made before.
ALTER TABLE ws_groups ADD COLUMN course TEXT;
ALTER TABLE ws_groups ADD COLUMN staff TEXT;
CREATE INDEX ws_groups_staff ON ws_groups(staff) WHERE staff IS NOT NULL;

-- Who a message went to, for its history: a group (grp), a whole class (course) or an instructor's groups (staff).
ALTER TABLE ws_messages ADD COLUMN course TEXT;
ALTER TABLE ws_messages ADD COLUMN staff TEXT;
