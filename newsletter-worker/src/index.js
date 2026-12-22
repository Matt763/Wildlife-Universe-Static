// Wildlife Universe newsletter: sign-up with email confirmation, unsubscribe, and one "new articles" email a day.
// Cloudflare Worker (free plan) + D1. Emails go through Resend. No other backend; the site itself stays static.
import { now, dayKey, makeToken, readToken, visitor, EMAIL_RE, corsHeaders, json } from './util.js';
import { humanOk } from './turnstile.js';
import { send, sendBatch, confirmMail, welcomeMail, digestMail } from './mail.js';

const SIGNUPS_PER_HOUR = 6;      // per visitor network
const CONFIRM_EVERY = 86400;     // at most one confirmation email a day to one address
const SHOWN = 6;                 // articles shown in one email; the rest are counted
const CONFIRM_TTL = 7 * 86400;

const unsubLink = async (env, id) => `${env.SITE_ORIGIN}/newsletter/#u=${await makeToken(env, 'u', id)}`;

async function sentToday(env) {
  const r = await env.DB.prepare('SELECT sent FROM daily WHERE day = ?').bind(dayKey()).first();
  return r ? r.sent : 0;
}
const countSent = (env, n) => env.DB.prepare('INSERT INTO daily (day, sent) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET sent = sent + ?').bind(dayKey(), n, n).run();
const dailyLimit = (env) => +env.DAILY_EMAIL_LIMIT || 90;

async function body(request) {
  const type = request.headers.get('Content-Type') || '';
  const text = await request.text();
  if (text.length > 4096) return null;
  try {
    if (type.includes('application/json')) return JSON.parse(text);
    return Object.fromEntries(new URLSearchParams(text));
  } catch { return null; }
}

async function subscribe(env, request) {
  const b = await body(request);
  if (!b || typeof b.email !== 'string') return [400, { error: 'email' }];
  if (b.website) return [200, { ok: true }];                       // honeypot: a person never fills this field
  const email = b.email.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return [400, { error: 'email' }];
  if (!env.RESEND_API_KEY || !env.TOKEN_SECRET) return [503, { error: 'off' }];
  if (!(await humanOk(env, b.tt))) return [400, { error: 'check' }];

  const who = await visitor(env, request);
  const t = now();
  const tries = await env.DB.prepare('SELECT COUNT(*) AS n FROM limits WHERE k = ? AND ts > ?').bind(`s:${who}`, t - 3600).first();
  if (tries.n >= SIGNUPS_PER_HOUR) return [429, { error: 'rate' }];
  await env.DB.prepare('INSERT INTO limits (k, ts) VALUES (?, ?)').bind(`s:${who}`, t).run();

  let row = await env.DB.prepare('SELECT id, status, last_mail_at FROM subscribers WHERE email = ?').bind(email).first();
  if (row && row.status === 'confirmed') return [200, { ok: true }];   // same answer as for a new address: nobody can probe the list
  if (row && row.last_mail_at && t - row.last_mail_at < CONFIRM_EVERY) return [200, { ok: true }];
  if (await sentToday(env) >= dailyLimit(env)) return [503, { error: 'busy' }];

  if (!row) {
    await env.DB.prepare('INSERT INTO subscribers (email, status, created_at, last_digest) VALUES (?, \'pending\', ?, 0)').bind(email, t).run();
    row = await env.DB.prepare('SELECT id FROM subscribers WHERE email = ?').bind(email).first();
  } else if (row.status === 'unsubscribed') {
    await env.DB.prepare('UPDATE subscribers SET status = \'pending\' WHERE id = ?').bind(row.id).run();
  }
  const link = `${env.SITE_ORIGIN}/newsletter/#c=${await makeToken(env, 'c', row.id, CONFIRM_TTL)}`;
  const ok = await send(env, confirmMail(env, email, link), `nl-confirm-${row.id}-${t}`);
  if (!ok) return [502, { error: 'send' }];
  await env.DB.prepare('UPDATE subscribers SET last_mail_at = ? WHERE id = ?').bind(t, row.id).run();
  await countSent(env, 1);
  return [200, { ok: true }];
}

async function confirm(env, request, ctx) {
  const b = await body(request);
  const id = b && await readToken(env, 'c', b.token);
  if (!id) return [400, { error: 'link' }];
  const row = await env.DB.prepare('SELECT id, email, status FROM subscribers WHERE id = ?').bind(id).first();
  if (!row) return [400, { error: 'link' }];
  if (row.status === 'confirmed') return [200, { ok: true, state: 'confirmed' }];
  if (row.status === 'unsubscribed') return [200, { ok: false, state: 'gone' }];
  const latest = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM digests').first();
  await env.DB.prepare('UPDATE subscribers SET status = \'confirmed\', confirmed_at = ?, last_digest = ? WHERE id = ?').bind(now(), latest.id, id).run();
  ctx.waitUntil(send(env, welcomeMail(env, row.email, await unsubLink(env, id)), `nl-welcome-${id}`).then((ok) => ok && countSent(env, 1)));
  return [200, { ok: true, state: 'confirmed' }];
}

async function unsubscribe(env, request) {
  const url = new URL(request.url);
  const b = await body(request);
  const id = await readToken(env, 'u', (b && b.token) || url.searchParams.get('t'));
  if (!id) return [400, { error: 'link' }];
  await env.DB.prepare('UPDATE subscribers SET status = \'unsubscribed\' WHERE id = ?').bind(id).run();
  return [200, { ok: true, state: 'unsubscribed' }];
}

// ---------- the daily "new articles" email ----------
const unxml = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&');
const tag = (x, name) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(x); return m ? unxml(m[1].trim()) : ''; };

export function parseFeed(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const x = m[1];
    const enc = /<enclosure[^>]*url="([^"]+)"/.exec(x);
    return { guid: tag(x, 'guid') || tag(x, 'link'), title: tag(x, 'title'), link: tag(x, 'link'), description: tag(x, 'description'), category: [...x.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/g)].map((c) => unxml(c[1].trim())).join(' \u00b7 '), image: enc ? unxml(enc[1]) : '', date: Date.parse(tag(x, 'pubDate')) || 0 };
  }).filter((i) => i.guid && i.title && i.link);
}

export async function runDigest(env) {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM limits WHERE ts < ?').bind(t - 86400),
    env.DB.prepare('DELETE FROM daily WHERE day < ?').bind(dayKey(t - 14 * 86400)),
    env.DB.prepare('DELETE FROM subscribers WHERE status = \'pending\' AND created_at < ?').bind(t - CONFIRM_TTL),
  ]);
  const r = await fetch(`${env.SITE_ORIGIN}/rss.xml`, { headers: { Accept: 'application/rss+xml' } });
  if (!r.ok) return { skipped: 'feed' };
  const items = parseFeed(await r.text());
  if (!items.length) return { skipped: 'empty feed' };

  const seen = new Set((await env.DB.prepare('SELECT guid FROM seen_posts').all()).results.map((x) => x.guid));
  const mark = (list) => env.DB.batch(list.map((i) => env.DB.prepare('INSERT OR IGNORE INTO seen_posts (guid, seen_at) VALUES (?, ?)').bind(i.guid, t)));

  if (!seen.size) { await mark(items); return { seeded: items.length }; }   // first run: everything online now counts as already announced

  let digest = await env.DB.prepare('SELECT * FROM digests WHERE done = 0 ORDER BY id LIMIT 1').first();
  if (!digest) {
    const fresh = items.filter((i) => !seen.has(i.guid)).sort((a, b) => b.date - a.date);
    if (!fresh.length) return { fresh: 0 };
    await mark(fresh);
    const shown = fresh.slice(0, SHOWN).map(({ title, link, description, category, image }) => ({ title, link, description, category, image }));
    await env.DB.prepare('INSERT INTO digests (created_at, items, extra) VALUES (?, ?, ?)').bind(t, JSON.stringify(shown), fresh.length - shown.length).run();
    digest = await env.DB.prepare('SELECT * FROM digests WHERE done = 0 ORDER BY id LIMIT 1').first();
  }
  if (env.NEWSLETTER_SEND !== 'true') return { held: true };       // the safety switch: nothing is mailed until this is "true"

  const room = dailyLimit(env) - await sentToday(env);
  if (room <= 0) return { limit: true };
  const rows = (await env.DB.prepare('SELECT id, email FROM subscribers WHERE status = \'confirmed\' AND last_digest < ? ORDER BY id LIMIT ?').bind(digest.id, Math.min(room, 90)).all()).results;
  if (rows.length) {
    const shown = JSON.parse(digest.items);
    const mails = await Promise.all(rows.map(async (s) => digestMail(env, s.email, await unsubLink(env, s.id), shown, digest.extra)));
    const ok = await sendBatch(env, mails, `nl-digest-${digest.id}-${rows[0].id}-${rows.length}`);
    if (!ok) return { failed: true };                              // try again at the next run
    await env.DB.prepare(`UPDATE subscribers SET last_digest = ? WHERE id IN (${rows.map(() => '?').join(',')})`).bind(digest.id, ...rows.map((s) => s.id)).run();
    await countSent(env, rows.length);
  }
  const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM subscribers WHERE status = \'confirmed\' AND last_digest < ?').bind(digest.id).first();
  if (!left.n) await env.DB.prepare('UPDATE digests SET done = 1 WHERE id = ?').bind(digest.id).run();
  return { sent: rows.length, left: left.n };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsHeaders(env, request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method === 'GET' && url.pathname === '/v1/unsubscribe') return Response.redirect(`${env.SITE_ORIGIN}/newsletter/#u=${encodeURIComponent(url.searchParams.get('t') || '')}`, 302);
    if (request.method !== 'POST') return json({ error: 'not found' }, 404, cors);
    // a browser form must come from our own pages; the one-click unsubscribe from a mail app carries no Origin
    const origin = request.headers.get('Origin');
    if (origin && !cors['Access-Control-Allow-Origin']) return json({ error: 'origin' }, 403);
    const routes = { '/v1/subscribe': subscribe, '/v1/confirm': confirm, '/v1/unsubscribe': unsubscribe };
    const fn = routes[url.pathname];
    if (!fn) return json({ error: 'not found' }, 404, cors);
    try {
      const [status, data] = await fn(env, request, ctx);
      return json(data, status, cors);
    } catch (e) {
      console.error('newsletter error', e && e.message);
      return json({ error: 'server' }, 500, cors);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runDigest(env).then((r) => console.log('digest', JSON.stringify(r)), (e) => console.error('digest error', e && e.message)));
  },
};
