-- Wildlife Universe comments and reactions (Cloudflare D1 / SQLite).
-- No email addresses are stored. A visitor is a random id kept in their own browser (cid); the network is stored only as a salted hash that changes every day.

CREATE TABLE IF NOT EXISTS posts (
  slug    TEXT PRIMARY KEY,
  created INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS post_stats (
  slug      TEXT PRIMARY KEY,
  comments  INTEGER NOT NULL DEFAULT 0,
  r_like    INTEGER NOT NULL DEFAULT 0,
  r_amazed  INTEGER NOT NULL DEFAULT 0,
  r_sad     INTEGER NOT NULL DEFAULT 0,
  r_angry   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT NOT NULL,
  parent_id   INTEGER,
  name        TEXT NOT NULL,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | spam | deleted (a blank tombstone that keeps its replies in place)
  created     INTEGER NOT NULL,
  ip_hash     TEXT,
  cid         TEXT,
  flag        TEXT,                              -- why the automatic screen held it (moderator only)
  team        INTEGER NOT NULL DEFAULT 0,        -- 1 = a reply written by the editorial team
  manage_hash TEXT,                              -- SHA-256 of the secret that lets the author edit or delete (the secret itself is never stored)
  edited_at   INTEGER,
  prev_body   TEXT,                              -- text before the last edit (moderator only)
  likes       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_comments_slug   ON comments (slug, status, created);
CREATE INDEX IF NOT EXISTS idx_comments_status ON comments (status, created);
CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments (parent_id);
CREATE INDEX IF NOT EXISTS idx_comments_cid    ON comments (cid, status);

CREATE TABLE IF NOT EXISTS reactions (
  slug    TEXT NOT NULL,
  cid     TEXT NOT NULL,
  type    TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (slug, cid)
);

CREATE TABLE IF NOT EXISTS comment_likes (
  comment_id INTEGER NOT NULL,
  voter      TEXT NOT NULL,
  created    INTEGER NOT NULL,
  PRIMARY KEY (comment_id, voter)
);
CREATE INDEX IF NOT EXISTS idx_comment_likes_voter ON comment_likes (voter);

-- rate-limit counters: a key, how many times, when the count may be forgotten
CREATE TABLE IF NOT EXISTS hits (
  k       TEXT PRIMARY KEY,
  n       INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hits_expires ON hits (expires);
