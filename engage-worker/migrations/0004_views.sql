-- Page views for the admin app (src/presence.js): numbers only, nothing about a visitor.
-- `views` holds today's pages and is emptied each night; `view_days` keeps one number a day.
CREATE TABLE views (
  day  TEXT NOT NULL,     -- YYYY-MM-DD, East Africa time
  path TEXT NOT NULL,
  n    INTEGER NOT NULL,
  PRIMARY KEY (day, path)
) WITHOUT ROWID;
CREATE TABLE view_days (
  day   TEXT PRIMARY KEY,
  views INTEGER NOT NULL
);
