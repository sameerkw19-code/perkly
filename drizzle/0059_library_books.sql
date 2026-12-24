-- The library: its list of books (a number and a title each), the book a loan is for, the reader's last name and
-- full date of birth, and the librarian's reminder settings (JSON; NULL = a week before, the day before, the day).
CREATE TABLE books (
  id TEXT PRIMARY KEY NOT NULL,
  business TEXT NOT NULL,
  number TEXT NOT NULL,
  title TEXT NOT NULL,
  created TEXT NOT NULL,
  archived TEXT
);
CREATE UNIQUE INDEX books_number ON books(business, number COLLATE NOCASE) WHERE archived IS NULL;
CREATE INDEX books_business ON books(business, archived);
ALTER TABLE loans ADD COLUMN book TEXT;
ALTER TABLE loans ADD COLUMN book_no TEXT;
CREATE INDEX loans_book ON loans(book) WHERE returned IS NULL;
ALTER TABLE customers ADD COLUMN last_name TEXT;
ALTER TABLE customers ADD COLUMN birth_date TEXT;
ALTER TABLE businesses ADD COLUMN loan_remind TEXT;
