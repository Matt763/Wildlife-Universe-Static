-- Wildlife Universe newsletter (Cloudflare D1). Emails only; no IP addresses, no tracking.
CREATE TABLE subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',      -- pending (not confirmed yet), confirmed, unsubscribed
  created_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  last_mail_at INTEGER,                         -- last confirmation mail, to send at most one a day
  last_digest INTEGER NOT NULL DEFAULT 0        -- id of the newest digest this reader has been sent
);
CREATE INDEX idx_subscribers_status ON subscribers (status, last_digest);

-- articles the Worker has already looked at (their guid in rss.xml)
CREATE TABLE seen_posts (guid TEXT PRIMARY KEY, seen_at INTEGER NOT NULL);

-- one row per email that went out as "new articles"; done = 1 when every confirmed reader has it
CREATE TABLE digests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  items TEXT NOT NULL,                          -- JSON: the articles shown in the email
  extra INTEGER NOT NULL DEFAULT 0,             -- how many more articles are only mentioned
  done INTEGER NOT NULL DEFAULT 0
);

-- short-lived counters for the sign-up rate limit (hashed network, no address stored); cleaned out daily
CREATE TABLE limits (k TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX idx_limits ON limits (k, ts);

-- emails sent per UTC day, to stay under the sending plan's daily limit
CREATE TABLE daily (day TEXT PRIMARY KEY, sent INTEGER NOT NULL DEFAULT 0);
