-- A library signs in with its email or its library code (for example the town's postal code, 20190), set by Perkly.
ALTER TABLE businesses ADD COLUMN lib_code TEXT;
CREATE UNIQUE INDEX businesses_lib_code ON businesses(lib_code) WHERE lib_code IS NOT NULL;
