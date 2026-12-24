-- "On the site now" for the admin app, and the number of real readers of each day (src/presence.js).
-- No address is stored: `who` is a hash of the network, the browser, a secret salt and the day, so a reader cannot be followed
-- from one day to the next. `net` is the same without the browser, only to cap what one network can add.
CREATE TABLE presence (
  who  TEXT PRIMARY KEY,
  net  TEXT NOT NULL,
  day  TEXT NOT NULL,     -- YYYY-MM-DD, East Africa time
  path TEXT NOT NULL,     -- the page last read
  seen INTEGER NOT NULL   -- ms
);
CREATE INDEX presence_seen ON presence (seen);
CREATE INDEX presence_net ON presence (net);
CREATE TABLE presence_days (
  day     TEXT PRIMARY KEY,
  readers INTEGER NOT NULL
);
