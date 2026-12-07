-- "My Library": libraries pay outside the site. Perkly sets the contract's last day, what happens after it
-- (continue or freeze), and can freeze access now. The admins are told before the end (lib_alerted: for which date).
ALTER TABLE businesses ADD COLUMN lib_until TEXT;
ALTER TABLE businesses ADD COLUMN lib_after TEXT NOT NULL DEFAULT 'freeze';
ALTER TABLE businesses ADD COLUMN lib_frozen TEXT;
ALTER TABLE businesses ADD COLUMN lib_alerted TEXT;
-- Lending rules: most books a reader may have (0 = no limit), no new loans while a book is late, and how many
-- days a reserved book waits for its reader once it is back.
ALTER TABLE businesses ADD COLUMN loan_max_books INTEGER NOT NULL DEFAULT 0;
ALTER TABLE businesses ADD COLUMN loan_block_late INTEGER NOT NULL DEFAULT 0;
ALTER TABLE businesses ADD COLUMN hold_days INTEGER NOT NULL DEFAULT 3;
-- A book's details and how many copies the library has.
ALTER TABLE books ADD COLUMN author TEXT;
ALTER TABLE books ADD COLUMN category TEXT;
ALTER TABLE books ADD COLUMN shelf TEXT;
ALTER TABLE books ADD COLUMN isbn TEXT;
ALTER TABLE books ADD COLUMN copies INTEGER NOT NULL DEFAULT 1;
CREATE INDEX books_isbn ON books(business, isbn) WHERE archived IS NULL AND isbn IS NOT NULL;
-- Reservations: a reader waits for a book that is out. When a copy comes back the first one waiting is told,
-- and the copy waits for them (ready) until a date; then it is lent to them (done), or the hold is canceled.
CREATE TABLE holds (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  book TEXT NOT NULL,
  customer TEXT NOT NULL,
  created TEXT NOT NULL,
  ready TEXT,
  until TEXT,
  done TEXT,
  canceled TEXT
);
CREATE INDEX holds_book ON holds(book, created) WHERE done IS NULL AND canceled IS NULL;
CREATE INDEX holds_customer ON holds(customer) WHERE done IS NULL AND canceled IS NULL;
CREATE INDEX holds_business ON holds(business) WHERE done IS NULL AND canceled IS NULL;
-- A family: a child reader under a parent's phone (the child's phone is the parent's with "#2", "#3"...).
ALTER TABLE customers ADD COLUMN parent TEXT;
-- A message for the reader's wallet (a reserved book is back), like the gift's.
ALTER TABLE customers ADD COLUMN lib_msg TEXT;
ALTER TABLE customers ADD COLUMN lib_msg_at TEXT;
-- Stock-taking: the librarian scans the books on the shelves; the books not seen (and not out) are missing.
CREATE TABLE stock_counts (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  started TEXT NOT NULL,
  finished TEXT,
  by_user TEXT,
  note TEXT
);
CREATE INDEX stock_counts_business ON stock_counts(business, started);
CREATE TABLE stock_seen (
  count_id TEXT NOT NULL,
  book TEXT NOT NULL,
  seen TEXT NOT NULL,
  PRIMARY KEY (count_id, book)
);
-- History: loans by book and by reader (returned ones too).
CREATE INDEX loans_book_all ON loans(book, created);
CREATE INDEX loans_customer_all ON loans(customer, created);
