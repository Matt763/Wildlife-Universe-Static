-- Paging through a very busy article. Both listings ask for "the next rows after this one" in a fixed order, so each gets an index
-- in exactly that order and the database never sorts or skips rows, however many comments an article holds.
--   conversations of an article, newest first:  WHERE slug = ? AND parent_id IS NULL ORDER BY created DESC, id DESC
--   replies of a conversation, oldest first:    WHERE parent_id = ? ORDER BY created, id
CREATE INDEX IF NOT EXISTS idx_comments_tops    ON comments (slug, created DESC, id DESC) WHERE parent_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_comments_replies ON comments (parent_id, created, id);
DROP INDEX IF EXISTS idx_comments_parent;  -- idx_comments_replies starts with the same column and replaces it
