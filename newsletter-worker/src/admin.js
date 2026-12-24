// The Subscribers screen of the admin app (through the CMS Worker). Every route here needs the secret ADMIN_TOKEN as
// "Authorization: Bearer <token>", is called server to server (no Origin needed, no CORS headers sent) and answers JSON.
//
//   GET  /v1/admin/newsletter/people?view=active|pending|unsubscribed|all&q=<part of an address>&before=<id>&limit=<1..100>
//        -> { view, rows: [{ id, email, status, source, at, confirmedAt, unsubscribedAt }], next, counts: { active, pending, unsubscribed } }
//   GET  /v1/admin/newsletter/feed?since=<ms>
//        -> { latest, fresh, total, counts }      fresh = readers who confirmed on the site after `since`; no `since` = a baseline
//   POST /v1/admin/newsletter/add                 { emails: [1 to 50], welcome: true|false, source: "manual"|"import", again?: true|false }
//        -> { results: [{ email, outcome, mail }], mailed, notMailed }
//   POST /v1/admin/newsletter/people/:id          { action: "unsubscribe" | "remove" }  -> { ok: true }
//
// The table keeps times in seconds and calls an active reader "confirmed"; the answers here have milliseconds and say "active".
// An error is { error: <word> }: 401 unauthorized, 429 rate, 404 not found, 400 with the name of what is wrong in the request.
// Cloudflare's free plan allows 50 subrequests for one request, so each route reads in one call and writes in one batch.
import { now, visitor, sha, same, cleanEmail, json, unsubLink, sentTodayQuery, countSent, dailyLimit } from './util.js';
import { send, welcomeMail } from './mail.js';

const WINDOW = 600;      // seconds: both admin limits are counted per caller in ten-minute windows
const GUESSES = 20;      // wrong tokens in a window; after that nothing from that caller is looked at until the next window, the right token included
const CALLS = 600;       // calls with the right token in a window: far more than the admin app makes
const PAGE = 50;         // rows of /people unless `limit` says otherwise
const PAGE_MAX = 100;
const Q_MAX = 100;       // characters of `q` that are used
const LAG = 10;          // seconds the feed stays behind the clock, so a reader confirmed in the second being read is counted by the next call
const ADD_MAX = 50;      // addresses in one /add
const WELCOME_MAX = 5;   // addresses in one /add that asks for the email
const GIVEN_MAX = 320;   // characters of one address as given
const BODY_MAX = 20000;  // characters of a request body: room for 50 addresses of 320 characters
const SOURCES = ['manual', 'import'];
const STORED = { active: 'confirmed', pending: 'pending', unsubscribed: 'unsubscribed' }; // the word in an answer -> the word in the table
const SHOWN = { confirmed: 'active', pending: 'pending', unsubscribed: 'unsubscribed' };
// the newest digest: a reader who joins now is never sent an older one (the public confirm route sets the same marker)
const NEWEST_DIGEST = '(SELECT COALESCE(MAX(id), 0) FROM digests)';

async function isAdmin(request, env) {
  const t = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  return same(await sha(t), await sha(env.ADMIN_TOKEN));
}

// A JSON object, or null for anything else (not JSON, a list, longer than `max`).
async function readObject(request, max) {
  const text = await request.text();
  if (text.length > max) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

const intOf = (v, def, min, max) => {
  const n = v === null || v === '' ? NaN : Number(v);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : def;
};
const ms = (seconds) => (seconds ? seconds * 1000 : null);
const rowOf = (r) => ({ id: r.id, email: r.email, status: SHOWN[r.status] || r.status, source: r.source, at: r.created_at * 1000, confirmedAt: ms(r.confirmed_at), unsubscribedAt: ms(r.unsubscribed_at) });

const BY_STATUS = 'SELECT status, COUNT(*) AS n FROM subscribers GROUP BY status';
function countsOf(rows) {
  const counts = { active: 0, pending: 0, unsubscribed: 0 };
  for (const r of rows || []) if (SHOWN[r.status]) counts[SHOWN[r.status]] = r.n;
  return counts;
}

// The list, newest first. `next` is the id to send as `before` for the next page, or null. The counts are always of the whole list.
async function people(env, url) {
  const p = url.searchParams;
  const view = p.get('view') === 'all' || Object.hasOwn(STORED, p.get('view') || '') ? p.get('view') : 'active';
  const limit = intOf(p.get('limit'), PAGE, 1, PAGE_MAX);
  const before = intOf(p.get('before'), Number.MAX_SAFE_INTEGER, 1, Number.MAX_SAFE_INTEGER);
  const q = (p.get('q') || '').trim().toLowerCase().slice(0, Q_MAX);
  const where = ['id < ?'];
  const args = [before];
  if (view !== 'all') { where.push('status = ?'); args.push(STORED[view]); }
  // instr() and not LIKE: D1 refuses a LIKE pattern longer than 50 bytes, and in instr() the characters % and _ simply mean themselves
  if (q) { where.push('instr(lower(email), ?) > 0'); args.push(q); }
  const [counts, got] = await env.DB.batch([
    env.DB.prepare(BY_STATUS),
    env.DB.prepare(`SELECT id, email, status, source, created_at, confirmed_at, unsubscribed_at FROM subscribers WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`).bind(...args, limit + 1),
  ]);
  const rows = got.results || [];
  const page = rows.slice(0, limit);
  return [200, { view, rows: page.map(rowOf), next: rows.length > limit ? page.at(-1).id : null, counts: countsOf(counts.results) }];
}

// How many readers confirmed on the site since the caller last looked. The caller keeps `latest` and sends it back as `since`.
async function feed(env, url) {
  const raw = url.searchParams.get('since');
  const since = raw === null ? null : /^\d{1,16}$/.test(raw) ? Number(raw) : NaN;
  if (since !== null && !Number.isSafeInteger(since)) return [400, { error: 'since' }];
  const upTo = now() - LAG;
  // a confirmation at second s is at s * 1000 ms, which is after `since` exactly when s is above the whole seconds of `since`
  const got = await (since === null
    ? env.DB.prepare(BY_STATUS)
    : env.DB.prepare("SELECT status, COUNT(*) AS n, SUM(CASE WHEN source = 'site' AND confirmed_at > ? AND confirmed_at <= ? THEN 1 ELSE 0 END) AS fresh FROM subscribers GROUP BY status").bind(Math.floor(since / 1000), upTo)).all();
  const rows = got.results || [];
  const counts = countsOf(rows);
  const fresh = Number(rows.find((r) => r.status === 'confirmed')?.fresh) || 0;
  return [200, { latest: upTo * 1000, fresh, total: counts.active, counts }];
}

// Addresses the team puts on the list by hand. One read, one write (each statement only applies while the row is still as it was
// read), then at most WELCOME_MAX emails.
async function add(env, request) {
  const b = await readObject(request, BODY_MAX);
  if (!b) return [400, { error: 'body' }];
  const { emails, welcome, source, again } = b;
  if (!Array.isArray(emails) || !emails.length || emails.length > ADD_MAX || emails.some((e) => typeof e !== 'string' || e.length > GIVEN_MAX)) return [400, { error: 'emails' }];
  if (typeof welcome !== 'boolean') return [400, { error: 'welcome' }];
  if (!SOURCES.includes(source)) return [400, { error: 'source' }];
  if (again !== undefined && typeof again !== 'boolean') return [400, { error: 'again' }];
  if (welcome && emails.length > WELCOME_MAX) return [400, { error: 'too many' }];

  // one result per address given, in the order given; `first` holds each valid address once, with its result
  const results = emails.map((raw) => ({ email: raw.slice(0, 254), outcome: 'invalid', mail: 'none' }));
  const first = new Map();
  emails.forEach((raw, i) => {
    const email = cleanEmail(raw);
    if (!email) return;
    results[i].email = email;
    if (first.has(email)) results[i].outcome = 'already'; // a repeat inside this request
    else first.set(email, results[i]);
  });
  if (!first.size) return [200, { results, mailed: 0, notMailed: 0 }];

  const t = now();
  const list = [...first.keys()];
  const [had, day] = await env.DB.batch([
    env.DB.prepare(`SELECT id, email, status FROM subscribers WHERE email IN (${list.map(() => '?').join(',')})`).bind(...list),
    sentTodayQuery(env),
  ]);
  const known = new Map((had.results || []).map((r) => [r.email, r]));
  const jobs = [];
  for (const [email, result] of first) {
    const row = known.get(email);
    if (!row) {
      jobs.push({ result, outcome: 'added', stmt: env.DB.prepare(`INSERT INTO subscribers (email, status, created_at, confirmed_at, last_digest, source) VALUES (?, 'confirmed', ?, ?, ${NEWEST_DIGEST}, ?) ON CONFLICT(email) DO NOTHING RETURNING id`).bind(email, t, t, source) });
    } else if (row.status === 'pending') {
      jobs.push({ result, outcome: 'confirmed', stmt: env.DB.prepare(`UPDATE subscribers SET status = 'confirmed', confirmed_at = ?, last_digest = ${NEWEST_DIGEST} WHERE id = ? AND status = 'pending' RETURNING id`).bind(t, row.id) });
    } else if (row.status === 'unsubscribed' && again === true) {
      jobs.push({ result, outcome: 'resubscribed', stmt: env.DB.prepare(`UPDATE subscribers SET status = 'confirmed', confirmed_at = ?, unsubscribed_at = NULL, source = ?, last_digest = ${NEWEST_DIGEST} WHERE id = ? AND status = 'unsubscribed' RETURNING id`).bind(t, source, row.id) });
    } else result.outcome = row.status === 'unsubscribed' ? 'unsubscribed' : 'already'; // a reader who left stays out; an active one is not touched
  }
  const done = jobs.length ? await env.DB.batch(jobs.map((j) => j.stmt)) : [];
  const toMail = [];
  jobs.forEach((j, i) => {
    const id = done[i]?.results?.[0]?.id;
    // no row came back: it changed between the read and the write (the reader acted, or the same address arrived twice at once).
    // Nothing was done to it here, so nothing is claimed and no email goes.
    if (!id) { j.result.outcome = 'already'; return; }
    j.result.outcome = j.outcome;
    if (welcome) toMail.push({ result: j.result, id });
  });

  // The "you are subscribed" email, through the same sender and the same daily limit as every other email of this Worker.
  let room = dailyLimit(env) - (day.results?.[0]?.sent || 0);
  let mailed = 0;
  for (const { result, id } of toMail) {
    let ok = false;
    if (room > 0) {
      try { ok = await send(env, welcomeMail(env, result.email, await unsubLink(env, id), true), `nl-added-${id}-${t}`); } catch { ok = false; } // the address is on the list either way
    }
    result.mail = ok ? 'sent' : 'skipped';
    if (ok) { room -= 1; mailed += 1; }
  }
  if (mailed) await countSent(env, mailed);
  return [200, { results, mailed, notMailed: toMail.length - mailed }];
}

// One reader. Unsubscribing here sends no email and keeps the time of a reader who had already left; removing erases the row.
async function person(env, request, id) {
  const b = await readObject(request, BODY_MAX);
  const action = b && b.action;
  if (action !== 'unsubscribe' && action !== 'remove') return [400, { error: 'action' }];
  if (action === 'remove') {
    const gone = await env.DB.prepare('DELETE FROM subscribers WHERE id = ? RETURNING id').bind(id).first();
    return gone ? [200, { ok: true }] : [404, { error: 'not found' }];
  }
  const [, row] = await env.DB.batch([
    env.DB.prepare("UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = ? WHERE id = ? AND status != 'unsubscribed'").bind(now(), id),
    env.DB.prepare('SELECT id FROM subscribers WHERE id = ?').bind(id),
  ]);
  return (row.results || []).length ? [200, { ok: true }] : [404, { error: 'not found' }];
}

async function handle(request, env, url) {
  // no admin token on the Worker, or one too short to be a secret = no admin at all, and nothing to count
  if (typeof env.ADMIN_TOKEN !== 'string' || env.ADMIN_TOKEN.length < 16) return [401, { error: 'unauthorized' }];
  if (!env.TOKEN_SECRET) return [503, { error: 'off' }]; // without it a caller cannot be told from another and no unsubscribe link can be signed

  // Two limits per caller, each counted in its own ten-minute window in the `limits` table (one row per call, cleaned out daily; the
  // window is part of the key, so a new one starts from nothing). Wrong tokens are counted before the token is looked at: once a
  // caller has GUESSES of them, even the right token waits for the next window. Calls with the right token only have a generous ceiling.
  const who = await visitor(env, request);
  const win = Math.floor(now() / WINDOW);
  const wrongKey = `admx:${who}:${win}`;
  const callKey = `adm:${who}:${win}`;
  const seen = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM limits WHERE k = ?) AS wrong, (SELECT COUNT(*) FROM limits WHERE k = ?) AS calls').bind(wrongKey, callKey).first();
  const note = (k) => env.DB.prepare('INSERT INTO limits (k, ts) VALUES (?, ?)').bind(k, now()).run();
  if (seen.wrong >= GUESSES) return [429, { error: 'rate' }];
  if (!(await isAdmin(request, env))) { await note(wrongKey); return [401, { error: 'unauthorized' }]; }
  if (seen.calls >= CALLS) return [429, { error: 'rate' }];
  await note(callKey);

  const { method } = request;
  const path = url.pathname;
  let m;
  if (method === 'GET' && path === '/v1/admin/newsletter/people') return people(env, url);
  if (method === 'GET' && path === '/v1/admin/newsletter/feed') return feed(env, url);
  if (method === 'POST' && path === '/v1/admin/newsletter/add') return add(env, request);
  if (method === 'POST' && (m = /^\/v1\/admin\/newsletter\/people\/(\d{1,15})$/.exec(path))) return person(env, request, Number(m[1]));
  return [404, { error: 'not found' }];
}

export async function adminRoute(request, env, url) {
  const [status, data] = await handle(request, env, url);
  return json(data, status);
}
