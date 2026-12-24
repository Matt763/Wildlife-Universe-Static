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

/* ---------- the admin routes: who may call and how often ---------- */
// The Worker reads the time from Date.now() (util.js). These tests set it, so none can straddle two ten-minute windows.
async function atTime(start, fn) {
  const real = Date.now; let t = start;
  Date.now = () => t;
  try { await fn((ms) => { t += ms; }); } finally { Date.now = real; }
}
const NOON = Date.UTC(2026, 0, 15, 12, 0, 0); // the first millisecond of a ten-minute window
const guess = (c) => c.call('GET', '/v1/admin/comments', undefined, { origin: null, token: 'wrong-token-wrong-token' });

test('the right admin token is not held back: seventy calls in a row all pass', async () => {
  const env = makeEnv(); const a = admin(client(env, '198.51.100.7'));
  await atTime(NOON, async () => {
    for (let i = 1; i <= 70; i++) assert.equal((await a('GET', '/v1/admin/comments')).status, 200, `call ${i}`);
  });
});

test('twenty wrong tokens shut that caller out for the rest of the ten minutes, the right token too; a new window starts clean', async () => {
  const env = makeEnv(); const c = client(env, '198.51.100.8'); const a = admin(c);
  await atTime(NOON, async (forward) => {
    for (let i = 1; i <= 19; i++) assert.equal((await guess(c)).status, 401, `guess ${i}`);
    assert.equal((await a('GET', '/v1/admin/comments')).status, 200, 'nineteen wrong guesses do not stop the right token');
    assert.equal((await guess(c)).status, 401, 'guess 20');
    assert.equal((await guess(c)).status, 429, 'guess 21 is not looked at');
    assert.equal((await a('GET', '/v1/admin/comments')).status, 429, 'the right token, same caller, same window');
    assert.equal((await a('POST', '/v1/admin/reply', { parent: 1, body: 'Hello' })).status, 429, 'every admin route');
    assert.equal((await admin(client(env, '198.51.100.9'))('GET', '/v1/admin/comments')).status, 200, 'another caller is not affected');
    assert.equal(env.DB.raw.prepare("SELECT n FROM hits WHERE k LIKE 'admx:%'").get().n, 20, 'a refused call is not counted again');
    forward(600000);
    assert.equal((await a('GET', '/v1/admin/comments')).status, 200, 'the next window');
    assert.equal((await guess(c)).status, 401);
  });
});

test('the right admin token has a ceiling of 600 calls per ten minutes, and the next window resets it', async () => {
  const env = makeEnv(); const c = client(env, '198.51.100.10'); const a = admin(c);
  await atTime(NOON, async (forward) => {
    for (let i = 1; i <= 600; i++) assert.equal((await a('GET', '/v1/admin/comments')).status, 200, `call ${i}`);
    assert.equal((await a('GET', '/v1/admin/comments')).status, 429, 'call 601');
    assert.equal((await guess(c)).status, 401, 'calls with the right token are not counted as guesses');
    forward(600000);
    assert.equal((await a('GET', '/v1/admin/comments')).status, 200);
  });
});

test('with no admin token set, or one shorter than 16 characters, every admin route answers 401 and nothing is counted', async () => {
  for (const ADMIN_TOKEN of [undefined, '', 'short-token']) {
    const env = makeEnv({ ADMIN_TOKEN }); const c = client(env, '198.51.100.11');
    await atTime(NOON, async () => {
      for (let i = 1; i <= 25; i++) assert.equal((await c.call('GET', '/v1/admin/comments/feed', undefined, { origin: null, token: ADMIN_TOKEN || 'anything-anything-12345' })).status, 401, `call ${i}`);
      assert.equal((await c.call('POST', '/v1/admin/comments/1', { action: 'approve' }, { origin: null, token: ADMIN_TOKEN || 'anything-anything-12345' })).status, 401);
    });
    assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM hits').get().n, 0);
  }
});

/* ---------- the comment feed and inbox the admin app reads (src/comment-feed.js) ---------- */
// rows go straight into the database, each with a name, a network code and a visitor id that must never come back out
let rowSeq = 0;
function put(env, slug, body, { status = 'approved', team = 0, parent = null, flag = null } = {}) {
  rowSeq += 1;
  return Number(env.DB.raw.prepare('INSERT INTO comments(slug, parent_id, name, body, status, created, ip_hash, cid, flag, team) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(slug, parent, 'Asha Juma', body, status, 1_700_000_000_000 + rowSeq * 1000, 'iphash-secret', `cid-secret-${rowSeq}`, flag, team).lastInsertRowid);
}

test('feed and inbox need the admin token like every admin route', async () => {
  const env = makeEnv(); const c = client(env);
  for (const token of [undefined, 'wrong-token-wrong-token']) {
    for (const p of ['/v1/admin/comments/feed?since=0', '/v1/admin/comments/inbox']) {
      const r = await c.call('GET', p, undefined, { origin: null, token });
      assert.equal(r.status, 401, p); assert.deepEqual(r.json, { error: 'Unauthorized.' });
    }
  }
});

test('feed: no since is a baseline with no rows, the latest id and the counts', async () => {
  const env = makeEnv(); const a = admin(client(env));
  put(env, SLUG, 'Nice article.');
  const held = put(env, SLUG, 'Call me on 0712345678', { status: 'pending', flag: 'contact-details, shouting' });
  put(env, SLUG, 'How far do monarchs fly?');
  for (const q of ['', '?since=']) {
    const r = await a('GET', `/v1/admin/comments/feed${q}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { rows: [], latest: held + 1, more: false, counts: { pending: 1, needsReply: 1 } });
  }
});

test('feed: rows after since, oldest first, with the reasons of a held comment and nothing about the commenter', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const first = put(env, SLUG, 'Thanks, helpful.');
  const held = put(env, SLUG, 'Call me on 0712345678', { status: 'pending', flag: 'contact-details, shouting' });
  const q = put(env, OTHER, 'How long does a dragonfly live?\u0007');
  const r = await a('GET', `/v1/admin/comments/feed?since=${first}`);
  assert.deepEqual(r.json.rows.map((x) => x.id), [held, q]);
  const [h, question] = r.json.rows;
  assert.deepEqual(h, { id: held, slug: SLUG, status: 'pending', reasons: ['contact-details', 'shouting'], at: h.at, excerpt: 'Call me on 0712345678', isReply: false, isQuestion: false, needsReply: false });
  assert.ok(Number.isInteger(h.at) && h.at > 1_700_000_000_000);
  assert.equal(question.slug, OTHER); assert.equal(question.isQuestion, true); assert.equal(question.needsReply, true);
  assert.equal(question.excerpt, 'How long does a dragonfly live?', 'control characters are removed');
  assert.deepEqual(question.reasons, [], 'a published comment shows no reasons');
  for (const secret of ['Asha', 'iphash-secret', 'cid-secret']) assert.ok(!JSON.stringify(r.json).includes(secret), `${secret} must never appear`);
});

test('feed: the excerpt is the first 160 characters', async () => {
  const env = makeEnv(); const a = admin(client(env));
  put(env, SLUG, 'x'.repeat(400));
  assert.equal((await a('GET', '/v1/admin/comments/feed?since=0')).json.rows[0].excerpt.length, 160);
});

test('feed: paging by since, the limit is respected and `more` says another page exists', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const ids = [];
  for (let i = 0; i < 7; i++) ids.push(put(env, SLUG, `Comment number ${i}.`));
  const p1 = await a('GET', '/v1/admin/comments/feed?since=0&limit=3');
  assert.deepEqual(p1.json.rows.map((x) => x.id), ids.slice(0, 3)); assert.equal(p1.json.more, true); assert.equal(p1.json.latest, ids[6]);
  const p2 = await a('GET', `/v1/admin/comments/feed?since=${ids[2]}&limit=3`);
  assert.deepEqual(p2.json.rows.map((x) => x.id), ids.slice(3, 6));
  const p3 = await a('GET', `/v1/admin/comments/feed?since=${ids[5]}&limit=3`);
  assert.deepEqual(p3.json.rows.map((x) => x.id), ids.slice(6)); assert.equal(p3.json.more, false);
  assert.equal((await a('GET', '/v1/admin/comments/feed?since=0&limit=9999')).json.rows.length, 7, 'the limit is capped at 50, not refused');
  assert.equal((await a('GET', '/v1/admin/comments/feed?since=abc')).json.rows.length, 7, 'a bad since is read as 0');
  for (let i = 0; i < 60; i++) put(env, SLUG, `More talk ${i}.`);
  const full = await a('GET', '/v1/admin/comments/feed?since=0');
  assert.equal(full.json.rows.length, 50); assert.equal(full.json.more, true);
});

test('feed: every status, but not the team\'s own replies or deleted tombstones', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const ok = put(env, SLUG, 'Approved one.');
  const held = put(env, SLUG, 'Held one.', { status: 'pending', flag: 'shouting' });
  const spam = put(env, SLUG, 'Spam one.', { status: 'spam', flag: 'scam-line' });
  put(env, SLUG, 'Team answer.', { team: 1, parent: ok });
  env.DB.raw.prepare("INSERT INTO comments(slug, parent_id, name, body, status, created, team) VALUES(?, NULL, '', '', 'deleted', 5, 0)").run(SLUG);
  const r = await a('GET', '/v1/admin/comments/feed?since=0');
  assert.deepEqual(r.json.rows.map((x) => x.id), [ok, held, spam]);
  assert.deepEqual(r.json.rows.map((x) => x.status), ['approved', 'pending', 'spam']);
  assert.deepEqual(r.json.rows[2].reasons, ['scam-line'], 'a hidden comment keeps its reasons');
});

test('feed: needsReply is a published top-level question with no published Team reply', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const q1 = put(env, SLUG, 'How do monarchs find their way?');
  const q2 = put(env, SLUG, 'What do the caterpillars eat?');
  const q3 = put(env, SLUG, 'Je, vipepeo hawa wanapatikana Tanzania');
  put(env, SLUG, 'Thanks!');
  put(env, SLUG, 'Milkweed, and nothing else.', { team: 1, parent: q2 });
  put(env, SLUG, 'A draft answer that was hidden.', { team: 1, parent: q3, status: 'spam' });
  const held = put(env, SLUG, 'Why is this page slow?', { status: 'pending', flag: 'shouting' });
  const reply = put(env, SLUG, 'Is that so?', { parent: q1 }); // a reader's reply is not a question to answer
  const r = await a('GET', '/v1/admin/comments/feed?since=0');
  const by = Object.fromEntries(r.json.rows.map((x) => [x.id, x]));
  assert.equal(by[q1].needsReply, true);
  assert.equal(by[q2].needsReply, false, 'answered'); assert.equal(by[q2].isQuestion, true);
  assert.equal(by[q3].needsReply, true, 'a Swahili question whose only Team reply is not published');
  assert.equal(by[held].isQuestion, true); assert.equal(by[held].needsReply, false, 'not published yet');
  assert.equal(by[reply].isReply, true); assert.equal(by[reply].isQuestion, false); assert.equal(by[reply].needsReply, false);
  assert.deepEqual(r.json.counts, { pending: 1, needsReply: 2 });
});

test('inbox: pending, needs_reply and all, newest first, paged by before', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const ok = put(env, SLUG, 'Fine article.');
  const q = put(env, SLUG, 'How do monarchs find their way?');
  const p1 = put(env, SLUG, 'Held A', { status: 'pending', flag: 'shouting' });
  const p2 = put(env, OTHER, 'Held B', { status: 'pending', flag: 'contact-details' });
  const sp = put(env, SLUG, 'Spam', { status: 'spam' });
  put(env, SLUG, 'Team answer', { team: 1, parent: ok });
  env.DB.raw.prepare("INSERT INTO comments(slug, parent_id, name, body, status, created, team) VALUES(?, NULL, '', '', 'deleted', 5, 0)").run(SLUG);
  const inbox = async (qs) => (await a('GET', `/v1/admin/comments/inbox${qs}`)).json;
  const first = await inbox('');
  assert.equal(first.view, 'pending'); assert.deepEqual(first.rows.map((x) => x.id), [p2, p1], 'pending is the default view'); assert.equal(first.next, null);
  assert.deepEqual(first.counts, { pending: 2, needsReply: 1 });
  assert.deepEqual(Object.keys(first.rows[0]).sort(), ['at', 'excerpt', 'id', 'isQuestion', 'isReply', 'needsReply', 'reasons', 'slug', 'status']);
  assert.deepEqual((await inbox('?view=needs_reply')).rows.map((x) => x.id), [q]);
  assert.deepEqual((await inbox('?view=all')).rows.map((x) => x.id), [sp, p2, p1, q, ok], 'no team rows, no tombstones');
  const page1 = await inbox('?view=all&limit=2');
  assert.deepEqual(page1.rows.map((x) => x.id), [sp, p2]); assert.equal(page1.next, p2);
  const page2 = await inbox(`?view=all&limit=2&before=${page1.next}`);
  assert.deepEqual(page2.rows.map((x) => x.id), [p1, q]);
  const last = await inbox(`?view=all&limit=2&before=${q}`);
  assert.deepEqual(last.rows.map((x) => x.id), [ok]); assert.equal(last.next, null);
  const bogus = await inbox('?view=bogus');
  assert.equal(bogus.view, 'pending'); assert.deepEqual(bogus.rows.map((x) => x.id), [p2, p1], 'an unknown view is pending');
  for (const secret of ['Asha', 'iphash-secret', 'cid-secret']) assert.ok(!JSON.stringify(await inbox('?view=all')).includes(secret), `${secret} must never appear`);
});

test('inbox: needs_reply pages through many comments that are not questions', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const qs = [];
  for (let i = 0; i < 3; i++) { qs.push(put(env, SLUG, `Why does it happen ${i}?`)); for (let j = 0; j < 90; j++) put(env, SLUG, `Thanks ${j}.`); }
  const p1 = (await a('GET', '/v1/admin/comments/inbox?view=needs_reply&limit=2')).json;
  assert.deepEqual(p1.rows.map((x) => x.id), [qs[2], qs[1]]); assert.ok(p1.next);
  const p2 = (await a('GET', `/v1/admin/comments/inbox?view=needs_reply&limit=2&before=${p1.next}`)).json;
  assert.deepEqual(p2.rows.map((x) => x.id), [qs[0]]); assert.equal(p2.next, null);
});

/* ---------- what the admin app relies on in the older admin routes ---------- */
test('admin actions: approve, spam and delete answer 200 { ok: true }, 404 for an unknown id, 409 for a comment its author deleted', async () => {
  const env = makeEnv(); const c = client(env); const a = admin(c);
  const held = put(env, SLUG, 'Held for a look.', { status: 'pending', flag: 'shouting' });
  await c.call('GET', `/v1/posts/${SLUG}`); // registers the article, so its count exists
  for (const action of ['approve', 'spam', 'delete']) {
    const r = await a('POST', `/v1/admin/comments/${held}`, { action });
    assert.equal(r.status, 200, action); assert.equal(r.json.ok, true); assert.equal(typeof r.json.stats.c, 'number');
  }
  for (const action of ['approve', 'spam', 'delete']) assert.equal((await a('POST', `/v1/admin/comments/${held}`, { action })).status, 404, `${action} after it is gone`);
  assert.equal((await a('POST', '/v1/admin/comments/987654', { action: 'approve' })).status, 404);
  // the author deletes a comment that has a reply: it stays as a blank tombstone, which cannot be approved
  const top = await say(client(env), SLUG, 'A comment its author will delete.');
  await say(client(env), SLUG, 'A reply that keeps it in place.', { parent: top.json.id });
  assert.equal((await c.call('POST', `/v1/comments/${top.json.id}/delete`, { token: top.json.token })).json.removed, 'tombstone');
  const no = await a('POST', `/v1/admin/comments/${top.json.id}`, { action: 'approve' });
  assert.equal(no.status, 409); assert.ok(no.json.error);
  assert.equal((await a('POST', `/v1/admin/comments/${top.json.id}`, { action: 'dance' })).status, 400);
  assert.equal((await a('GET', '/v1/admin/comments?status=approved')).json.comments.length, 1, 'the older list still answers');
});

test('admin reply: 201 with the new comment id; 400 unless the parent is a published top-level comment', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const top = await say(client(env), SLUG, 'Where do monarchs spend the winter?');
  const rep = await say(client(env), SLUG, 'I would like to know too.', { parent: top.json.id });
  const held = put(env, SLUG, 'Held for a look.', { status: 'pending', flag: 'shouting' });
  const r = await a('POST', '/v1/admin/reply', { parent: top.json.id, body: 'In the fir forests of central Mexico.' });
  assert.equal(r.status, 201); assert.equal(r.json.ok, true);
  assert.ok(Number.isInteger(r.json.comment.id) && r.json.comment.id > 0); assert.equal(r.json.comment.parent, top.json.id); assert.equal(r.json.comment.team, true);
  for (const parent of [rep.json.id, held, r.json.comment.id, 987654, undefined, 'x']) assert.equal((await a('POST', '/v1/admin/reply', { parent, body: 'A reply that has no place.' })).status, 400, `parent ${parent}`);
  assert.equal((await a('POST', '/v1/admin/reply', { parent: top.json.id, body: 'x' })).status, 400, 'too short');
  const feed = await a('GET', '/v1/admin/comments/feed?since=0');
  assert.equal(feed.json.rows.find((x) => x.id === top.json.id).needsReply, false, 'the question is answered now');
  assert.equal(feed.json.rows.some((x) => x.id === r.json.comment.id), false, 'the team\'s reply is not in the feed');
});

test('the held-comment e-mail starts by pointing the owner to the admin app', async () => {
  const env = makeEnv({ RESEND_API_KEY: 're_x', OWNER_EMAIL: 'owner@example.com', MAIL_FROM: 'Wildlife Universe <news@example.com>' });
  sent = [];
  const r = await say(client(env), SLUG, 'You are a stupid idiot and this article is crap');
  assert.equal(r.json.status, 'pending'); assert.equal(sent.length, 1);
  const lines = sent[0].text.split('\n');
  assert.equal(lines[0], 'Open the admin app and choose Comments to approve, hide or delete it.');
  assert.equal(lines[1], 'A comment is waiting for your review.');
  assert.match(sent[0].text, new RegExp(`Approve it: {2}node tools/comments\\.mjs approve ${r.json.id}\\n`), 'the rest is kept');
  assert.equal(sent[0].subject, `Comment held for review (#${r.json.id})`);
});

/* ---------- the reactions and comments figures the admin app reads: GET /v1/admin/post-stats ---------- */
// counters go straight into post_stats, as [comments, like, amazed, sad, angry]
const stat = (env, slug, n) => env.DB.raw.prepare('INSERT INTO post_stats(slug, comments, r_like, r_amazed, r_sad, r_angry) VALUES(?, ?, ?, ?, ?, ?)').run(slug, ...n);
const ZERO = { comments: 0, like: 0, amazed: 0, sad: 0, angry: 0 };

test('post-stats needs the admin token like every admin route', async () => {
  const env = makeEnv(); const c = client(env);
  for (const token of [undefined, 'wrong-token-wrong-token']) {
    const r = await c.call('GET', '/v1/admin/post-stats', undefined, { origin: null, token });
    assert.equal(r.status, 401); assert.deepEqual(r.json, { error: 'Unauthorized.' });
  }
  const noToken = makeEnv({ ADMIN_TOKEN: '' });
  assert.equal((await client(noToken).call('GET', '/v1/admin/post-stats', undefined, { origin: null, token: 'anything-anything-12345' })).status, 401, 'no admin token set = no admin');
  const ok = await c.call('GET', '/v1/admin/post-stats', undefined, { origin: ORIGIN, token: ADMIN });
  assert.equal(ok.status, 200); assert.equal(ok.headers.get('Cache-Control'), 'no-store');
});

test('post-stats: an empty table gives zeros and an empty list', async () => {
  const env = makeEnv(); const a = admin(client(env));
  const r = await a('GET', '/v1/admin/post-stats');
  assert.equal(r.status, 200); assert.deepEqual(r.json, { totals: ZERO, posts: [] });
});

test('post-stats: totals and rows follow what readers do through the public routes, and say nothing about the readers', async () => {
  const env = makeEnv(); const c = client(env); const a = admin(c);
  const react = (slug, type, cid = cidOf()) => c.call('POST', `/v1/posts/${slug}/react`, { cid, type });
  const changer = cidOf();
  await react(SLUG, 'like'); await react(SLUG, 'amazed'); await react(SLUG, 'angry', changer); await react(SLUG, 'sad', changer); // one reader changed their mind
  await react(OTHER, 'like'); await react(OTHER, 'like'); await react(OTHER, 'like');
  const gone = cidOf(); await react(OTHER, 'angry', gone); await react(OTHER, null, gone); // and one took theirs back
  assert.equal((await say(c, OTHER, 'Dragonflies hunt on the wing over our pond.')).status, 201);
  assert.equal((await say(c, OTHER, 'Their eyes cover most of the head.')).status, 201);
  assert.equal((await say(c, SLUG, 'You are a stupid idiot and this article is crap')).json.status, 'pending', 'a held comment is not counted');
  const r = await a('GET', '/v1/admin/post-stats');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, {
    totals: { comments: 2, like: 4, amazed: 1, sad: 1, angry: 0 },
    posts: [
      { slug: OTHER, comments: 2, like: 3, amazed: 0, sad: 0, angry: 0 },
      { slug: SLUG, comments: 0, like: 1, amazed: 1, sad: 1, angry: 0 },
    ],
  }, 'three reactions each: the one with more comments comes first');
  assert.doesNotMatch(JSON.stringify(r.json), /cid-|Amina|hash|ip/i, 'no visitor id, name or network code');
});

test('post-stats: most reactions first, then most comments, then the slug; rows with nothing are left out but still none are lost from the totals', async () => {
  const env = makeEnv(); const a = admin(client(env));
  stat(env, 'quiet-heron', [0, 0, 0, 0, 0]);
  stat(env, 'b-tied', [2, 1, 1, 0, 0]);
  stat(env, 'a-tied', [2, 0, 0, 1, 1]);
  stat(env, 'talked-about', [9, 0, 0, 0, 0]);
  stat(env, 'more-comments', [5, 2, 0, 0, 0]);
  stat(env, 'loved', [0, 4, 3, 2, 1]);
  const r = await a('GET', '/v1/admin/post-stats');
  assert.deepEqual(r.json.posts.map((p) => p.slug), ['loved', 'more-comments', 'a-tied', 'b-tied', 'talked-about']);
  assert.deepEqual(r.json.posts[0], { slug: 'loved', comments: 0, like: 4, amazed: 3, sad: 2, angry: 1 });
  assert.deepEqual(r.json.totals, { comments: 18, like: 7, amazed: 4, sad: 3, angry: 2 });
  for (const p of r.json.posts) assert.deepEqual(Object.keys(p), ['slug', 'comments', 'like', 'amazed', 'sad', 'angry']);
  for (const n of [...Object.values(r.json.totals), ...r.json.posts.flatMap((p) => [p.comments, p.like, p.amazed, p.sad, p.angry])]) assert.ok(Number.isInteger(n) && n >= 0, `${n}`);
});

test('post-stats: the limit cuts the list (1 to 200, 100 when not given), never the totals; a bad limit is refused', async () => {
  const env = makeEnv(); const a = admin(client(env));
  for (let i = 1; i <= 205; i++) stat(env, `post-${String(i).padStart(3, '0')}`, [0, i, 0, 0, 0]);
  const whole = { comments: 0, like: (205 * 206) / 2, amazed: 0, sad: 0, angry: 0 };
  const all = await a('GET', '/v1/admin/post-stats');
  assert.equal(all.json.posts.length, 100); assert.equal(all.json.posts[0].slug, 'post-205'); assert.deepEqual(all.json.totals, whole);
  const two = await a('GET', '/v1/admin/post-stats?limit=2');
  assert.deepEqual(two.json.posts.map((p) => p.slug), ['post-205', 'post-204']); assert.deepEqual(two.json.totals, whole);
  assert.equal((await a('GET', '/v1/admin/post-stats?limit=1')).json.posts.length, 1);
  assert.equal((await a('GET', '/v1/admin/post-stats?limit=200')).json.posts.length, 200);
  for (const bad of ['0', '201', '-1', '1.5', 'abc', '', '1e2', ' 5', '0x10', '9999999999999999999']) {
    const r = await a('GET', `/v1/admin/post-stats?limit=${encodeURIComponent(bad)}`);
    assert.equal(r.status, 400, `limit "${bad}"`); assert.deepEqual(r.json, { error: 'The limit must be a whole number from 1 to 200.' });
  }
  assert.equal((await a('POST', '/v1/admin/post-stats', {})).status, 404, 'it only reads');
});
