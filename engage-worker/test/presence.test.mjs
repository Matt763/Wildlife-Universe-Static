// "On the site now": who is reading, and the real readers of each day. Runs the real Worker against a SQLite copy of D1.
//   node --test engage-worker/test/presence.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { makeDb } from '../dev/d1.mjs';

const ORIGIN = 'https://site.test';
const ADMIN = 'admin-token-admin-token-1234';
const PHONE = 'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const LAPTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const PAGE = '/animals/mammals/lion/';

const makeEnv = () => ({ DB: makeDb(), ALLOWED_ORIGINS: ORIGIN, SITE_ORIGIN: ORIGIN, HASH_SALT: 'salt', ADMIN_TOKEN: ADMIN });
const ctx = { waitUntil: () => {} };

async function here(env, { ip = '41.59.1.2', ua = PHONE, p = PAGE, origin = ORIGIN, cf, body } = {}) {
  const headers = { 'CF-Connecting-IP': ip, 'User-Agent': ua, 'Content-Type': 'text/plain;charset=UTF-8' };
  if (origin) headers.Origin = origin;
  const request = new Request('https://api.test/v1/here', { method: 'POST', headers, body: body ?? JSON.stringify({ p }) });
  if (cf) Object.defineProperty(request, 'cf', { value: cf });
  return (await worker.fetch(request, env, ctx)).status;
}
async function view(env, { ip = '41.59.1.2', ua = PHONE, p = PAGE, origin = ORIGIN, cf } = {}) {
  const headers = { 'CF-Connecting-IP': ip, 'User-Agent': ua, 'Content-Type': 'text/plain;charset=UTF-8' };
  if (origin) headers.Origin = origin;
  const request = new Request('https://api.test/v1/view', { method: 'POST', headers, body: JSON.stringify({ p }) });
  if (cf) Object.defineProperty(request, 'cf', { value: cf });
  return (await worker.fetch(request, env, ctx)).status;
}
async function live(env, token = ADMIN) {
  const res = await worker.fetch(new Request('https://api.test/v1/admin/live', { headers: { 'CF-Connecting-IP': '10.9.9.9', Authorization: `Bearer ${token}` } }), env, ctx);
  return { status: res.status, json: await res.json() };
}
const rows = async (env, table = 'presence') => (await env.DB.prepare(`SELECT * FROM ${table}`).all()).results;
const age = (env, ms) => env.DB.prepare('UPDATE presence SET seen = seen - ?').bind(ms).run();
const yesterday = () => new Date(Date.now() + 3 * 3600000 - 86400000).toISOString().slice(0, 10);

test('a reader is counted once, and the page they are on follows them', async () => {
  const env = makeEnv();
  assert.equal(await here(env), 204);
  assert.equal(await here(env, { p: '/birds/ostrich/' }), 204);
  const { status, json } = await live(env);
  assert.equal(status, 200);
  assert.deepEqual(json, { now: 1, last30: 1, today: 1, pages: [{ path: '/birds/ostrich/', readers: 1 }], days: [], views: { today: 0, pages: [], days: [] } });
});

test('another network or another browser is another reader, and the pages are ranked', async () => {
  const env = makeEnv();
  await here(env);
  await here(env, { ua: LAPTOP });
  await here(env, { ip: '197.250.9.9', p: '/' });
  const { json } = await live(env);
  assert.equal(json.now, 3);
  assert.deepEqual(json.pages, [{ path: PAGE, readers: 2 }, { path: '/', readers: 1 }]);
});

test('programs are not readers: a crawler name, a verified bot, a server-rental network', async () => {
  const env = makeEnv();
  assert.equal(await here(env, { ua: 'Mozilla/5.0 (compatible; ExaSearchBot/1.0; +https://crawler.exa.ai/)' }), 204);
  assert.equal(await here(env, { ua: 'ShapBot/0.1.0' }), 204);
  assert.equal(await here(env, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }), 204);
  assert.equal(await here(env, { ua: 'curl/8.5.0' }), 204);
  assert.equal(await here(env, { ua: '' }), 204);
  assert.equal(await here(env, { cf: { verifiedBotCategory: 'AI Search' } }), 204);
  assert.equal(await here(env, { cf: { asn: 132203 } }), 204);
  assert.deepEqual(await rows(env), []);
  // a CUBOT telephone is a telephone, not a bot
  await here(env, { ua: 'Mozilla/5.0 (Linux; Android 13; CUBOT KINGKONG) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36' });
  assert.equal((await rows(env)).length, 1);
});

test('only this website can report a reader', async () => {
  const env = makeEnv();
  assert.equal(await here(env, { origin: 'https://elsewhere.test' }), 403);
  assert.equal(await here(env, { origin: null }), 403);
  assert.deepEqual(await rows(env), []);
});

test('only a plain path of the site is kept', async () => {
  const env = makeEnv();
  for (const p of ['https://evil.test/x', '//evil.test/', '/a b/', '/<script>/', '/' + 'a'.repeat(300), 42, null, '/a?q=1', '/a#b']) assert.equal(await here(env, { p }), 204, String(p));
  assert.deepEqual(await rows(env), []);
  assert.equal(await here(env, { body: 'x'.repeat(2000) }), 413);
  assert.equal(await here(env, { body: 'not json' }), 400);
  for (const p of ['/', '/animals/', '/404.html', '/stories/a-long-one-2/']) assert.equal(await here(env, { p }), 204);
  assert.equal((await rows(env))[0].path, '/stories/a-long-one-2/');
});

test('the address is never stored', async () => {
  const env = makeEnv();
  await here(env, { ip: '41.59.77.88' });
  const stored = JSON.stringify(await rows(env));
  assert.ok(!stored.includes('41.59.77.88') && !stored.includes('Android'), stored);
});

test('a reader leaves "now" after 5 minutes and the half hour after 30', async () => {
  const env = makeEnv();
  await here(env);
  await age(env, 6 * 60000);
  let { json } = await live(env);
  assert.deepEqual([json.now, json.last30, json.pages], [0, 1, []]);
  await age(env, 30 * 60000);
  ({ json } = await live(env));
  assert.deepEqual([json.now, json.last30], [0, 0]);
});

test('each finished day keeps its number of readers, and the rows themselves go', async () => {
  const env = makeEnv();
  await here(env);
  await here(env, { ip: '197.250.9.9' });
  await env.DB.prepare('UPDATE presence SET day = ?, seen = seen - ?').bind(yesterday(), 26 * 3600000).run();
  // before the nightly job the day already shows, counted from the rows
  assert.deepEqual((await live(env)).json.days, [{ day: yesterday(), readers: 2 }]);
  const waits = [];
  await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.deepEqual(await rows(env), []);
  assert.deepEqual((await live(env)).json.days, [{ day: yesterday(), readers: 2 }]);
  assert.equal((await live(env)).json.today, 0);
});

test('one network cannot fill the figures', async () => {
  const env = makeEnv();
  for (let i = 0; i < 45; i++) await here(env, { ua: `${PHONE} v${i}` });
  assert.equal((await rows(env)).length, 40);
  await here(env, { ua: `${PHONE} v1`, p: '/birds/' }); // one already counted still moves
  assert.equal((await live(env)).json.pages.find((x) => x.path === '/birds/').readers, 1);
});

test('page views: every page a browser shows is one view, and only numbers are kept', async () => {
  const env = makeEnv();
  assert.equal(await view(env), 204);
  assert.equal(await view(env), 204); // the same person again is a second view
  assert.equal(await view(env, { ip: '197.250.9.9', p: '/' }), 204);
  const { json } = await live(env);
  assert.deepEqual(json.views, { today: 3, pages: [{ path: PAGE, views: 2 }, { path: '/', views: 1 }], days: [] });
  assert.equal(json.today, 0, 'a view alone is not a reader');
  assert.deepEqual(Object.keys((await rows(env, 'views'))[0]).sort(), ['day', 'n', 'path'], 'nothing about the visitor is stored');
});

test('page views: programs, other websites and odd paths are not counted', async () => {
  const env = makeEnv();
  await view(env, { ua: 'ShapBot/0.1.0' });
  await view(env, { cf: { asn: 132203 } });
  await view(env, { cf: { verifiedBotCategory: 'AI Search' } });
  await view(env, { p: '//evil.test/' });
  await view(env, { p: 42 });
  assert.equal(await view(env, { origin: 'https://elsewhere.test' }), 403);
  assert.equal((await live(env)).json.views.today, 0);
});

test('page views: one network cannot fill the figures', async () => {
  const env = makeEnv();
  for (let i = 0; i < 75; i++) assert.equal(await view(env, { ip: '102.1.2.3' }), 204);
  await view(env, { ip: '102.9.9.9' });
  assert.equal((await live(env)).json.views.today, 61);
});

test('page views: a finished day keeps its number, its pages go, and the unfinished first day is not listed', async () => {
  const env = { ...makeEnv(), VIEWS_FROM: '2020-01-01' };
  await view(env, { ip: '102.4.4.4' });
  await view(env, { ip: '102.5.5.5', p: '/' });
  await env.DB.prepare('UPDATE views SET day = ?').bind(yesterday()).run();
  await env.DB.prepare('UPDATE view_days SET day = ?').bind(yesterday()).run();
  const waits = [];
  await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.deepEqual(await rows(env, 'views'), []);
  assert.deepEqual((await live(env)).json.views, { today: 0, pages: [], days: [{ day: yesterday(), views: 2 }] });
  assert.deepEqual((await live({ ...env, VIEWS_FROM: '2999-01-01' })).json.views.days, []);
});

test('the figures are for the admin token only', async () => {
  const env = makeEnv();
  assert.equal((await live(env, 'wrong-token-wrong-token-000000')).status, 401);
});
