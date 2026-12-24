// Wildlife Universe comments + reactions API.  Cloudflare Worker + D1 (SQLite).  No dependencies.
// Ported from the owner's other site (Mayobe Bros), without e-mail addresses, reply e-mails, Turnstile and stats.
//
//   GET  /v1/stats?slugs=a,b,c              counts for many articles at once (browser-cached 10 s)
//   GET  /v1/posts/:slug[?before=CURSOR&rl=N&cid=ID]  approved comments (newest conversation first, 20 conversations a page with up to N replies each;
//                                           `more` + `cursor` when another page exists; ?offset=N still works for older pages)
//   GET  /v1/comments/:id/replies[?after=CURSOR]  the replies of one conversation, oldest first, 20 a page
//                                           + counts + `liked` (ids of comments this visitor liked) + `mine` (their reaction), both only with a valid cid
//   POST /v1/posts/:slug/react              { cid, type: "like"|"amazed"|"sad"|"angry"|null }
//   POST /v1/posts/:slug/comments           { name, body, parent?, cid, website (honeypot), ts } -> { ok, status, comment, id, token }
//                                           `token` is the commenter's secret to edit or delete this comment; it is shown once (only its SHA-256 is stored)
//   POST /v1/comments/:id/edit              { token, body }       within 30 minutes, until it has a reply; the screen runs again
//   POST /v1/comments/:id/delete            { token }             a comment with replies stays as "This comment was deleted."
//   POST /v1/comments/:id/like              { cid, on: true|false }
//   GET  /v1/admin/comments?status=pending  (Authorization: Bearer ADMIN_TOKEN)
//   GET  /v1/admin/comments/feed?since=<id>&limit=<n>   for the admin app: comments newer than `since` of any status, no names:
//                                           { rows, latest, more, counts: { pending, needsReply } } (no `since` = a baseline with no rows)
//   GET  /v1/admin/comments/inbox?view=pending|needs_reply|all&before=<id>&limit=<n>   the admin app's list, newest first:
//                                           { view, rows, next, counts } (both in src/comment-feed.js)
//   POST /v1/here, POST /v1/view, GET /v1/admin/live   who is reading now, the readers of each day and the page views (src/presence.js)
//   GET  /v1/admin/post-stats?limit=<1..200>   the figures of the articles, for the admin app (default 100; another limit is a 400):
//                                           { totals: { comments, like, amazed, sad, angry }, posts: [{ slug, comments, like, amazed, sad, angry }] }
//                                           totals are of every article; posts are those with a reaction or a comment, most reactions first
//   POST /v1/admin/comments/:id             { action: "approve" | "spam" | "delete" }
//   POST /v1/admin/reply                    { parent, body, name? }  a published reply from the team (shows a Team badge)
//
// A comment is screened automatically (src/moderation.js: English + Swahili abusive words, scam lines, contact details, shouting). A clean
// comment is published at once; a flagged one is held as "pending" until the owner approves it. Set AUTO_APPROVE to "false" to hold every comment.
// If RESEND_API_KEY, OWNER_EMAIL and MAIL_FROM are all set, the owner also gets a plain-text e-mail when a comment is held.

import { screen, looksLikeTeam } from './moderation.js';
import { SLUG_RE, TOKEN_RE, CID_RE, now, reply, fail, sha, ipHash, same, newToken, readJson, hit, hitCount, siteOrigin } from './util.js';
import { humanOk } from './turnstile.js';
import { commentFeed, commentInbox } from './comment-feed.js';
import { hereRoute, viewRoute, liveNow, rollPresence } from './presence.js';

export const REACTIONS = ['like', 'amazed', 'sad', 'angry'];
const COL = { like: 'r_like', amazed: 'r_amazed', sad: 'r_sad', angry: 'r_angry' };
const COMMENT_PAGE = 20; // conversations per GET /v1/posts/:slug
const REPLY_PAGE = 20;   // replies per GET /v1/comments/:id/replies, and the most a page may ask for with each conversation (?rl=)
const REPLY_MAX = 200;   // replies sent with a conversation when the page does not say how many it wants
const LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|info|biz|xyz|top|click|link|ru|cn|tk|ml|ga|cf|gq|io|app|site|online|shop|store)\b|t\.me\/|bit\.ly)/i;
// Words the visitor sees. One neutral wording per class of problem, so an answer never says which check failed or whether anything exists.
const NOT_FOUND = 'Comment not found.'; // a wrong token, a missing comment, a team comment: all the same, so nothing can be probed
const TRY_LATER = 'Too many attempts. Try again later.';
const NOT_SENT = 'Could not send. Try again.';
const NO_EDIT = 'Comment can no longer be edited.'; // pending, has a reply, or past the edit window: one answer for all three

function origins(env) {
  return String(env.ALLOWED_ORIGINS || 'https://www.wildlifeuniverse.org,https://wildlifeuniverse.org').split(',').map((s) => s.trim()).filter(Boolean);
}
function corsFor(request, env) {
  const o = request.headers.get('Origin');
  if (!o || !origins(env).includes(o)) return {};
  return { 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400' };
}

// The comment with this id, only if `token` is its owner's token and it is still approved or pending; otherwise null.
// The supplied token is hashed even when the id does not exist, so the time taken does not reveal whether a comment exists.
async function ownerRow(env, id, token) {
  const given = typeof token === 'string' ? token : '';
  const givenHash = await sha(given);
  const row = Number.isSafeInteger(id) && id > 0
    ? await env.DB.prepare('SELECT id, slug, parent_id, status, created, body, cid, ip_hash, name, edited_at, manage_hash FROM comments WHERE id = ?').bind(id).first()
    : null;
  const match = same(givenHash, row?.manage_hash || '0'.repeat(64)); // a comment with no hash (from the team) is compared with zeros and never matches
  if (!row || !TOKEN_RE.test(given) || !row.manage_hash || !match || !['approved', 'pending'].includes(row.status)) return null;
  const { manage_hash, ...own } = row; // the hash never leaves this function
  return own;
}
// A reply counts when it is approved or still waiting for review.
async function hasReplies(env, id) {
  return !!(await env.DB.prepare("SELECT 1 AS ok FROM comments WHERE parent_id = ? AND status IN ('approved', 'pending') LIMIT 1").bind(id).first());
}
// Removes a deleted-comment tombstone once no approved or pending reply is left under it. One statement, so it is safe if two run together.
async function purgeIfOrphan(env, parentId) {
  if (!parentId) return;
  await env.DB.prepare("DELETE FROM comments WHERE id = ? AND status = 'deleted' AND NOT EXISTS (SELECT 1 FROM comments WHERE parent_id = ? AND status IN ('approved', 'pending'))").bind(parentId, parentId).run();
}

// Cleans a comment's name and text the way they are stored, and checks length and links. Shared by the create and edit routes.
const cleanName = (raw) => String(raw || '').normalize('NFKC').replace(/[\p{Cc}\p{Cf}]+/gu, '').replace(/\s+/g, ' ').trim(); // no invisible characters
const cleanText = (raw) => String(raw || '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '').replace(/\n{3,}/g, '\n\n').trim(); // no control characters
const lengthError = (label, value, min, max) => (!value ? `${label} is required.` : value.length < min ? `${label} is too short.` : value.length > max ? `${label} is too long.` : '');
function cleanComment(rawName, rawBody) {
  const name = cleanName(rawName);
  const body = cleanText(rawBody);
  const bad = lengthError('Name', name, 2, 50) || lengthError('Comment', body, 3, 1500);
  if (bad) return { error: bad };
  if (LINK_RE.test(name)) return { error: 'Name cannot contain links.' };
  if (LINK_RE.test(body)) return { error: 'Comment cannot contain links.' };
  return { name, body };
}

// The Worker has an admin token only when the secret is set and long enough to be one.
const adminSet = (env) => typeof env.ADMIN_TOKEN === 'string' && env.ADMIN_TOKEN.length >= 16;
async function isAdmin(request, env) {
  const t = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!adminSet(env)) return false;
  return same(await sha(t), await sha(env.ADMIN_TOKEN));
}
const ADMIN_GUESSES = 20; // wrong tokens from one caller in ten minutes; after that nothing from it is looked at until the next window
const ADMIN_CALLS = 600;  // calls with the right token from one caller in ten minutes: far more than the admin app or the command line make

// Only articles that exist can get comments: the site publishes its slugs in /data/slugs.json on every build.
async function slugKnown(env, slug) {
  if (!SLUG_RE.test(slug) || slug.length > 140) return false;
  if (await env.DB.prepare('SELECT 1 AS ok FROM posts WHERE slug = ?').bind(slug).first()) return true;
  let list;
  try {
    const r = await fetch(`${siteOrigin(env)}/data/slugs.json`, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!r.ok) return false;
    list = await r.json();
  } catch {
    return false;
  }
  if (!Array.isArray(list) || !list.includes(slug)) return false;
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO posts(slug, created) VALUES(?, ?)').bind(slug, now()),
    env.DB.prepare('INSERT OR IGNORE INTO post_stats(slug) VALUES(?)').bind(slug),
  ]);
  return true;
}

// A plain-text note to the owner when a comment is held. Sent after the answer is decided; it never changes the answer and never throws.
function alertOwner(env, ctx, c, reasons) {
  if (!env.RESEND_API_KEY || !env.OWNER_EMAIL || !env.MAIL_FROM) return;
  const job = (async () => {
    try {
      if (!(await hit(env, ctx, `alert:${new Date().toISOString().slice(0, 10)}`, 20, 90000))) return; // at most 20 a day
      const text = [`Open the admin app and choose Comments to approve, hide or delete it.`, `A comment is waiting for your review.`, ``, `Article: ${siteOrigin(env)}/search/?q=${encodeURIComponent(c.slug)}`, `Name: ${c.name}`, `Held because: ${reasons.join(', ')}`, ``, c.body.slice(0, 800), ``, `Approve it:  node tools/comments.mjs approve ${c.id}`, `Hide it:     node tools/comments.mjs spam ${c.id}`].join('\n');
      await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env.MAIL_FROM, to: [env.OWNER_EMAIL], subject: `Comment held for review (#${c.id})`, text }) });
    } catch (err) { console.error('owner alert failed', err && err.message ? err.message : err); }
  })();
  try { ctx?.waitUntil?.(job); } catch { /* nothing more to do */ }
}

async function approveHeld(env, row) {
  if (row.status === 'deleted') return 'deleted';
  if (row.status === 'approved') return 'already';
  const done = await env.DB.batch([
    env.DB.prepare("UPDATE comments SET status = 'approved' WHERE id = ? AND status = ? AND status IN ('pending', 'spam') RETURNING id").bind(row.id, row.status),
    env.DB.prepare('UPDATE post_stats SET comments = comments + 1 WHERE slug = ? AND changes() > 0').bind(row.slug), // must stay right after the row statement
  ]);
  if (!(done[0]?.results || []).length) return 'missing'; // it changed or was deleted while we looked
  return 'approved';
}

const statsOf = (r) => ({ c: r?.comments || 0, r: { like: r?.r_like || 0, amazed: r?.r_amazed || 0, sad: r?.r_sad || 0, angry: r?.r_angry || 0 } });
const STAT_COLS = 'slug, comments, r_like, r_amazed, r_sad, r_angry';
async function getStats(env, slug) {
  return statsOf(await env.DB.prepare(`SELECT ${STAT_COLS} FROM post_stats WHERE slug = ?`).bind(slug).first());
}

// The figures the admin app shows: the sums of every article, and the articles with at least one reaction or comment (most reactions
// first, then most comments, then by slug). Counters only: no table about readers is read.
const figuresOf = (r) => ({ comments: Number(r?.comments) || 0, like: Number(r?.r_like) || 0, amazed: Number(r?.r_amazed) || 0, sad: Number(r?.r_sad) || 0, angry: Number(r?.r_angry) || 0 });
async function postStats(env, limit) {
  const [sums, rows] = await env.DB.batch([
    env.DB.prepare('SELECT COALESCE(SUM(comments), 0) AS comments, COALESCE(SUM(r_like), 0) AS r_like, COALESCE(SUM(r_amazed), 0) AS r_amazed, COALESCE(SUM(r_sad), 0) AS r_sad, COALESCE(SUM(r_angry), 0) AS r_angry FROM post_stats'),
    env.DB.prepare(`SELECT ${STAT_COLS} FROM post_stats WHERE comments + r_like + r_amazed + r_sad + r_angry > 0 ORDER BY r_like + r_amazed + r_sad + r_angry DESC, comments DESC, slug ASC LIMIT ?`).bind(limit),
  ]);
  return { totals: figuresOf(sums.results?.[0]), posts: (rows.results || []).map((r) => ({ slug: String(r.slug), ...figuresOf(r) })) };
}

// The held-for-review reasons of a new or edited comment (empty = publish at once).
function screenReasons(env, name, body) {
  let reasons;
  try { reasons = [...screen(`${name}\n${body}`).reasons]; } catch (err) { console.error('screen failed', err && err.stack ? err.stack : err); reasons = ['screen-error']; } // fail closed
  if (String(env.AUTO_APPROVE).toLowerCase() === 'false') reasons.push('auto-approve-off');
  return reasons;
}

// What the public may see of a comment. A deleted comment that still has replies stays as a blank tombstone (its text and name were
// erased when it was deleted).
const COLS = 'id, parent_id, name, body, created, team, likes, edited_at, status';
const pub = (c) => c.status === 'deleted'
  ? { id: c.id, name: '', body: 'This comment was deleted.', at: c.created, deleted: true, likes: 0 }
  : { id: c.id, name: c.name, body: c.body, at: c.created, likes: c.likes || 0, ...(c.edited_at ? { edited: c.edited_at } : {}), ...(c.team ? { team: true } : {}) };
// "<created>.<id>" names one comment as the place a page starts after; anything else is refused
const cursorOf = (v) => { const m = /^(\d{1,16})\.(\d{1,15})$/.exec(v); return m ? [Number(m[1]), Number(m[2])] : null; };

/* ------------------------------------------------------------------ routes */
async function handle(request, env, ctx) {
  const cors = corsFor(request, env);
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (path === '/' || path === '/v1') return reply({ ok: true, service: 'wildlife-universe-engage' }, 200, cors, 'public, max-age=300');

  // Browsers always send Origin on cross-site POSTs. Refuse any that is not our site (the owner's command-line tool uses /v1/admin/ with a token instead).
  if (method === 'POST' && !path.startsWith('/v1/admin/')) {
    const o = request.headers.get('Origin');
    if (!o || !origins(env).includes(o)) return fail(NOT_SENT, 403, cors);
  }

  if (method === 'POST' && path === '/v1/here') return hereRoute(request, env, cors);
  if (method === 'POST' && path === '/v1/view') return viewRoute(request, env, cors);

  let m;
  if (method === 'GET' && path === '/v1/stats') {
    const slugs = (url.searchParams.get('slugs') || '').split(',').map((s) => s.trim()).filter((s) => SLUG_RE.test(s)).slice(0, 60);
    const out = {};
    if (slugs.length) {
      const rows = await env.DB.prepare(`SELECT ${STAT_COLS} FROM post_stats WHERE slug IN (${slugs.map(() => '?').join(',')})`).bind(...slugs).all();
      const by = Object.fromEntries((rows.results || []).map((r) => [r.slug, r]));
      for (const s of slugs) out[s] = statsOf(by[s]);
    }
    return reply(out, 200, cors, 'public, max-age=10');
  }

  // GET /v1/comments/:id/replies[?after=<created>.<id>]  the replies of one conversation, oldest first, REPLY_PAGE at a time
  if ((m = path.match(/^\/v1\/comments\/(\d{1,15})\/replies$/)) && method === 'GET') {
    const id = Number(m[1]);
    const after = url.searchParams.get('after');
    const at = after === null ? [0, 0] : cursorOf(after);
    if (!at) return fail('That page of replies does not exist.', 400, cors);
    const top = await env.DB.prepare("SELECT slug FROM comments WHERE id = ? AND parent_id IS NULL AND status IN ('approved', 'deleted')").bind(id).first();
    if (!top) return fail('Comment not found.', 404, cors);
    const rows = ((await env.DB.prepare(`SELECT ${COLS} FROM comments WHERE parent_id = ? AND status IN ('approved', 'deleted') AND (created > ? OR (created = ? AND id > ?)) ORDER BY created ASC, id ASC LIMIT ?`).bind(id, at[0], at[0], at[1], REPLY_PAGE + 1).all()).results || []);
    const more = rows.length > REPLY_PAGE, page = rows.slice(0, REPLY_PAGE), last = page[page.length - 1];
    return reply({ replies: page.map(pub), ...(more ? { more: true, cursor: `${last.created}.${last.id}` } : {}) }, 200, cors, 'no-cache');
  }

  if ((m = path.match(/^\/v1\/posts\/([^/]+)$/)) && method === 'GET') {
    const slug = m[1];
    if (!(await slugKnown(env, slug))) return fail('Article not found.', 404, cors);
    // Conversations (a comment with its replies) come newest first, COMMENT_PAGE at a time.
    //   ?before=<created>.<id>  the next page, from the `cursor` of the page before. It names the last conversation shown, so the database
    //                           goes straight there by index however deep the page is, and a comment posted meanwhile cannot shift the pages.
    //   ?offset=N               the older way to ask (pages already open in a browser still use it); slow far down and limited to 100,000.
    //   ?rl=N                   at most N replies with each conversation (1 to 20); the rest come from /v1/comments/:id/replies.
    //                           Without it a conversation carries up to REPLY_MAX replies. `replyCount` is always the true number.
    const before = url.searchParams.get('before');
    const at = before === null ? null : cursorOf(before);
    if (before !== null && !at) return fail('That page of comments does not exist.', 400, cors);
    const offset = at ? 0 : Math.min(100000, Math.max(0, Math.floor(Number(url.searchParams.get('offset'))) || 0));
    const rl = Math.floor(Number(url.searchParams.get('rl')));
    const perTop = rl >= 1 ? Math.min(REPLY_PAGE, rl) : REPLY_MAX;
    const TOPS = `SELECT ${COLS} FROM comments WHERE slug = ? AND parent_id IS NULL AND status IN ('approved', 'deleted')`;
    const topRows = ((at
      ? await env.DB.prepare(`${TOPS} AND (created < ? OR (created = ? AND id < ?)) ORDER BY created DESC, id DESC LIMIT ?`).bind(slug, at[0], at[0], at[1], COMMENT_PAGE + 1).all()
      : await env.DB.prepare(`${TOPS} ORDER BY created DESC, id DESC LIMIT ? OFFSET ?`).bind(slug, COMMENT_PAGE + 1, offset).all()).results || []);
    const more = topRows.length > COMMENT_PAGE;
    const pageRows = topRows.slice(0, COMMENT_PAGE);
    // the first replies of each conversation on this page, and how many each has: numbered per conversation, so one very long
    // conversation cannot use up the room of the others
    const replyRows = pageRows.length
      ? ((await env.DB.prepare(`SELECT * FROM (SELECT ${COLS}, ROW_NUMBER() OVER (PARTITION BY parent_id ORDER BY created ASC, id ASC) AS rn, COUNT(*) OVER (PARTITION BY parent_id) AS total FROM comments WHERE slug = ? AND parent_id IN (${pageRows.map(() => '?').join(',')}) AND status IN ('approved', 'deleted')) WHERE rn <= ? ORDER BY created ASC, id ASC`).bind(slug, ...pageRows.map((c) => c.id), perTop).all()).results || [])
      : [];
    const tops = pageRows.map((c) => ({ ...pub(c), replies: [], replyCount: 0 }));
    const byId = Object.fromEntries(tops.map((c) => [c.id, c]));
    for (const c of replyRows) if (byId[c.parent_id]) { byId[c.parent_id].replies.push(pub(c)); byId[c.parent_id].replyCount = c.total; }
    const last = pageRows[pageRows.length - 1];
    const cid = url.searchParams.get('cid') || '';
    const liked = CID_RE.test(cid)
      ? ((await env.DB.prepare("SELECT l.comment_id AS id FROM comment_likes l JOIN comments c ON c.id = l.comment_id WHERE l.voter = ? AND c.slug = ? AND c.status = 'approved'").bind(cid, slug).all()).results || []).map((r) => r.id)
      : null;
    // this visitor's own reaction (null = none); the key is absent without a valid visitor id
    const mine = CID_RE.test(cid) ? ((await env.DB.prepare('SELECT type FROM reactions WHERE slug = ? AND cid = ?').bind(slug, cid).first())?.type || null) : undefined;
    // always revalidate: a visitor who just reacted or whose comment was just approved must see it on reload
    return reply({ stats: await getStats(env, slug), comments: tops, ...(more ? { more: true, next: offset + pageRows.length, cursor: `${last.created}.${last.id}` } : {}), ...(liked ? { liked } : {}), ...(mine !== undefined ? { mine } : {}) }, 200, cors, 'no-cache');
  }

  if ((m = path.match(/^\/v1\/posts\/([^/]+)\/react$/)) && method === 'POST') {
    const slug = m[1];
    const b = await readJson(request);
    const type = b.type === null || b.type === undefined ? null : String(b.type);
    if (type !== null && !REACTIONS.includes(type)) return fail('Could not save reaction. Try again.', 400, cors);
    if (!CID_RE.test(String(b.cid || ''))) return fail('Could not save reaction. Try again.', 400, cors);
    const ih = await ipHash(request, env);
    if (!(await hit(env, ctx, `r:${ih}:${Math.floor(now() / 600000)}`, 60, 700))) return fail(TRY_LATER, 429, cors);
    if (!(await slugKnown(env, slug))) return fail('Article not found.', 404, cors);
    const old = (await env.DB.prepare('SELECT type FROM reactions WHERE slug = ? AND cid = ?').bind(slug, b.cid).first())?.type || null;
    if (old !== type) {
      const st = [];
      if (old) st.push(env.DB.prepare(`UPDATE post_stats SET ${COL[old]} = MAX(0, ${COL[old]} - 1) WHERE slug = ?`).bind(slug));
      if (type) {
        st.push(env.DB.prepare('INSERT INTO reactions(slug, cid, type, created) VALUES(?, ?, ?, ?) ON CONFLICT(slug, cid) DO UPDATE SET type = excluded.type, created = excluded.created').bind(slug, b.cid, type, now()));
        st.push(env.DB.prepare(`UPDATE post_stats SET ${COL[type]} = ${COL[type]} + 1 WHERE slug = ?`).bind(slug));
      } else st.push(env.DB.prepare('DELETE FROM reactions WHERE slug = ? AND cid = ?').bind(slug, b.cid));
      await env.DB.batch(st);
    }
    return reply({ stats: await getStats(env, slug), reaction: type }, 200, cors);
  }

  if ((m = path.match(/^\/v1\/posts\/([^/]+)\/comments$/)) && method === 'POST') {
    const slug = m[1];
    const b = await readJson(request);
    // bots: a filled hidden field or a form submitted faster than a person can type. Pretend it worked.
    if (b.website || (Number(b.ts) && now() - Number(b.ts) < 2500)) return reply({ ok: true, status: 'pending' }, 202, cors);
    if (!(await humanOk(env, b.tt))) return fail('Please wait a moment for the check to finish, then try again.', 400, cors);
    const clean = cleanComment(b.name, b.body);
    if (clean.error) return fail(clean.error, 400, cors);
    const { name, body } = clean;
    if (!CID_RE.test(String(b.cid || ''))) return fail(NOT_SENT, 400, cors);
    const ih = await ipHash(request, env);
    if (!(await hit(env, ctx, `c:${ih}:${Math.floor(now() / 3600000)}`, 5, 3700))) return fail(TRY_LATER, 429, cors);
    if (!(await slugKnown(env, slug))) return fail('Article not found.', 404, cors);
    let parent = null;
    if (b.parent) {
      parent = Number(b.parent);
      const p = Number.isSafeInteger(parent) ? await env.DB.prepare("SELECT id FROM comments WHERE id = ? AND slug = ? AND status = 'approved' AND parent_id IS NULL").bind(parent, slug).first() : null;
      if (!p) return fail('Could not post reply.', 400, cors);
    }
    const dup = await env.DB.prepare('SELECT 1 AS ok FROM comments WHERE slug = ? AND cid = ? AND body = ? AND created > ?').bind(slug, b.cid, body, now() - 600000).first();
    let status = dup ? 'duplicate' : 'pending';
    let shown = null;
    let newId = null;
    let token = null;
    if (!dup) {
      // automatic screen: flagged text, a visitor who was marked as spam before, or AUTO_APPROVE=false -> hold for review
      const reasons = screenReasons(env, name, body);
      if (looksLikeTeam(name)) reasons.push('impersonation'); // only the admin reply route may use a name that looks like the team
      if ((await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE (cid = ? OR ip_hash = ?) AND status = 'spam'").bind(b.cid, ih).first())?.n) reasons.push('earlier-spam');
      const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE cid = ? AND status = 'pending'").bind(b.cid).first();
      if (reasons.length && (pending?.n || 0) >= 5) return fail(TRY_LATER, 429, cors);
      status = reasons.length ? 'pending' : 'approved';
      const t = now();
      token = newToken(); // shown to the commenter once, in this response; only its hash is stored
      const row = await env.DB.prepare('INSERT INTO comments(slug, parent_id, name, body, status, created, ip_hash, cid, flag, manage_hash) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
        .bind(slug, parent, name, body, status, t, ih, b.cid, reasons.length ? reasons.join(', ').slice(0, 300) : null, await sha(token)).first();
      newId = row.id;
      if (status === 'approved') {
        await env.DB.prepare('UPDATE post_stats SET comments = comments + 1 WHERE slug = ?').bind(slug).run();
        shown = { id: row.id, name, body, at: t, parent, likes: 0 };
      } else alertOwner(env, ctx, { id: row.id, slug, name, body }, reasons);
    }
    // id and token only for a row that was really inserted (approved or held), so the browser can keep the token even when no comment is shown yet
    return reply({ ok: true, status, comment: shown, ...(newId ? { id: newId, token } : {}) }, status === 'approved' ? 201 : 202, cors);
  }

  if ((m = path.match(/^\/v1\/comments\/(\d+)\/edit$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await readJson(request);
    if (typeof b.token !== 'string' || !TOKEN_RE.test(b.token)) return fail(NOT_FOUND, 404, cors);
    const ih = await ipHash(request, env);
    const hour = Math.floor(now() / 3600000);
    if (!(await hit(env, ctx, `ed:${ih}:${hour}`, 20, 3700))) return fail(TRY_LATER, 429, cors);
    const row = await ownerRow(env, id, b.token);
    if (!row) return fail(NOT_FOUND, 404, cors);
    // counted per comment only once the owner is proven, so strangers guessing ids cannot lock the owner out
    if (!(await hit(env, ctx, `edc:${id}:${hour}`, 10, 3700))) return fail(TRY_LATER, 429, cors);
    if (row.status !== 'approved') return fail(NO_EDIT, 409, cors);
    if (await hasReplies(env, id)) return fail(NO_EDIT, 409, cors);
    const windowMin = Number(env.EDIT_WINDOW_MINUTES) > 0 ? Number(env.EDIT_WINDOW_MINUTES) : 30;
    if (now() - row.created > windowMin * 60000) return fail(NO_EDIT, 409, cors);
    const clean = cleanComment(row.name, b.body);
    if (clean.error) return fail(clean.error, 400, cors);
    const shown = (edited) => ({ id, body: clean.body, ...(edited ? { edited } : {}) });
    if (clean.body === row.body) return reply({ ok: true, status: 'approved', comment: shown(row.edited_at), stats: await getStats(env, row.slug) }, 200, cors); // nothing changed: write nothing
    const reasons = screenReasons(env, row.name, clean.body);
    if ((await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE (cid = ? OR ip_hash = ?) AND status = 'spam'").bind(row.cid, row.ip_hash).first())?.n) reasons.push('earlier-spam');
    const status = reasons.length ? 'pending' : 'approved';
    const t = now();
    // The write is conditional, so a request that raced with a spam/delete, a new reply or another edit changes nothing,
    // and the count is lowered only if that row changed.
    const st = [env.DB.prepare("UPDATE comments SET body = ?, prev_body = ?, edited_at = ?, status = ?, flag = ? WHERE id = ? AND status = 'approved' AND NOT EXISTS (SELECT 1 FROM comments WHERE parent_id = ? AND status IN ('approved', 'pending')) RETURNING id")
      .bind(clean.body, row.body, t, status, reasons.length ? reasons.join(', ').slice(0, 300) : null, id, id)];
    if (status === 'pending') st.push(env.DB.prepare('UPDATE post_stats SET comments = MAX(0, comments - 1) WHERE slug = ? AND changes() > 0').bind(row.slug));
    const done = await env.DB.batch(st);
    if (!(done[0]?.results || []).length) {
      if (await hasReplies(env, id)) return fail(NO_EDIT, 409, cors);
      return fail(NOT_FOUND, 404, cors);
    }
    if (status === 'pending') alertOwner(env, ctx, { id, slug: row.slug, name: row.name, body: clean.body }, reasons);
    return reply({ ok: true, status, comment: shown(t), stats: await getStats(env, row.slug) }, 200, cors);
  }

  if ((m = path.match(/^\/v1\/comments\/(\d+)\/delete$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await readJson(request);
    if (typeof b.token !== 'string' || !TOKEN_RE.test(b.token)) return fail(NOT_FOUND, 404, cors);
    const ih = await ipHash(request, env);
    if (!(await hit(env, ctx, `del:${ih}:${Math.floor(now() / 3600000)}`, 20, 3700))) return fail(TRY_LATER, 429, cors);
    // Each write only applies while the row is still in the status that was read (and still has / has no replies), and the count is lowered
    // only if that row really changed. If another request got there first, read again; after three tries answer the generic 404.
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await ownerRow(env, id, b.token); // approved or pending only, so a spam, deleted or team comment is the generic 404
      if (!row) return fail(NOT_FOUND, 404, cors);
      const replies = await hasReplies(env, id);
      const anyReply = "EXISTS (SELECT 1 FROM comments WHERE parent_id = ? AND status IN ('approved', 'pending'))";
      const st = [replies
        ? env.DB.prepare(`UPDATE comments SET status = 'deleted', name = '', body = '', manage_hash = NULL, prev_body = NULL, ip_hash = NULL, cid = NULL, flag = NULL, edited_at = NULL, likes = 0 WHERE id = ? AND status = ? AND ${anyReply} RETURNING id`).bind(id, row.status, id)
        : env.DB.prepare(`DELETE FROM comments WHERE id = ? AND status = ? AND NOT ${anyReply} RETURNING id`).bind(id, row.status, id)];
      if (row.status === 'approved') st.push(env.DB.prepare('UPDATE post_stats SET comments = MAX(0, comments - 1) WHERE slug = ? AND changes() > 0').bind(row.slug)); // must stay right after the row statement
      st.push(replies
        ? env.DB.prepare("DELETE FROM comment_likes WHERE comment_id = ? AND EXISTS (SELECT 1 FROM comments WHERE id = ? AND status = 'deleted')").bind(id, id)
        : env.DB.prepare('DELETE FROM comment_likes WHERE comment_id = ? AND NOT EXISTS (SELECT 1 FROM comments WHERE id = ?)').bind(id, id));
      const done = await env.DB.batch(st);
      if (!(done[0]?.results || []).length) continue;
      await purgeIfOrphan(env, row.parent_id);
      return reply({ ok: true, removed: replies ? 'tombstone' : 'deleted', stats: await getStats(env, row.slug) }, 200, cors);
    }
    return fail(NOT_FOUND, 404, cors);
  }

  if ((m = path.match(/^\/v1\/comments\/(\d+)\/like$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await readJson(request);
    if (!CID_RE.test(String(b.cid || '')) || typeof b.on !== 'boolean') return fail('Could not save like. Try again.', 400, cors);
    const ih = await ipHash(request, env);
    if (!(await hit(env, ctx, `l:${ih}:${Math.floor(now() / 600000)}`, 120, 700))) return fail(TRY_LATER, 429, cors);
    const row = Number.isSafeInteger(id) && id > 0 ? await env.DB.prepare("SELECT id, slug FROM comments WHERE id = ? AND status = 'approved'").bind(id).first() : null;
    if (!row) return fail(NOT_FOUND, 404, cors);
    // Every statement only applies while the comment is still approved. The like row is added with INSERT OR IGNORE (a double tap or a second tab is
    // "already liked", never an error), and the counter is then set from the rows themselves, so it equals the number of rows after any interleaving.
    const approved = "EXISTS (SELECT 1 FROM comments WHERE id = ? AND status = 'approved')";
    await env.DB.batch([
      b.on
        ? env.DB.prepare(`INSERT OR IGNORE INTO comment_likes(comment_id, voter, created) SELECT ?, ?, ? WHERE ${approved}`).bind(id, b.cid, now(), id)
        : env.DB.prepare(`DELETE FROM comment_likes WHERE comment_id = ? AND voter = ? AND ${approved}`).bind(id, b.cid, id),
      env.DB.prepare("UPDATE comments SET likes = (SELECT COUNT(*) FROM comment_likes WHERE comment_id = ?) WHERE id = ? AND status = 'approved'").bind(id, id),
    ]);
    const after = await env.DB.prepare("SELECT likes FROM comments WHERE id = ? AND status = 'approved'").bind(id).first();
    if (!after) return fail(NOT_FOUND, 404, cors); // hidden or deleted while we worked
    return reply({ ok: true, likes: after.likes, liked: b.on }, 200, cors);
  }

  /* ------------------------------------------------------------- moderation (owner only, Bearer ADMIN_TOKEN) */
  if (path.startsWith('/v1/admin/')) {
    if (!adminSet(env)) return fail('Unauthorized.', 401, cors); // no admin token on the Worker = no admin at all, and nothing to count
    // Two limits per caller, each counted in its own ten-minute window (the window is part of the key, so a new one starts from nothing).
    // Wrong tokens are counted before the token is looked at: once a caller has ADMIN_GUESSES of them, even the right token waits for the
    // next window. Calls with the right token only have a generous ceiling.
    const ih = await ipHash(request, env);
    const win = Math.floor(now() / 600000);
    if ((await hitCount(env, `admx:${ih}:${win}`)) >= ADMIN_GUESSES) return fail(TRY_LATER, 429, cors);
    if (!(await isAdmin(request, env))) {
      await hit(env, ctx, `admx:${ih}:${win}`, ADMIN_GUESSES, 700);
      return fail('Unauthorized.', 401, cors);
    }
    if (!(await hit(env, ctx, `adm:${ih}:${win}`, ADMIN_CALLS, 700))) return fail(TRY_LATER, 429, cors);
    if (method === 'GET' && path === '/v1/admin/comments') {
      const status = ['pending', 'approved', 'spam'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'pending';
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 50));
      const rows = await env.DB.prepare('SELECT id, slug, parent_id, name, body, prev_body, edited_at, status, created, flag FROM comments WHERE status = ? ORDER BY created DESC LIMIT ?').bind(status, limit).all();
      return reply({ comments: rows.results || [] }, 200, cors);
    }
    if (method === 'GET' && path === '/v1/admin/live') return reply(await liveNow(env), 200, cors);
    if (method === 'GET' && path === '/v1/admin/comments/feed') return reply(await commentFeed(env, url), 200, cors);
    if (method === 'GET' && path === '/v1/admin/comments/inbox') return reply(await commentInbox(env, url), 200, cors);
    if (method === 'GET' && path === '/v1/admin/post-stats') {
      const raw = url.searchParams.get('limit');
      if (raw !== null && !(/^[1-9]\d{0,2}$/.test(raw) && Number(raw) <= 200)) return fail('The limit must be a whole number from 1 to 200.', 400, cors);
      return reply(await postStats(env, raw === null ? 100 : Number(raw)), 200, cors);
    }
    if (method === 'POST' && path === '/v1/admin/reply') {
      const b = await readJson(request);
      const body = cleanText(b.body);
      const name = cleanName(b.name || 'Wildlife Universe Team').slice(0, 50);
      if (body.length < 2 || body.length > 1500) return fail('The reply must be 2 to 1,500 characters.', 400, cors);
      const parent = await env.DB.prepare("SELECT id, slug FROM comments WHERE id = ? AND status = 'approved' AND parent_id IS NULL").bind(Number(b.parent)).first();
      if (!parent) return fail('You can only reply to a published comment.', 400, cors);
      const t = now();
      const row = await env.DB.prepare("INSERT INTO comments(slug, parent_id, name, body, status, created, ip_hash, cid, team, flag) VALUES(?, ?, ?, ?, 'approved', ?, NULL, 'team', 1, NULL) RETURNING id").bind(parent.slug, parent.id, name, body, t).first();
      await env.DB.prepare('UPDATE post_stats SET comments = comments + 1 WHERE slug = ?').bind(parent.slug).run();
      return reply({ ok: true, comment: { id: row.id, name, body, at: t, parent: parent.id, team: true }, stats: await getStats(env, parent.slug) }, 201, cors);
    }
    if ((m = path.match(/^\/v1\/admin\/comments\/(\d+)$/)) && method === 'POST') {
      const id = Number(m[1]);
      const b = await readJson(request);
      const row = await env.DB.prepare('SELECT id, slug, parent_id, status FROM comments WHERE id = ?').bind(id).first();
      if (!row) return fail('No such comment.', 404, cors);
      // Every write below only touches rows that are still in the state it expects, and the count moves by the number of rows that really
      // changed (changes() of the statement just before), so a request that races with an author's delete cannot count twice.
      const minusChanged = env.DB.prepare('UPDATE post_stats SET comments = MAX(0, comments - changes()) WHERE slug = ? AND changes() > 0').bind(row.slug);
      if (b.action === 'approve') {
        const r = await approveHeld(env, row);
        if (r === 'deleted') return fail('That comment was deleted by its author and cannot be approved.', 409, cors);
        if (r === 'missing') return fail('No such comment.', 404, cors);
      } else if (b.action === 'spam') {
        await env.DB.batch([
          env.DB.prepare("UPDATE comments SET status = 'spam' WHERE (id = ? OR parent_id = ?) AND status = 'approved'").bind(id, id),
          minusChanged,
          env.DB.prepare("UPDATE comments SET status = 'spam' WHERE (id = ? OR parent_id = ?) AND status NOT IN ('approved', 'spam', 'deleted')").bind(id, id), // a tombstone stays a tombstone
        ]);
        await purgeIfOrphan(env, row.id); // a tombstone whose replies were just hidden
        await purgeIfOrphan(env, row.parent_id);
      } else if (b.action === 'delete') {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM comment_likes WHERE comment_id IN (SELECT id FROM comments WHERE id = ? OR parent_id = ?)').bind(id, id),
          env.DB.prepare("DELETE FROM comments WHERE (id = ? OR parent_id = ?) AND status = 'approved'").bind(id, id),
          minusChanged,
          env.DB.prepare('DELETE FROM comments WHERE id = ? OR parent_id = ?').bind(id, id),
        ]);
        await purgeIfOrphan(env, row.parent_id);
      } else return fail('Unknown action.', 400, cors);
      return reply({ ok: true, stats: await getStats(env, row.slug) }, 200, cors);
    }
  }

  return fail('Not found.', 404, cors);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env, ctx);
    } catch (err) {
      const cors = corsFor(request, env);
      // readJson's own messages (413 too big, 400 not readable) are for the logs only: the visitor gets a short neutral line
      if (err && err.status) return fail(err.status === 413 ? 'Message is too long.' : NOT_SENT, err.status, cors);
      console.error('engage error', err && err.stack ? err.stack : err);
      return fail('Something went wrong. Try again.', 500, cors);
    }
  },
  // Cron Trigger (wrangler.jsonc "triggers"): once a day, forget the rate-limit counters (they are useless after an hour) and
  // turn yesterday's readers into one number (src/presence.js).
  scheduled(event, env, ctx) {
    ctx.waitUntil(env.DB.prepare('DELETE FROM hits WHERE expires < ?').bind(now()).run());
    ctx.waitUntil(rollPresence(env));
  },
};
