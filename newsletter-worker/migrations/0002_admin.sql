-- For the admin app's Subscribers screen (src/admin.js).
--   source           how the address came onto the list: site (the sign-up form), manual (the team added it for a person who asked) or import
--   unsubscribed_at  when the reader left, in Unix seconds like the other times here; empty for a reader who left before this column existed
ALTER TABLE subscribers ADD COLUMN source TEXT NOT NULL DEFAULT 'site';
ALTER TABLE subscribers ADD COLUMN unsubscribed_at INTEGER;
