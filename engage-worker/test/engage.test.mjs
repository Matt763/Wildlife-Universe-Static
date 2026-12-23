// Tests for the comments + reactions Worker. They run the real Worker code against a local SQLite copy of D1 (dev/d1.mjs).
//   node --test engage-worker/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { makeDb } from '../dev/d1.mjs';

const ORIGIN = 'https://site.test';
const ADMIN = 'admin-token-admin-token-1234';
const SLUG = 'monarch-butterfly';
const OTHER = 'emperor-dragonfly';
let seq = 0;
const cidOf = () => `cid-${String(++seq).padStart(4, '0')}-abcdefghijkl`;
const ipOf = () => `10.0.${Math.floor(++seq / 250)}.${seq % 250}`;

// pretend site (slugs.json) and pretend Resend; everything else is refused
let sent = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === `${ORIGIN}/data/slugs.json`) return new Response(JSON.stringify([SLUG, OTHER]), { status: 200 });
  if (u === 'https://api.resend.com/emails') { sent.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
  if (u === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
    const t = new URLSearchParams(init.body).get('response');
    const good = t === 'good-token', foreign = t === 'foreign-token';
    return new Response(JSON.stringify({ success: good || foreign, hostname: foreign ? 'evil.example' : 'site.test' }), { status: 200 });
  }
  return realFetch(url, init);
};

function makeEnv(extra = {}) {
  return { DB: makeDb(), ALLOWED_ORIGINS: ORIGIN, SITE_ORIGIN: ORIGIN, HASH_SALT: 'salt', ADMIN_TOKEN: ADMIN, ...extra };
}
function client(env, ip = ipOf()) {
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const call = async (method, path, body, { origin = ORIGIN, token } = {}) => {
    const headers = { 'CF-Connecting-IP': ip };
    if (origin) headers.Origin = origin;
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await worker.fetch(new Request(`https://api.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
    await Promise.all(pending.splice(0));
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null, headers: res.headers };
  };
  return { call, ip };
}
const admin = (c) => (method, path, body) => c.call(method, path, body, { origin: null, token: ADMIN });
const say = (c, slug, body, extra = {}) => c.call('POST', `/v1/posts/${slug}/comments`, { name: 'Amina', body, cid: cidOf(), ...extra });

test('an unknown article has no page and cannot be reacted to', async () => {
  const env = makeEnv(); const c = client(env);
  assert.equal((await c.call('GET', '/v1/posts/not-an-article')).status, 404);
  assert.equal((await c.call('POST', '/v1/posts/not-an-article/react', { cid: cidOf(), type: 'like' })).status, 404);
  assert.equal((await c.call('POST', '/v1/posts/Bad_Slug/comments', { name: 'Amina', body: 'Hello there', cid: cidOf() })).status, 404);
});

test('reactions: one per visitor, change, remove, counts and validation', async () => {
  const env = makeEnv(); const c = client(env); const cid = cidOf();
  let r = await c.call('POST', `/v1/posts/${SLUG}/react`, { cid, type: 'like' });
  assert.equal(r.status, 200); assert.equal(r.json.stats.r.like, 1);
  r = await c.call('POST', `/v1/posts/${SLUG}/react`, { cid, type: 'like' });
  assert.equal(r.json.stats.r.like, 1, 'the same reaction twice counts once');
  r = await c.call('POST', `/v1/posts/${SLUG}/react`, { cid, type: 'sad' });
  assert.deepEqual(r.json.stats.r, { like: 0, amazed: 0, sad: 1, angry: 0 });
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}?cid=${cid}`)).json.mine, 'sad');
  r = await c.call('POST', `/v1/posts/${SLUG}/react`, { cid: cidOf(), type: 'amazed' });
  assert.deepEqual(r.json.stats.r, { like: 0, amazed: 1, sad: 1, angry: 0 });
  r = await c.call('POST', `/v1/posts/${SLUG}/react`, { cid, type: null });
  assert.deepEqual(r.json.stats.r, { like: 0, amazed: 1, sad: 0, angry: 0 });
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}?cid=${cid}`)).json.mine, null);
  assert.equal((await c.call('POST', `/v1/posts/${SLUG}/react`, { cid, type: 'love' })).status, 400);
  assert.equal((await c.call('POST', `/v1/posts/${SLUG}/react`, { cid: 'short', type: 'like' })).status, 400);
  const many = await c.call('GET', `/v1/stats?slugs=${SLUG},${OTHER},nope_bad`);
  assert.equal(many.json[SLUG].r.amazed, 1); assert.deepEqual(many.json[OTHER], { c: 0, r: { like: 0, amazed: 0, sad: 0, angry: 0 } }); assert.equal(many.json.nope_bad, undefined);
});

test('POST from another site or with no Origin is refused; the admin route needs a token instead', async () => {
  const env = makeEnv(); const c = client(env);
  assert.equal((await c.call('POST', `/v1/posts/${SLUG}/react`, { cid: cidOf(), type: 'like' }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await c.call('POST', `/v1/posts/${SLUG}/react`, { cid: cidOf(), type: 'like' }, { origin: null })).status, 403);
  assert.equal((await c.call('GET', '/v1/admin/comments', undefined, { origin: null })).status, 401);
  assert.equal((await c.call('GET', '/v1/admin/comments', undefined, { origin: null, token: 'wrong-token-wrong-token' })).status, 401);
  const noToken = makeEnv({ ADMIN_TOKEN: undefined });
  assert.equal((await client(noToken).call('GET', '/v1/admin/comments', undefined, { origin: null, token: 'anything-anything-12345' })).status, 401, 'no admin token set = no admin');
  const ok = await c.call('GET', `/v1/posts/${SLUG}`, undefined, { origin: ORIGIN });
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
});

test('a clean comment is published at once and listed; the author gets a one-time token', async () => {
  const env = makeEnv(); const c = client(env);
  const r = await say(c, SLUG, 'Lovely article. The migration map was my favourite part.');
  assert.equal(r.status, 201); assert.equal(r.json.status, 'approved'); assert.match(r.json.token, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(r.json.comment.name, 'Amina');
  const page = await c.call('GET', `/v1/posts/${SLUG}`);
  assert.equal(page.json.stats.c, 1); assert.equal(page.json.comments.length, 1); assert.equal(page.json.comments[0].body, 'Lovely article. The migration map was my favourite part.');
  const row = env.DB.raw.prepare('SELECT manage_hash FROM comments').get();
  assert.notEqual(row.manage_hash, r.json.token); assert.equal(row.manage_hash.length, 64);
  assert.equal(JSON.stringify(page.json).includes(r.json.token), false, 'the token is never in a public listing');
});

test('bad input: honeypot, too fast, links, short, long, no visitor id, a repeat', async () => {
  const env = makeEnv(); const c = client(env);
  const bot = await say(c, SLUG, 'Nice article, thank you.', { website: 'http://spam.test' });
  assert.equal(bot.status, 202); assert.equal(bot.json.id, undefined);
  assert.equal((await say(c, SLUG, 'Nice article, thank you.', { ts: Date.now() - 500 })).json.id, undefined, 'a form sent in half a second is a bot');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM comments').get().n, 0);
  assert.equal((await say(c, SLUG, 'see https://spam.test now')).status, 400);
  assert.equal((await say(c, SLUG, 'visit buy-pills.com today')).status, 400);
  assert.equal((await say(c, SLUG, 'ok')).status, 400);
  assert.equal((await say(c, SLUG, 'x'.repeat(1501))).status, 400);
  assert.equal((await c.call('POST', `/v1/posts/${SLUG}/comments`, { name: 'A', body: 'A fine comment here', cid: cidOf() })).status, 400);
  assert.equal((await c.call('POST', `/v1/posts/${SLUG}/comments`, { name: 'Amina', body: 'A fine comment here', cid: 'x' })).status, 400);
  const cid = cidOf();
  const first = await c.call('POST', `/v1/posts/${SLUG}/comments`, { name: 'Amina', body: 'Exactly the same words', cid });
  const again = await c.call('POST', `/v1/posts/${SLUG}/comments`, { name: 'Amina', body: 'Exactly the same words', cid });
  assert.equal(first.json.status, 'approved'); assert.equal(again.json.status, 'duplicate'); assert.equal(again.json.id, undefined);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM comments').get().n, 1);
});

test('a flagged comment is held, the owner is told, and approve / hide move the count', async () => {
  const env = makeEnv({ RESEND_API_KEY: 're_x', OWNER_EMAIL: 'owner@site.test', MAIL_FROM: 'Wildlife Universe <news@site.test>' });
  const c = client(env); const a = admin(c); sent = [];
  const r = await say(c, SLUG, 'You are a stupid idiot and this article is crap');
  assert.equal(r.status, 202); assert.equal(r.json.status, 'pending'); assert.ok(r.json.id && r.json.token);
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}`)).json.comments.length, 0, 'a held comment is not public');
  assert.equal(sent.length, 1); assert.equal(sent[0].to[0], 'owner@site.test'); assert.match(sent[0].text, /comments\.mjs approve \d+/);
  const list = await a('GET', '/v1/admin/comments?status=pending');
  assert.equal(list.json.comments.length, 1); assert.ok(list.json.comments[0].flag);
  let ap = await a('POST', `/v1/admin/comments/${r.json.id}`, { action: 'approve' });
  assert.equal(ap.json.stats.c, 1);
  ap = await a('POST', `/v1/admin/comments/${r.json.id}`, { action: 'approve' });
  assert.equal(ap.json.stats.c, 1, 'approving twice counts once');
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}`)).json.comments.length, 1);
  const hide = await a('POST', `/v1/admin/comments/${r.json.id}`, { action: 'spam' });
  assert.equal(hide.json.stats.c, 0);
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}`)).json.comments.length, 0);
  assert.equal((await a('POST', `/v1/admin/comments/${r.json.id}`, { action: 'dance' })).status, 400);
  assert.equal((await a('POST', '/v1/admin/comments/9999', { action: 'approve' })).status, 404);
});

test('with no mail keys no alert is sent, and AUTO_APPROVE=false holds everything', async () => {
  sent = [];
  const env = makeEnv({ AUTO_APPROVE: 'false' }); const c = client(env);
  const r = await say(c, SLUG, 'A perfectly polite comment about butterflies.');
  assert.equal(r.json.status, 'pending'); assert.equal(sent.length, 0);
});

test('team-like names are held; the owner can reply as the team', async () => {
  const env = makeEnv(); const c = client(env); const a = admin(c);
  for (const n of ['Admin', 'Moderator', 'Wildlife Universe', 'Ad min', '4dm1n']) {
    const r = await say(client(env), SLUG, 'Thank you for the article.', { name: n }); // each call is its own visitor
    assert.equal(r.json.status, 'pending', `${n} must be held`);
  }
  assert.equal((await say(client(env), SLUG, 'Thank you for the article.', { name: 'Teamwork Lover' })).json.status, 'approved');
  const top = await say(client(env), SLUG, 'Where does the monarch spend the winter?', { name: 'Ruth' });
  const rep = await a('POST', '/v1/admin/reply', { parent: top.json.id, body: 'In the oyamel fir forests of central Mexico.' });
  assert.equal(rep.status, 201); assert.equal(rep.json.comment.team, true); assert.equal(rep.json.comment.name, 'Wildlife Universe Team');
  const page = (await c.call('GET', `/v1/posts/${SLUG}`)).json;
  const conv = page.comments.find((x) => x.id === top.json.id);
  assert.equal(conv.replies.length, 1); assert.equal(conv.replies[0].team, true);
  assert.equal((await a('POST', '/v1/admin/reply', { parent: 99999, body: 'Hello' })).status, 400);
});

test('replies: only under a published top-level comment of the same article', async () => {
  const env = makeEnv(); const c = client(env);
  const top = await say(client(env), SLUG, 'The first comment on this one.');
  const r1 = await say(client(env), SLUG, 'A reply to it.', { parent: top.json.id });
  assert.equal(r1.status, 201);
  assert.equal((await say(client(env), SLUG, 'A reply to a reply.', { parent: r1.json.id })).status, 400);
  assert.equal((await say(client(env), OTHER, 'Wrong article for this parent.', { parent: top.json.id })).status, 400);
  assert.equal((await say(client(env), SLUG, 'Parent that does not exist.', { parent: 4242 })).status, 400);
  const page = (await c.call('GET', `/v1/posts/${SLUG}`)).json;
  assert.equal(page.stats.c, 2); assert.equal(page.comments[0].replies[0].body, 'A reply to it.');
});

test('edit: needs the token, works in the window, runs the screen again, stops at the first reply', async () => {
  const env = makeEnv(); const c = client(env);
  const r = await say(c, SLUG, 'First version of my comment.');
  const { id, token } = r.json;
  assert.equal((await c.call('POST', `/v1/comments/${id}/edit`, { token: 'A'.repeat(32), body: 'Hacked text here' })).status, 404);
  assert.equal((await c.call('POST', `/v1/comments/${id}/edit`, { token: 'short', body: 'Hacked text here' })).status, 404);
  let e = await c.call('POST', `/v1/comments/${id}/edit`, { token, body: 'Second version of my comment.' });
  assert.equal(e.status, 200); assert.equal(e.json.status, 'approved'); assert.ok(e.json.comment.edited);
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}`)).json.comments[0].body, 'Second version of my comment.');
  assert.equal(env.DB.raw.prepare('SELECT prev_body FROM comments WHERE id = ?').get(id).prev_body, 'First version of my comment.');
  e = await c.call('POST', `/v1/comments/${id}/edit`, { token, body: 'Now you are a stupid idiot' });
  assert.equal(e.json.status, 'pending'); assert.equal(e.json.stats.c, 0, 'an edit that is held leaves the page');
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}`)).json.comments.length, 0);
  assert.equal((await c.call('POST', `/v1/comments/${id}/edit`, { token, body: 'Back to polite words again.' })).status, 409, 'a held comment cannot be edited');

  const t2 = await say(client(env), SLUG, 'Another comment that will get a reply.');
  await say(client(env), SLUG, 'Here is the reply.', { parent: t2.json.id });
  assert.equal((await c.call('POST', `/v1/comments/${t2.json.id}/edit`, { token: t2.json.token, body: 'Changed after reply' })).status, 409);

  const t3 = await say(client(env), SLUG, 'A comment I will not touch in time.');
  await new Promise((ok) => setTimeout(ok, 30));
  const slow = makeEnv({ EDIT_WINDOW_MINUTES: '0.0001' }); // 6 milliseconds
  const c4 = client(slow); const t4 = await say(c4, SLUG, 'Too slow to edit this one.');
  await new Promise((ok) => setTimeout(ok, 30));
  assert.equal((await c4.call('POST', `/v1/comments/${t4.json.id}/edit`, { token: t4.json.token, body: 'Late edit attempt' })).status, 409);
  assert.ok(t3.json.id);
});

test('delete: a plain comment disappears; one with replies becomes a tombstone that goes when its last reply does', async () => {
  const env = makeEnv(); const c = client(env);
  const solo = await say(c, SLUG, 'A comment I will delete again.');
  assert.equal((await c.call('POST', `/v1/comments/${solo.json.id}/delete`, { token: 'B'.repeat(32) })).status, 404);
  let d = await c.call('POST', `/v1/comments/${solo.json.id}/delete`, { token: solo.json.token });
  assert.equal(d.json.removed, 'deleted'); assert.equal(d.json.stats.c, 0);
  assert.equal((await c.call('POST', `/v1/comments/${solo.json.id}/delete`, { token: solo.json.token })).status, 404, 'gone is gone');

  const top = await say(client(env), SLUG, 'The top comment with a reply.');
  const rep = await say(client(env), SLUG, 'The reply under it.', { parent: top.json.id });
  d = await c.call('POST', `/v1/comments/${top.json.id}/delete`, { token: top.json.token });
  assert.equal(d.json.removed, 'tombstone'); assert.equal(d.json.stats.c, 1);
  let page = (await c.call('GET', `/v1/posts/${SLUG}`)).json;
  assert.equal(page.comments[0].deleted, true); assert.equal(page.comments[0].name, ''); assert.equal(page.comments[0].body, 'This comment was deleted.'); assert.equal(page.comments[0].replies.length, 1);
  const raw = env.DB.raw.prepare('SELECT name, body, cid, ip_hash, manage_hash FROM comments WHERE id = ?').get(top.json.id);
  assert.deepEqual(Object.values(raw), ['', '', null, null, null], 'a tombstone keeps nothing of the author');
  d = await c.call('POST', `/v1/comments/${rep.json.id}/delete`, { token: rep.json.token });
  assert.equal(d.json.stats.c, 0);
  page = (await c.call('GET', `/v1/posts/${SLUG}`)).json;
  assert.equal(page.comments.length, 0, 'the tombstone goes with its last reply');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM comments').get().n, 0);
});

test('comment likes: once per visitor, undo, counts, and the visitor is told which they liked', async () => {
  const env = makeEnv(); const c = client(env);
  const r = await say(c, SLUG, 'A comment worth liking.');
  const cid = cidOf(); const id = r.json.id;
  let l = await c.call('POST', `/v1/comments/${id}/like`, { cid, on: true });
  assert.equal(l.json.likes, 1);
  l = await c.call('POST', `/v1/comments/${id}/like`, { cid, on: true });
  assert.equal(l.json.likes, 1, 'liking twice counts once');
  l = await c.call('POST', `/v1/comments/${id}/like`, { cid: cidOf(), on: true });
  assert.equal(l.json.likes, 2);
  let page = (await c.call('GET', `/v1/posts/${SLUG}?cid=${cid}`)).json;
  assert.deepEqual(page.liked, [id]); assert.equal(page.comments[0].likes, 2);
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}`)).json.liked, undefined);
  l = await c.call('POST', `/v1/comments/${id}/like`, { cid, on: false });
  assert.equal(l.json.likes, 1);
  assert.equal((await c.call('POST', `/v1/comments/${id}/like`, { cid, on: 'yes' })).status, 400);
  assert.equal((await c.call('POST', '/v1/comments/9999/like', { cid, on: true })).status, 404);
});

test('limits: five comments an hour from one network, sixty reactions per ten minutes', async () => {
  const env = makeEnv(); const c = client(env, '203.0.113.9');
  for (let i = 1; i <= 5; i++) assert.equal((await say(c, SLUG, `Comment number ${i} from one network`)).status, 201);
  assert.equal((await say(c, SLUG, 'Comment number six from one network')).status, 429);
  const other = client(env, '203.0.113.10');
  assert.equal((await say(other, SLUG, 'A different network is fine')).status, 201);
  const r = client(env, '203.0.113.11'); let last;
  for (let i = 0; i < 61; i++) last = await r.call('POST', `/v1/posts/${SLUG}/react`, { cid: cidOf(), type: 'like' });
  assert.equal(last.status, 429);
});

test('a long conversation list is paged, newest first', async () => {
  const env = makeEnv(); const c = client(env);
  for (let i = 1; i <= 23; i++) {
    env.DB.raw.prepare("INSERT INTO comments(slug, parent_id, name, body, status, created) VALUES(?, NULL, 'Sam', ?, 'approved', ?)").run(SLUG, `Comment ${i}`, 1000 + i);
  }
  await c.call('GET', `/v1/posts/${SLUG}`); // registers the post
  const p1 = (await c.call('GET', `/v1/posts/${SLUG}`)).json;
  assert.equal(p1.comments.length, 20); assert.equal(p1.more, true); assert.equal(p1.next, 20); assert.equal(p1.comments[0].body, 'Comment 23');
  const p2 = (await c.call('GET', `/v1/posts/${SLUG}?offset=${p1.next}`)).json;
  assert.equal(p2.comments.length, 3); assert.equal(p2.more, undefined); assert.equal(p2.comments[2].body, 'Comment 1');
});

test('the word screen: abuse, scams, contact details and shouting are held; ordinary wildlife talk is not', async () => {
  const env = makeEnv();
  const held = ['Call me on +255 712 345 678 for a great deal', 'THIS ARTICLE IS COMPLETELY WRONG AND YOU SHOULD ALL BE ASHAMED OF YOURSELVES', 'You are a stupid idiot', 'Make money fast, work from home, guaranteed income'];
  for (const text of held) assert.equal((await say(client(env), SLUG, text)).json.status, 'pending', text);
  assert.equal((await say(client(env), SLUG, 'Send me an email at someone@example.com')).status, 400, 'an address looks like a link and is refused outright');
  const fine = ['Black mamba bites are rare but serious.', 'The class of animals called Aves includes the kiwi.', 'I assess the population as stable; that is a good sign.', 'Cock-of-the-rock is such a beautiful bird!', 'Great tits and blue tits visit my feeder every winter.', 'The wild jackass, or onager, lives on the Asian steppe.', 'Harry Smith filmed the pied crow near Scunthorpe.'];
  for (const text of fine) assert.equal((await say(client(env), SLUG, text)).json.status, 'approved', text);
});

test('the moderator can hide or delete a conversation; the count follows', async () => {
  const env = makeEnv(); const c = client(env); const a = admin(c);
  const top = await say(client(env), SLUG, 'A conversation starter.');
  await say(client(env), SLUG, 'And a reply to it.', { parent: top.json.id });
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}`)).json.stats.c, 2);
  const gone = await a('POST', `/v1/admin/comments/${top.json.id}`, { action: 'delete' });
  assert.equal(gone.json.stats.c, 0);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM comments').get().n, 0);
});

test('the daily clean-up forgets expired rate-limit counters and keeps live ones', async () => {
  const env = makeEnv(); const c = client(env);
  await say(c, SLUG, 'A comment so a counter exists.');
  env.DB.raw.prepare("INSERT INTO hits(k, n, expires) VALUES('old', 3, 1)").run();
  const before = env.DB.raw.prepare('SELECT COUNT(*) AS n FROM hits').get().n;
  const jobs = []; await worker.scheduled({}, env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs);
  const after = env.DB.raw.prepare('SELECT k FROM hits').all().map((r) => r.k);
  assert.ok(before > 1); assert.ok(!after.includes('old')); assert.ok(after.length >= 1);
});

test('with Turnstile switched on, a comment needs a real token from one of our own pages', async () => {
  const env = makeEnv({ TURNSTILE_SECRET: 'secret', ALLOWED_ORIGINS: 'https://site.test' });
  const ok = (c, tt) => say(c, SLUG, 'A lovely article about monarchs.', { tt, ts: Date.now() - 10000 });
  assert.equal((await ok(client(env), undefined)).status, 400);
  assert.equal((await ok(client(env), 'bad-token')).status, 400);
  assert.equal((await ok(client(env), 'foreign-token')).status, 400);
  const good = await ok(client(env), 'good-token');
  assert.equal(good.status, 201);
  assert.equal(good.json.status, 'approved');
});

/* ---------- a very busy article: paging by cursor, replies capped and paged ---------- */
// rows go straight into the database: the public route's speed limits would make a few thousand comments take minutes
async function seed(env, slug, tops, repliesOf = {}) {
  const st = [env.DB.prepare('INSERT OR IGNORE INTO post_stats(slug) VALUES(?)').bind(slug)];
  for (let i = 0; i < tops; i++) st.push(env.DB.prepare("INSERT INTO comments(id, slug, parent_id, name, body, status, created) VALUES(?, ?, NULL, 'Amina', ?, 'approved', ?)").bind(i + 1, slug, `Top comment number ${i + 1}`, 1000 + Math.floor(i / 3)));   // three share each timestamp
  let id = tops;
  for (const [parent, n] of Object.entries(repliesOf)) for (let k = 0; k < n; k++) st.push(env.DB.prepare("INSERT INTO comments(id, slug, parent_id, name, body, status, created) VALUES(?, ?, ?, 'Sven', ?, 'approved', ?)").bind(++id, slug, Number(parent), `Reply ${k + 1} to ${parent}`, 5000 + Math.floor(k / 2)));
  for (let i = 0; i < st.length; i += 50) await env.DB.batch(st.slice(i, i + 50));
}

test('a busy article pages by cursor: every conversation once, newest first, none lost when one is posted meanwhile', async () => {
  const env = makeEnv(); const c = client(env);
  await seed(env, SLUG, 95);
  const seen = [];
  let r = (await c.call('GET', `/v1/posts/${SLUG}?rl=3`)).json;
  assert.equal(r.comments.length, 20); assert.ok(r.more); assert.match(r.cursor, /^\d+\.\d+$/);
  seen.push(...r.comments.map((x) => x.id));
  // someone posts while the reader is on page one: with ?offset the second page would repeat a comment, with the cursor it does not
  await env.DB.prepare("INSERT INTO comments(id, slug, parent_id, name, body, status, created) VALUES(9000, ?, NULL, 'Late', 'Posted meanwhile', 'approved', 99999)").bind(SLUG).run();
  let pages = 1;
  while (r.more) { r = (await c.call('GET', `/v1/posts/${SLUG}?rl=3&before=${r.cursor}`)).json; seen.push(...r.comments.map((x) => x.id)); assert.ok(++pages < 10); }
  assert.equal(pages, 5);
  assert.equal(seen.length, 95); assert.equal(new Set(seen).size, 95);
  assert.deepEqual(seen, Array.from({ length: 95 }, (_, i) => 95 - i));   // newest first, ties broken by id
  assert.equal(r.cursor, undefined);
  assert.equal((await c.call('GET', `/v1/posts/${SLUG}?before=nonsense`)).status, 400);
});

test('replies are capped per conversation and the rest come a page at a time', async () => {
  const env = makeEnv(); const c = client(env);
  await seed(env, SLUG, 25, { 25: 47, 24: 2, 3: 30 });
  const page = (await c.call('GET', `/v1/posts/${SLUG}?rl=3`)).json;
  const big = page.comments.find((x) => x.id === 25), small = page.comments.find((x) => x.id === 24), none = page.comments.find((x) => x.id === 23);
  assert.equal(big.replies.length, 3); assert.equal(big.replyCount, 47);
  assert.deepEqual(big.replies.map((x) => x.body), ['Reply 1 to 25', 'Reply 2 to 25', 'Reply 3 to 25']);
  assert.equal(small.replies.length, 2); assert.equal(small.replyCount, 2);
  assert.equal(none.replies.length, 0); assert.equal(none.replyCount, 0);
  assert.ok(JSON.stringify(page).length < 12000);
  // the rest of the big conversation, 20 at a time, oldest first, starting after the ones already shown
  const got = big.replies.map((x) => x.id);
  let r = (await c.call('GET', `/v1/comments/25/replies?after=${big.replies[2].at}.${big.replies[2].id}`)).json;
  assert.equal(r.replies.length, 20); assert.ok(r.more);
  got.push(...r.replies.map((x) => x.id));
  r = (await c.call('GET', `/v1/comments/25/replies?after=${r.cursor}`)).json; got.push(...r.replies.map((x) => x.id));
  r = (await c.call('GET', `/v1/comments/25/replies?after=${r.cursor}`)).json; got.push(...r.replies.map((x) => x.id));
  assert.equal(r.more, undefined);
  assert.equal(got.length, 47); assert.equal(new Set(got).size, 47);
  assert.deepEqual(got, got.slice().sort((a, b) => a - b));
  // a reply is not a conversation, and neither is a comment that does not exist
  assert.equal((await c.call('GET', `/v1/comments/${got[0]}/replies`)).status, 404);
  assert.equal((await c.call('GET', '/v1/comments/77777/replies')).status, 404);
  assert.equal((await c.call('GET', '/v1/comments/25/replies?after=x')).status, 400);
});

test('a page that does not ask for a reply limit still gets whole conversations, but never more than 200 replies each', async () => {
  const env = makeEnv(); const c = client(env);
  await seed(env, SLUG, 3, { 3: 260, 2: 4 });
  const page = (await c.call('GET', `/v1/posts/${SLUG}`)).json;
  assert.equal(page.comments.find((x) => x.id === 3).replies.length, 200);
  assert.equal(page.comments.find((x) => x.id === 3).replyCount, 260);
  assert.equal(page.comments.find((x) => x.id === 2).replies.length, 4);   // the big conversation no longer eats the others' share
});
