// Tests for the newsletter Worker. They run the real Worker code against a local SQLite copy of D1 (dev/d1.mjs) with a pretend Resend.
//   node --no-warnings --test newsletter-worker/test/newsletter.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { runDigest } from '../src/index.js';
import { makeDb } from '../dev/d1.mjs';

const ORIGIN = 'https://site.test';
const API = 'https://api.test';
const ADMIN = 'admin-token-admin-token-1234';
const RSS = `<rss><channel><item><title>Monarch butterfly</title><link>${ORIGIN}/monarch-butterfly/</link><guid>${ORIGIN}/monarch-butterfly/</guid><description>A long flight.</description><pubDate>Tue, 13 Jan 2026 07:00:00 GMT</pubDate></item></channel></rss>`;
let seq = 0;
const ipOf = () => `10.1.${Math.floor(++seq / 250)}.${seq % 250}`;

// pretend Resend and pretend site (rss.xml); anything else is an error, so no test can reach the network
let sent = [];
let resend = 'ok'; // 'ok' | 'refuse' (the provider says no) | 'down' (no answer at all)
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === 'https://api.resend.com/emails') {
    if (resend === 'down') throw new Error('network');
    if (resend === 'refuse') return new Response('{"message":"refused"}', { status: 422 });
    sent.push({ ...JSON.parse(init.body), key: init.headers['Idempotency-Key'] });
    return new Response('{}', { status: 200 });
  }
  if (u === 'https://api.resend.com/emails/batch') { sent.push(...JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
  if (u === `${ORIGIN}/rss.xml`) return new Response(RSS, { status: 200 });
  throw new Error(`unexpected fetch: ${u}`);
};

// The Worker reads the time from Date.now() (util.js). Every test starts at the same moment and moves the clock itself, so none can
// straddle two days or two ten-minute windows.
const T0 = Date.UTC(2026, 0, 15, 12, 0, 0); // the first second of a ten-minute window
const SEC = T0 / 1000;                      // the table keeps seconds
const realNow = Date.now;
let clock = T0;
const forward = (seconds) => { clock += seconds * 1000; };
test.beforeEach(() => { clock = T0; Date.now = () => clock; sent = []; resend = 'ok'; });
test.afterEach(() => { Date.now = realNow; });

function makeEnv(extra = {}) {
  return { DB: makeDb(), ALLOWED_ORIGINS: ORIGIN, SITE_ORIGIN: ORIGIN, API_ORIGIN: API, MAIL_FROM: 'Wildlife Universe <news@example.com>', REPLY_TO: 'info@example.com', NEWSLETTER_SEND: 'true', DAILY_EMAIL_LIMIT: '90', RESEND_API_KEY: 're_test', TOKEN_SECRET: 'test-secret-test-secret-test-secret', ADMIN_TOKEN: ADMIN, ...extra };
}
function client(env, ip = ipOf()) {
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const call = async (method, path, body, { origin = ORIGIN, token } = {}) => {
    const headers = { 'CF-Connecting-IP': ip };
    if (origin) headers.Origin = origin;
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await worker.fetch(new Request(`${API}${path}`, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env, ctx);
    await Promise.all(pending.splice(0));
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null, headers: res.headers };
  };
  return { call, ip };
}
const admin = (c) => (method, path, body) => c.call(method, path, body, { origin: null, token: ADMIN });
const guess = (c) => c.call('GET', '/v1/admin/newsletter/feed', undefined, { origin: null, token: 'wrong-token-wrong-token' });
const ADD = '/v1/admin/newsletter/add';

// a reader straight into the table
function put(env, email, { status = 'confirmed', source = 'site', created = SEC - 5000, confirmed = status === 'pending' ? null : created + 60, unsubscribed = status === 'unsubscribed' ? created + 120 : null, lastDigest = 0 } = {}) {
  return Number(env.DB.raw.prepare('INSERT INTO subscribers (email, status, created_at, confirmed_at, unsubscribed_at, last_digest, source) VALUES (?, ?, ?, ?, ?, ?, ?)').run(email, status, created, confirmed, unsubscribed, lastDigest, source).lastInsertRowid);
}
const rowOf = (env, email) => { const r = env.DB.raw.prepare('SELECT * FROM subscribers WHERE email = ?').get(email); return r && { ...r }; };
const total = (env, table = 'subscribers') => env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const digest = (env) => Number(env.DB.raw.prepare("INSERT INTO digests (created_at, items, extra, done) VALUES (?, '[]', 0, 1)").run(SEC - 86400).lastInsertRowid);
const codeIn = (mail, kind) => new RegExp(`/newsletter/#${kind}=([0-9A-Za-z._-]+)`).exec(mail.text)[1]; // the code of a confirm (c) or unsubscribe (u) link

/* ---------- the public routes ---------- */
test('sign-up, confirmation and unsubscribe: the row says it came from the site and when the reader left', async () => {
  const env = makeEnv(); const c = client(env);
  assert.deepEqual((await c.call('POST', '/v1/subscribe', { email: '  Reader@Example.COM ' })).json, { ok: true });
  assert.equal(sent.length, 1); assert.equal(sent[0].to, 'reader@example.com'); assert.equal(sent[0].subject, 'Confirm your Wildlife Universe subscription');
  let row = rowOf(env, 'reader@example.com');
  assert.equal(row.status, 'pending'); assert.equal(row.source, 'site'); assert.equal(row.created_at, SEC); assert.equal(row.unsubscribed_at, null);
  forward(60);
  assert.deepEqual((await c.call('POST', '/v1/confirm', { token: codeIn(sent[0], 'c') })).json, { ok: true, state: 'confirmed' });
  assert.equal(sent.length, 2); assert.equal(sent[1].subject, 'You are subscribed to Wildlife Universe');
  assert.match(sent[1].text, /Thanks for confirming\./); assert.doesNotMatch(sent[1].text, /team added/);
  forward(60);
  // the one-click button of a mail app: a POST with the code in the address and no Origin
  const un = await c.call('POST', `/v1/unsubscribe?t=${codeIn(sent[1], 'u')}`, undefined, { origin: null });
  assert.deepEqual(un.json, { ok: true, state: 'unsubscribed' });
  row = rowOf(env, 'reader@example.com');
  assert.equal(row.status, 'unsubscribed'); assert.equal(row.unsubscribed_at, SEC + 120); assert.equal(row.source, 'site');
  forward(3600);
  assert.deepEqual((await c.call('POST', '/v1/unsubscribe', { token: codeIn(sent[1], 'u') })).json, { ok: true, state: 'unsubscribed' });
  assert.equal(rowOf(env, 'reader@example.com').unsubscribed_at, SEC + 120, 'a second press keeps the first time');
});

test('sign-up refuses what is not an address, a form from another site and a filled honeypot', async () => {
  const env = makeEnv(); const c = client(env);
  for (const email of ['not an address', 'a@b', '@example.com', `${'a'.repeat(250)}@example.com`, 42, undefined]) assert.equal((await c.call('POST', '/v1/subscribe', { email })).status, 400, String(email));
  assert.equal((await c.call('POST', '/v1/subscribe', { email: 'reader@example.com' }, { origin: 'https://evil.test' })).status, 403);
  assert.deepEqual((await c.call('POST', '/v1/subscribe', { email: 'bot@example.com', website: 'x' })).json, { ok: true });
  assert.equal(total(env), 0); assert.equal(sent.length, 0);
});

test('a reader who signs up again after leaving gets a fresh seven days: the daily clean-up keeps the row and the new link works', async () => {
  const env = makeEnv(); const c = client(env);
  put(env, 'back@example.com', { status: 'unsubscribed', created: SEC - 30 * 86400, source: 'manual' });
  assert.equal((await c.call('POST', '/v1/subscribe', { email: 'back@example.com' })).status, 200);
  const row = rowOf(env, 'back@example.com');
  assert.equal(row.status, 'pending'); assert.equal(row.created_at, SEC, 'the seven days start now'); assert.equal(row.unsubscribed_at, null);
  assert.equal(row.source, 'site', 'this time the address came through the form');
  put(env, 'never@example.com', { status: 'pending', created: SEC - 6 * 86400 - 3600 });
  forward(86400); // the next morning's run
  await runDigest(env);
  assert.ok(rowOf(env, 'back@example.com'), 'the returning reader is still there');
  assert.equal(rowOf(env, 'never@example.com'), undefined, 'a sign-up nobody confirmed in seven days still goes');
  assert.deepEqual((await c.call('POST', '/v1/confirm', { token: codeIn(sent[0], 'c') })).json, { ok: true, state: 'confirmed' });
  assert.equal(rowOf(env, 'back@example.com').status, 'confirmed');
});

/* ---------- the admin routes: who may call and how often ---------- */
const ADMIN_ROUTES = [
  ['GET', '/v1/admin/newsletter/people'], ['GET', '/v1/admin/newsletter/feed'],
  ['POST', ADD, { emails: ['a@example.com'], welcome: false, source: 'manual' }], ['POST', '/v1/admin/newsletter/people/1', { action: 'remove' }],
  ['GET', '/v1/admin/anything'], ['OPTIONS', '/v1/admin/newsletter/people'],
];

test('every admin route needs the admin token', async () => {
  const env = makeEnv(); put(env, 'reader@example.com');
  for (const [method, path, body] of ADMIN_ROUTES) {
    for (const token of [undefined, 'wrong-token-wrong-token', `${ADMIN}x`, ADMIN.slice(0, -1)]) {
      const r = await client(env).call(method, path, body, { origin: null, token });
      assert.equal(r.status, 401, `${method} ${path}`); assert.deepEqual(r.json, { error: 'unauthorized' });
    }
  }
  assert.equal(total(env), 1, 'nothing was added or removed');
});

test('with no admin token set, or one shorter than 16 characters, every admin route answers 401 and nothing is counted', async () => {
  for (const ADMIN_TOKEN of [undefined, '', 'short-token']) {
    const env = makeEnv({ ADMIN_TOKEN }); const c = client(env);
    for (const [method, path, body] of ADMIN_ROUTES) assert.equal((await c.call(method, path, body, { origin: null, token: ADMIN_TOKEN || 'anything-anything-12345' })).status, 401, `${method} ${path}`);
    for (let i = 1; i <= 25; i++) assert.equal((await c.call('GET', '/v1/admin/newsletter/feed', undefined, { origin: null, token: ADMIN })).status, 401, `call ${i}`);
    assert.equal(total(env, 'limits'), 0); assert.equal(total(env), 0);
  }
});

test('with an admin token but no TOKEN_SECRET the admin routes are off, as the sign-up form is', async () => {
  const env = makeEnv({ TOKEN_SECRET: undefined }); const c = client(env);
  const r = await admin(c)('GET', '/v1/admin/newsletter/feed');
  assert.equal(r.status, 503); assert.deepEqual(r.json, { error: 'off' });
  assert.deepEqual((await c.call('POST', '/v1/subscribe', { email: 'reader@example.com' })).json, { error: 'off' });
});

test('admin routes are server to server: no Origin is needed, an Origin changes nothing, and no CORS header is sent', async () => {
  const env = makeEnv(); const c = client(env);
  for (const origin of [null, ORIGIN, 'https://evil.test']) {
    const r = await c.call('POST', ADD, { emails: ['a@example.com'], welcome: false, source: 'manual' }, { origin, token: ADMIN });
    assert.equal(r.status, 200, String(origin));
    assert.equal(r.headers.get('access-control-allow-origin'), null); assert.equal(r.headers.get('vary'), null);
    assert.equal(r.headers.get('cache-control'), 'no-store'); assert.match(r.headers.get('content-type'), /^application\/json/);
  }
  const pre = await c.call('OPTIONS', '/v1/admin/newsletter/people', undefined, { origin: ORIGIN });
  assert.equal(pre.status, 401); assert.equal(pre.headers.get('access-control-allow-origin'), null);
  // the public routes keep their own check and their own headers
  assert.equal((await c.call('POST', '/v1/subscribe', { email: 'b@example.com' }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await c.call('POST', '/v1/subscribe', { email: 'b@example.com' })).headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal((await c.call('OPTIONS', '/v1/subscribe')).status, 204);
});

test('with the token: an unknown admin path or the wrong method is 404', async () => {
  const env = makeEnv(); const a = admin(client(env)); const id = put(env, 'reader@example.com');
  for (const [method, path] of [['GET', '/v1/admin/anything'], ['GET', '/v1/admin/newsletter'], ['POST', '/v1/admin/newsletter/people'], ['GET', ADD], ['GET', `/v1/admin/newsletter/people/${id}`], ['POST', '/v1/admin/newsletter/people/abc'], ['DELETE', `/v1/admin/newsletter/people/${id}`]]) {
    const r = await a(method, path, method === 'POST' ? { action: 'remove' } : undefined);
    assert.equal(r.status, 404, `${method} ${path}`); assert.deepEqual(r.json, { error: 'not found' });
  }
  assert.equal(total(env), 1);
});

test('the right admin token is not held back: seventy calls in a row all pass', async () => {
  const env = makeEnv(); const a = admin(client(env));
  for (let i = 1; i <= 70; i++) assert.equal((await a('GET', '/v1/admin/newsletter/feed')).status, 200, `call ${i}`);
});

test('twenty wrong tokens shut that caller out for the rest of the ten minutes, the right token too; a new window starts clean', async () => {
  const env = makeEnv(); const c = client(env); const a = admin(c);
  for (let i = 1; i <= 19; i++) assert.equal((await guess(c)).status, 401, `guess ${i}`);
  assert.equal((await a('GET', '/v1/admin/newsletter/feed')).status, 200, 'nineteen wrong guesses do not stop the right token');
  assert.equal((await guess(c)).status, 401, 'guess 20');
  const shut = await guess(c);
  assert.equal(shut.status, 429, 'guess 21 is not looked at'); assert.deepEqual(shut.json, { error: 'rate' });
  assert.equal((await a('GET', '/v1/admin/newsletter/feed')).status, 429, 'the right token, same caller, same window');
  assert.equal((await a('POST', ADD, { emails: ['a@example.com'], welcome: false, source: 'manual' })).status, 429, 'every admin route');
  assert.equal(total(env), 0);
  assert.equal((await admin(client(env))('GET', '/v1/admin/newsletter/feed')).status, 200, 'another caller is not affected');
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM limits WHERE k LIKE 'admx:%'").get().n, 20, 'a refused call is not counted again');
  forward(599);
  assert.equal((await a('GET', '/v1/admin/newsletter/feed')).status, 429, 'the last second of the window');
  forward(1);
  assert.equal((await a('GET', '/v1/admin/newsletter/feed')).status, 200, 'the next window');
  assert.equal((await guess(c)).status, 401);
});

test('the right admin token has a ceiling of 600 calls per ten minutes, and the next window resets it', async () => {
  const env = makeEnv(); const c = client(env); const a = admin(c);
  for (let i = 1; i <= 600; i++) assert.equal((await a('GET', '/v1/admin/newsletter/feed')).status, 200, `call ${i}`);
  assert.equal((await a('GET', '/v1/admin/newsletter/feed')).status, 429, 'call 601');
  assert.equal((await guess(c)).status, 401, 'calls with the right token are not counted as guesses');
  forward(600);
  assert.equal((await a('GET', '/v1/admin/newsletter/feed')).status, 200);
});

/* ---------- GET /v1/admin/newsletter/people ---------- */
test('people: one view at a time, newest first, in the words and times the admin app uses', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const empty = await a('GET', '/v1/admin/newsletter/people');
  assert.deepEqual(empty.json, { view: 'active', rows: [], next: null, counts: { active: 0, pending: 0, unsubscribed: 0 } });
  const p = put(env, 'waiting@example.com', { status: 'pending', created: SEC - 900 });
  const a1 = put(env, 'first@example.com', { created: SEC - 800 });
  const u = put(env, 'left@example.com', { status: 'unsubscribed', created: SEC - 700, source: 'import' });
  const a2 = put(env, 'second@example.com', { created: SEC - 600, source: 'manual' });
  const counts = { active: 2, pending: 1, unsubscribed: 1 };
  const first = { id: a1, email: 'first@example.com', status: 'active', source: 'site', at: (SEC - 800) * 1000, confirmedAt: (SEC - 740) * 1000, unsubscribedAt: null };
  const second = { id: a2, email: 'second@example.com', status: 'active', source: 'manual', at: (SEC - 600) * 1000, confirmedAt: (SEC - 540) * 1000, unsubscribedAt: null };
  const waiting = { id: p, email: 'waiting@example.com', status: 'pending', source: 'site', at: (SEC - 900) * 1000, confirmedAt: null, unsubscribedAt: null };
  const left = { id: u, email: 'left@example.com', status: 'unsubscribed', source: 'import', at: (SEC - 700) * 1000, confirmedAt: (SEC - 640) * 1000, unsubscribedAt: (SEC - 580) * 1000 };
  const view = async (qs) => (await a('GET', `/v1/admin/newsletter/people${qs}`)).json;
  assert.deepEqual(await view(''), { view: 'active', rows: [second, first], next: null, counts });
  assert.deepEqual(await view('?view=active'), { view: 'active', rows: [second, first], next: null, counts });
  assert.deepEqual(await view('?view=pending'), { view: 'pending', rows: [waiting], next: null, counts });
  assert.deepEqual(await view('?view=unsubscribed'), { view: 'unsubscribed', rows: [left], next: null, counts });
  assert.deepEqual(await view('?view=all'), { view: 'all', rows: [second, left, first, waiting], next: null, counts });
  for (const word of ['confirmed', 'bogus', '']) assert.deepEqual(await view(`?view=${word}`), { view: 'active', rows: [second, first], next: null, counts }, `an unknown view (${word}) answers as active`);
});

test('people: pages with limit and before', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const ids = [];
  for (let i = 1; i <= 7; i++) ids.push(put(env, `reader${i}@example.com`));
  put(env, 'waiting@example.com', { status: 'pending' });
  const page = async (qs) => { const r = (await a('GET', `/v1/admin/newsletter/people?${qs}`)).json; return [r.rows.map((x) => x.id), r.next]; };
  assert.deepEqual(await page('limit=3'), [[ids[6], ids[5], ids[4]], ids[4]]);
  assert.deepEqual(await page(`limit=3&before=${ids[4]}`), [[ids[3], ids[2], ids[1]], ids[1]]);
  assert.deepEqual(await page(`limit=3&before=${ids[1]}`), [[ids[0]], null]);
  assert.deepEqual(await page('limit=7'), [ids.slice().reverse(), null], 'a page that ends the list has no next');
  assert.deepEqual(await page(`before=${ids[0]}`), [[], null]);
  assert.equal((await page('limit=0'))[0].length, 1, 'the limit is at least 1');
  assert.equal((await page('limit=abc&before=xyz'))[0].length, 7, 'what is not a number is left out');
  for (let i = 8; i <= 130; i++) put(env, `reader${i}@example.com`);
  assert.equal((await page(''))[0].length, 50, '50 unless asked');
  assert.equal((await page('limit=100'))[0].length, 100);
  assert.equal((await page('limit=5000'))[0].length, 100, 'at most 100');
});

test('people: q finds part of an address whatever the case, with % and _ taken as written', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const amina = put(env, 'amina@example.com');
  const under = put(env, 'a_b@example.org');
  const plain = put(env, 'axb@example.org');
  const pct = put(env, '100%wild@example.org', { status: 'pending' });
  const long = put(env, `${'a'.repeat(100)}@example.net`);
  const counts = { active: 4, pending: 1, unsubscribed: 0 };
  const find = async (q, view = 'all') => { const r = (await a('GET', `/v1/admin/newsletter/people?view=${view}&q=${encodeURIComponent(q)}`)).json; assert.deepEqual(r.counts, counts, 'the counts are of the whole list'); return r.rows.map((x) => x.id); };
  assert.deepEqual(await find('MINA@Exam'), [amina]);
  assert.deepEqual(await find('  example.org '), [pct, plain, under]);
  assert.deepEqual(await find('example.org', 'active'), [plain, under], 'inside the view that was asked for');
  assert.deepEqual(await find('a_b'), [under], '_ is not "any character"');
  assert.deepEqual(await find('%'), [pct], '% is not "anything"');
  assert.deepEqual(await find('0%w'), [pct]);
  assert.deepEqual(await find('\\'), []);
  assert.deepEqual(await find("' OR 1=1 --"), []);
  assert.deepEqual(await find(''), [long, pct, plain, under, amina], 'an empty q is no filter');
  assert.deepEqual(await find(`${'a'.repeat(100)}zzz`), [long], 'only the first 100 characters of q are used');
});

/* ---------- GET /v1/admin/newsletter/feed ---------- */
test('feed: a baseline without since, then how many readers confirmed on the site since', async () => {
  const env = makeEnv(); const a = admin(client(env));
  put(env, 'site@example.com', { created: SEC - 500, confirmed: SEC - 100 });
  put(env, 'byhand@example.com', { created: SEC - 500, confirmed: SEC - 50, source: 'manual' });
  put(env, 'justnow@example.com', { created: SEC - 500, confirmed: SEC - 5 });
  put(env, 'waiting@example.com', { status: 'pending', created: SEC - 60 });
  put(env, 'left@example.com', { status: 'unsubscribed', created: SEC - 500, confirmed: SEC - 90 });
  const counts = { active: 3, pending: 1, unsubscribed: 1 };
  const base = await a('GET', '/v1/admin/newsletter/feed');
  assert.equal(base.status, 200);
  assert.deepEqual(base.json, { latest: (SEC - 10) * 1000, fresh: 0, total: 3, counts });
  const fresh = async (since) => (await a('GET', `/v1/admin/newsletter/feed?since=${since}`)).json.fresh;
  assert.deepEqual((await a('GET', '/v1/admin/newsletter/feed?since=0')).json, { latest: (SEC - 10) * 1000, fresh: 1, total: 3, counts }, 'not the hand-added, the one who left or the last ten seconds');
  assert.equal(await fresh((SEC - 100) * 1000 - 1), 1, 'confirmed one millisecond after since');
  assert.equal(await fresh((SEC - 100) * 1000), 0, 'confirmed exactly at since is not new');
  assert.equal(await fresh(base.json.latest), 0);
  assert.equal(await fresh(Number.MAX_SAFE_INTEGER), 0);
  forward(10);
  const next = await a('GET', `/v1/admin/newsletter/feed?since=${base.json.latest}`);
  assert.deepEqual(next.json, { latest: SEC * 1000, fresh: 1, total: 3, counts }, 'the reader of the last ten seconds is counted once, by the next call');
  assert.equal(await fresh(next.json.latest), 0);
});

test('feed: since must be a whole number from 0 to the largest safe one', async () => {
  const env = makeEnv(); const a = admin(client(env));
  for (const since of ['', 'abc', '-1', '1.5', '1e3', '0x10', ' 5', '5 ', '9007199254740992', '99999999999999999999']) {
    const r = await a('GET', `/v1/admin/newsletter/feed?since=${encodeURIComponent(since)}`);
    assert.equal(r.status, 400, `since=${since}`); assert.deepEqual(r.json, { error: 'since' });
  }
  for (const since of ['0', '007', '1768478400000', '9007199254740991']) assert.equal((await a('GET', `/v1/admin/newsletter/feed?since=${since}`)).status, 200, `since=${since}`);
});

/* ---------- POST /v1/admin/newsletter/add ---------- */
test('add: every outcome in one request, and what each leaves in the table', async () => {
  const env = makeEnv(); const a = admin(client(env));
  digest(env); const newest = digest(env);
  put(env, 'waiting@example.com', { status: 'pending', created: SEC - 900 });
  put(env, 'active@example.com', { created: SEC - 800 });
  put(env, 'left@example.com', { status: 'unsubscribed', created: SEC - 700 });
  const before = { active: rowOf(env, 'active@example.com'), left: rowOf(env, 'left@example.com') };
  const r = await a('POST', ADD, { emails: [' New@Example.com ', 'waiting@example.com', 'ACTIVE@example.com', 'left@example.com', 'not an address', 'new@example.com', 'x'.repeat(300), 'not an address'], welcome: false, source: 'import' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { results: [
    { email: 'new@example.com', outcome: 'added', mail: 'none' },
    { email: 'waiting@example.com', outcome: 'confirmed', mail: 'none' },
    { email: 'active@example.com', outcome: 'already', mail: 'none' },
    { email: 'left@example.com', outcome: 'unsubscribed', mail: 'none' },
    { email: 'not an address', outcome: 'invalid', mail: 'none' },
    { email: 'new@example.com', outcome: 'already', mail: 'none' },
    { email: 'x'.repeat(254), outcome: 'invalid', mail: 'none' },
    { email: 'not an address', outcome: 'invalid', mail: 'none' },
  ], mailed: 0, notMailed: 0 });
  assert.equal(sent.length, 0); assert.equal(total(env), 4, 'an invalid address stores nothing');
  const added = rowOf(env, 'new@example.com');
  assert.deepEqual(added, { id: added.id, email: 'new@example.com', status: 'confirmed', created_at: SEC, confirmed_at: SEC, last_mail_at: null, last_digest: newest, source: 'import', unsubscribed_at: null }, 'active at once, and never sent an older digest');
  const waiting = rowOf(env, 'waiting@example.com');
  assert.equal(waiting.status, 'confirmed'); assert.equal(waiting.confirmed_at, SEC); assert.equal(waiting.created_at, SEC - 900); assert.equal(waiting.source, 'site', 'the source of a waiting sign-up is kept'); assert.equal(waiting.last_digest, newest);
  assert.deepEqual(rowOf(env, 'active@example.com'), before.active, 'an active reader is not touched');
  assert.deepEqual(rowOf(env, 'left@example.com'), before.left, 'a reader who left is not touched');
});

test('add: a reader added by hand is sent the next "new articles" email, not one that was already going out', async () => {
  const env = makeEnv(); const a = admin(client(env));
  assert.deepEqual(await runDigest(env), { seeded: 1 }); // the first run only records what is online
  const open = Number(env.DB.raw.prepare('INSERT INTO digests (created_at, items, extra, done) VALUES (?, ?, 0, 0)').run(SEC - 3600, JSON.stringify([{ title: 'Emperor dragonfly', link: `${ORIGIN}/emperor-dragonfly/`, description: 'A fast hunter.', category: '', image: '' }])).lastInsertRowid);
  put(env, 'earlier@example.com', { lastDigest: 0 });
  assert.equal((await a('POST', ADD, { emails: ['byhand@example.com'], welcome: false, source: 'manual' })).json.results[0].outcome, 'added');
  assert.deepEqual(await runDigest(env), { sent: 1, left: 0 });
  assert.deepEqual(sent.map((m) => m.to), ['earlier@example.com']);
  // the next article goes to both
  env.DB.raw.prepare("DELETE FROM seen_posts").run(); env.DB.raw.prepare("INSERT INTO seen_posts (guid, seen_at) VALUES ('something-else', ?)").run(SEC);
  sent = [];
  assert.deepEqual(await runDigest(env), { sent: 2, left: 0 });
  assert.deepEqual(sent.map((m) => m.to).sort(), ['byhand@example.com', 'earlier@example.com']);
  assert.ok(open > 0 && rowOf(env, 'byhand@example.com').last_digest > open);
});

test('add: a reader who left comes back only when `again` is exactly true', async () => {
  const env = makeEnv(); const a = admin(client(env)); const newest = digest(env);
  put(env, 'left@example.com', { status: 'unsubscribed', created: SEC - 700, lastDigest: 0 });
  const before = rowOf(env, 'left@example.com');
  for (const again of [undefined, false]) {
    const r = await a('POST', ADD, { emails: ['left@example.com'], welcome: true, source: 'manual', again });
    assert.deepEqual(r.json, { results: [{ email: 'left@example.com', outcome: 'unsubscribed', mail: 'none' }], mailed: 0, notMailed: 0 });
  }
  assert.deepEqual(rowOf(env, 'left@example.com'), before); assert.equal(sent.length, 0, 'and no email goes to someone who left');
  forward(30);
  const r = await a('POST', ADD, { emails: ['left@example.com'], welcome: false, source: 'manual', again: true });
  assert.deepEqual(r.json, { results: [{ email: 'left@example.com', outcome: 'resubscribed', mail: 'none' }], mailed: 0, notMailed: 0 });
  assert.deepEqual(rowOf(env, 'left@example.com'), { ...before, status: 'confirmed', confirmed_at: SEC + 30, unsubscribed_at: null, source: 'manual', last_digest: newest });
});

test('add with welcome: one "you are subscribed" email each, saying the team added the address, with the unsubscribe link and one-click headers', async () => {
  const env = makeEnv(); const c = client(env); const a = admin(c);
  put(env, 'waiting@example.com', { status: 'pending' });
  put(env, 'left@example.com', { status: 'unsubscribed' });
  put(env, 'active@example.com');
  const r = await a('POST', ADD, { emails: ['new@example.com', 'waiting@example.com', 'left@example.com', 'active@example.com', 'nope'], welcome: true, source: 'manual', again: true });
  assert.deepEqual(r.json, { results: [
    { email: 'new@example.com', outcome: 'added', mail: 'sent' },
    { email: 'waiting@example.com', outcome: 'confirmed', mail: 'sent' },
    { email: 'left@example.com', outcome: 'resubscribed', mail: 'sent' },
    { email: 'active@example.com', outcome: 'already', mail: 'none' },
    { email: 'nope', outcome: 'invalid', mail: 'none' },
  ], mailed: 3, notMailed: 0 });
  assert.deepEqual(sent.map((m) => m.to), ['new@example.com', 'waiting@example.com', 'left@example.com']);
  assert.equal(env.DB.raw.prepare('SELECT sent FROM daily').get().sent, 3, 'they count toward the day\'s sending limit');
  assert.equal(new Set(sent.map((m) => m.key)).size, 3);
  for (const m of sent) {
    assert.equal(m.subject, 'You are subscribed to Wildlife Universe'); assert.equal(m.from, 'Wildlife Universe <news@example.com>'); assert.equal(m.reply_to, 'info@example.com');
    assert.ok(m.text.includes('The Wildlife Universe team added this address to the list.')); assert.ok(m.html.includes('The Wildlife Universe team added this address to the list.'));
    assert.ok(m.html.includes('because your address was added to the list of') && !m.html.includes('because you subscribed at'), 'the footer does not say a hand-added reader signed up');
    assert.doesNotMatch(m.text, /Thanks for confirming/); assert.doesNotMatch(m.html, /Thanks for confirming/);
    const code = codeIn(m, 'u');
    assert.ok(m.html.includes(`${ORIGIN}/newsletter/#u=${code}`), 'the same link in the HTML');
    assert.deepEqual(m.headers, { 'List-Unsubscribe': `<${API}/v1/unsubscribe?t=${code}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  }
  // the link in the email ends that subscription and no other
  assert.deepEqual((await c.call('POST', `/v1/unsubscribe?t=${codeIn(sent[0], 'u')}`, undefined, { origin: null })).json, { ok: true, state: 'unsubscribed' });
  assert.equal(rowOf(env, 'new@example.com').status, 'unsubscribed'); assert.equal(rowOf(env, 'waiting@example.com').status, 'confirmed');
});

test('add with welcome: the email is skipped, and the address still added, when the day\'s limit is reached, sending is off or the provider refuses', async () => {
  const one = (email) => ({ emails: [email], welcome: true, source: 'manual' });
  // the day's limit: two left, three asked for
  let env = makeEnv({ DAILY_EMAIL_LIMIT: '5' }); let a = admin(client(env));
  env.DB.raw.prepare("INSERT INTO daily (day, sent) VALUES ('2026-01-15', 3)").run();
  let r = await a('POST', ADD, { emails: ['one@example.com', 'two@example.com', 'three@example.com'], welcome: true, source: 'import' });
  assert.deepEqual(r.json.results.map((x) => [x.outcome, x.mail]), [['added', 'sent'], ['added', 'sent'], ['added', 'skipped']]);
  assert.equal(r.json.mailed, 2); assert.equal(r.json.notMailed, 1); assert.equal(sent.length, 2);
  assert.equal(env.DB.raw.prepare('SELECT sent FROM daily').get().sent, 5); assert.equal(rowOf(env, 'three@example.com').status, 'confirmed');
  assert.deepEqual((await a('POST', ADD, one('four@example.com'))).json, { results: [{ email: 'four@example.com', outcome: 'added', mail: 'skipped' }], mailed: 0, notMailed: 1 });
  assert.equal(sent.length, 2);
  // the provider refuses, or does not answer
  for (const state of ['refuse', 'down']) {
    env = makeEnv(); a = admin(client(env)); sent = []; resend = state;
    r = await a('POST', ADD, one('reader@example.com'));
    assert.equal(r.status, 200, state);
    assert.deepEqual(r.json, { results: [{ email: 'reader@example.com', outcome: 'added', mail: 'skipped' }], mailed: 0, notMailed: 1 });
    assert.equal(rowOf(env, 'reader@example.com').status, 'confirmed'); assert.equal(total(env, 'daily'), 0, 'an email that did not go is not counted');
  }
  resend = 'ok';
  // sending is switched off: the Worker has no key for the provider
  env = makeEnv({ RESEND_API_KEY: undefined }); a = admin(client(env));
  assert.deepEqual((await a('POST', ADD, one('reader@example.com'))).json, { results: [{ email: 'reader@example.com', outcome: 'added', mail: 'skipped' }], mailed: 0, notMailed: 1 });
  assert.equal(sent.length, 0); assert.equal(rowOf(env, 'reader@example.com').status, 'confirmed');
  // NEWSLETTER_SEND only holds back the article emails; like the confirmation and welcome emails, this one still goes
  env = makeEnv({ NEWSLETTER_SEND: 'false' }); a = admin(client(env));
  assert.equal((await a('POST', ADD, one('reader@example.com'))).json.results[0].mail, 'sent');
});

test('add: a body that is not what the route expects is 400 and stores nothing', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const ok = { emails: ['reader@example.com'], welcome: false, source: 'manual' };
  const many = (n) => Array.from({ length: n }, (_, i) => `reader${i}@example.com`);
  const bad = [
    ['not JSON', '{"emails":', 'body'], ['a list', [ok], 'body'], ['a string', '"hello"', 'body'], ['null', 'null', 'body'], ['nothing', '', 'body'],
    ['no emails', { ...ok, emails: undefined }, 'emails'], ['emails not a list', { ...ok, emails: 'reader@example.com' }, 'emails'], ['an empty list', { ...ok, emails: [] }, 'emails'],
    ['51 addresses', { ...ok, emails: many(51) }, 'emails'], ['an address that is not text', { ...ok, emails: ['reader@example.com', 7] }, 'emails'], ['an address of 321 characters', { ...ok, emails: ['x'.repeat(321)] }, 'emails'],
    ['no welcome', { ...ok, welcome: undefined }, 'welcome'], ['welcome as a word', { ...ok, welcome: 'true' }, 'welcome'],
    ['no source', { ...ok, source: undefined }, 'source'], ['the source of the public form', { ...ok, source: 'site' }, 'source'], ['an unknown source', { ...ok, source: 'Manual' }, 'source'],
    ['again as a word', { ...ok, again: 'true' }, 'again'], ['again as null', { ...ok, again: null }, 'again'],
    ['welcome to more than 5 addresses', { ...ok, emails: many(6), welcome: true }, 'too many'],
    ['a body past the size limit', { ...ok, note: 'x'.repeat(20000) }, 'body'],
  ];
  for (const [what, body, error] of bad) {
    const r = await a('POST', ADD, body);
    assert.equal(r.status, 400, what); assert.deepEqual(r.json, { error }, what);
  }
  assert.equal(total(env), 0); assert.equal(sent.length, 0);
  // the edges that are allowed: 50 addresses without a welcome, 5 with one, and 50 texts of 320 characters
  assert.equal((await a('POST', ADD, { ...ok, emails: many(50) })).json.results.filter((x) => x.outcome === 'added').length, 50);
  const five = await a('POST', ADD, { ...ok, emails: many(55).slice(50), welcome: true });
  assert.equal(five.json.mailed, 5); assert.equal(total(env), 55);
  const wide = await a('POST', ADD, { ...ok, emails: Array.from({ length: 50 }, () => 'x'.repeat(320)) });
  assert.equal(wide.status, 200); assert.ok(wide.json.results.every((x) => x.outcome === 'invalid' && x.email.length === 254));
});

test('add: a row that changes while the request is at work is left alone', async () => {
  const env = makeEnv(); const a = admin(client(env));
  put(env, 'waiting@example.com', { status: 'pending' });
  // between the read and the write, the reader of the waiting row leaves and somebody signs the new address up on the site
  const base = env.DB; let batches = 0;
  env.DB = { prepare: (sql) => base.prepare(sql), raw: base.raw, batch: (list) => {
    if (++batches === 2) { base.raw.prepare("UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = ? WHERE email = 'waiting@example.com'").run(SEC); put(env, 'new@example.com', { status: 'pending', created: SEC }); }
    return base.batch(list);
  } };
  const r = await a('POST', ADD, { emails: ['waiting@example.com', 'new@example.com', 'other@example.com'], welcome: true, source: 'manual' });
  assert.deepEqual(r.json, { results: [
    { email: 'waiting@example.com', outcome: 'already', mail: 'none' },
    { email: 'new@example.com', outcome: 'already', mail: 'none' },
    { email: 'other@example.com', outcome: 'added', mail: 'sent' },
  ], mailed: 1, notMailed: 0 });
  assert.equal(rowOf(env, 'waiting@example.com').status, 'unsubscribed', 'still out'); assert.equal(rowOf(env, 'new@example.com').status, 'pending');
  assert.deepEqual(sent.map((m) => m.to), ['other@example.com']);
});

/* ---------- POST /v1/admin/newsletter/people/:id ---------- */
test('one reader: unsubscribe without an email, remove for good, 404 for an unknown id, 400 for anything else', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const act = put(env, 'active@example.com');
  const wait = put(env, 'waiting@example.com', { status: 'pending' });
  const left = put(env, 'left@example.com', { status: 'unsubscribed', created: SEC - 700 });
  const one = (id, body) => a('POST', `/v1/admin/newsletter/people/${id}`, body);
  for (const id of [act, wait]) {
    const r = await one(id, { action: 'unsubscribe' });
    assert.equal(r.status, 200); assert.deepEqual(r.json, { ok: true });
  }
  assert.equal(rowOf(env, 'active@example.com').status, 'unsubscribed'); assert.equal(rowOf(env, 'active@example.com').unsubscribed_at, SEC);
  assert.equal(rowOf(env, 'waiting@example.com').status, 'unsubscribed');
  forward(60);
  assert.deepEqual((await one(left, { action: 'unsubscribe' })).json, { ok: true }, 'already unsubscribed is fine');
  assert.deepEqual((await one(act, { action: 'unsubscribe' })).json, { ok: true });
  assert.equal(rowOf(env, 'left@example.com').unsubscribed_at, SEC - 580, 'and the time the reader left is kept'); assert.equal(rowOf(env, 'active@example.com').unsubscribed_at, SEC);
  assert.equal(sent.length, 0, 'no email is sent');
  assert.deepEqual((await a('GET', '/v1/admin/newsletter/people?view=unsubscribed')).json.counts, { active: 0, pending: 0, unsubscribed: 3 });
  for (const body of [{ action: 'delete' }, { action: 'Remove' }, {}, { action: null }, '[]', 'x']) {
    const r = await one(act, body);
    assert.equal(r.status, 400, JSON.stringify(body)); assert.deepEqual(r.json, { error: 'action' });
  }
  for (const action of ['unsubscribe', 'remove']) {
    const r = await one(987654, { action });
    assert.equal(r.status, 404, action); assert.deepEqual(r.json, { error: 'not found' });
  }
  assert.equal(total(env), 3);
  assert.deepEqual((await one(act, { action: 'remove' })).json, { ok: true });
  assert.equal(rowOf(env, 'active@example.com'), undefined, 'the row is erased'); assert.equal(total(env), 2);
  assert.equal((await one(act, { action: 'remove' })).status, 404, 'gone is gone');
});

/* ---------- the free plan allows 50 subrequests per request ---------- */
test('an admin request makes few database calls, however many addresses it carries', async () => {
  const env = makeEnv(); const base = env.DB; let n = 0;
  const count = (s) => ({ bind: (...x) => count(s.bind(...x)), first: () => { n += 1; return s.first(); }, all: () => { n += 1; return s.all(); }, run: () => { n += 1; return s.run(); }, _exec: () => s._exec() });
  env.DB = { prepare: (sql) => count(base.prepare(sql)), batch: (list) => { n += 1; return base.batch(list); }, raw: base.raw }; // one batch is one call, as on D1
  const a = admin(client(env));
  const calls = async (method, path, body) => { n = 0; const r = await a(method, path, body); assert.equal(r.status, 200, path); return n; };
  for (let i = 0; i < 10; i++) put(env, `old${i}@example.com`, { status: ['pending', 'confirmed', 'unsubscribed'][i % 3] });
  const fifty = [...Array.from({ length: 40 }, (_, i) => `new${i}@example.com`), ...Array.from({ length: 10 }, (_, i) => `old${i}@example.com`)];
  assert.equal(await calls('POST', ADD, { emails: fifty, welcome: false, source: 'import', again: true }), 4, 'the two limit calls, one read, one write');
  assert.equal(total(env), 50);
  assert.equal(await calls('POST', ADD, { emails: ['a@example.com', 'b@example.com', 'c@example.com', 'd@example.com', 'e@example.com'], welcome: true, source: 'manual' }), 5, 'and one more for the day\'s count of emails');
  assert.equal(sent.length, 5);
  assert.equal(await calls('GET', '/v1/admin/newsletter/people?view=all&q=example&limit=100'), 3);
  assert.equal(await calls('GET', '/v1/admin/newsletter/feed?since=0'), 3);
  assert.equal(await calls('POST', '/v1/admin/newsletter/people/1', { action: 'unsubscribe' }), 3);
  assert.equal(await calls('POST', '/v1/admin/newsletter/people/1', { action: 'remove' }), 3);
});
