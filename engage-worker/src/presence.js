// Real readers: who is on the site now, and how many people read it each day (tables presence, presence_days);
// and how many pages were viewed (tables views, view_days: numbers only).
//   POST /v1/here        { p: "/animals/mammals/lion/" }  -> 204. A page sends it only after a person has touched, clicked,
//                        typed or scrolled on it (src/js/site.js), and again about every 4 minutes while they stay.
//   POST /v1/view        { p }  -> 204. A page sends it once, when a browser really shows it (not while it is only prepared).
//   GET  /v1/admin/live  -> { now, last30, today, pages: [{ path, readers }], days: [{ day, readers }],
//                             views: { today, pages: [{ path, views }], days: [{ day, views }] } }
//                        now = the last 5 minutes; pages = where those people are; days = finished days, East Africa time.
// Programs are answered the same 204 and counted nowhere, so an answer never says what was recognised.
import { sha, visitorNet, now, readJson } from './util.js';

const PATH_RE = /^\/(?:[a-z0-9._-]+\/){0,8}[a-z0-9._-]*$/i;
const PATH_MAX = 200;
const NET_MAX = 40; // different browsers counted from one network in one day
const DAYS_SHOWN = 30;
const DAYS_KEPT = 400;
const VIEWS_FROM = '2026-12-25'; // the first whole day of page views: the evening they began would look like a bad day
const VIEWS_MAX = 60; // views from one network in a minute, in one copy of this Worker

// A program that says so, or one that says nothing a browser would say. CUBOT is a telephone maker.
const BOT_RE = /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|preview|monitor|python|curl\/|wget|httpclient|okhttp|node-fetch|axios|\+https?:/i;
// Cloud and server-rental networks: a reader is on a telephone or home network. Cloudflare, Akamai and Fastly are not listed on
// purpose (WARP and iCloud Private Relay send real readers through them).
const HOSTING_ASNS = new Set([16509, 14618, 396982, 8075, 31898, 45102, 37963, 132203, 45090, 136907, 55990, 150436, 396986, 14061, 16276, 24940, 63949, 20473, 51167]);

export function isAutomated(ua, cf) {
  const s = String(ua || '').slice(0, 1024);
  if (!s.startsWith('Mozilla/') || (BOT_RE.test(s) && !/cubot/i.test(s))) return true;
  return !!cf?.verifiedBotCategory || HOSTING_ASNS.has(Number(cf?.asn));
}

export const eatDay = (t) => new Date(t + 3 * 3600000).toISOString().slice(0, 10);
const hashed = async (text) => (await sha(text)).slice(0, 24);

export async function hereRoute(request, env, cors) {
  const { p } = await readJson(request, 400);
  const ua = request.headers.get('User-Agent') || '';
  if (typeof p === 'string' && p.length <= PATH_MAX && PATH_RE.test(p) && !isAutomated(ua, request.cf)) {
    const t = now();
    const day = eatDay(t);
    const net = visitorNet(request.headers.get('CF-Connecting-IP'));
    const salt = env.HASH_SALT || 'wildlife';
    const [who, netHash] = await Promise.all([hashed(`${net}|${ua}|${salt}|${day}`), hashed(`${net}|${salt}|${day}`)]);
    await env.DB.prepare(
      'INSERT INTO presence (who, net, day, path, seen) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM presence WHERE net = ?2 AND who <> ?1) < ?6 ' +
      'ON CONFLICT(who) DO UPDATE SET path = excluded.path, seen = excluded.seen'
    ).bind(who, netHash, day, p, t, NET_MAX).run();
  }
  return new Response(null, { status: 204, headers: cors });
}

// The network is kept in memory for a minute at most, to stop one network from filling the figures; it is never stored.
let minute = 0;
const seen = new Map();
function tooMany(net) {
  const m = Math.floor(now() / 60000);
  if (m !== minute) { minute = m; seen.clear(); }
  const n = (seen.get(net) || 0) + 1;
  seen.set(net, n);
  return n > VIEWS_MAX;
}

export async function viewRoute(request, env, cors) {
  const { p } = await readJson(request, 400);
  if (typeof p === 'string' && p.length <= PATH_MAX && PATH_RE.test(p) && !isAutomated(request.headers.get('User-Agent') || '', request.cf)
    && !tooMany(visitorNet(request.headers.get('CF-Connecting-IP')))) {
    const day = eatDay(now());
    await env.DB.batch([
      env.DB.prepare('INSERT INTO views (day, path, n) VALUES (?1, ?2, 1) ON CONFLICT(day, path) DO UPDATE SET n = n + 1').bind(day, p),
      env.DB.prepare('INSERT INTO view_days (day, views) VALUES (?1, 1) ON CONFLICT(day) DO UPDATE SET views = views + 1').bind(day),
    ]);
  }
  return new Response(null, { status: 204, headers: cors });
}

export async function liveNow(env) {
  const t = now();
  const today = eatDay(t);
  const [counts, pages, days, viewDays, viewPages] = await env.DB.batch([
    env.DB.prepare('SELECT COALESCE(SUM(seen >= ?1), 0) AS now, COALESCE(SUM(seen >= ?2), 0) AS last30, COALESCE(SUM(day = ?3), 0) AS today FROM presence').bind(t - 5 * 60000, t - 30 * 60000, today),
    env.DB.prepare('SELECT path, COUNT(*) AS readers FROM presence WHERE seen >= ? GROUP BY path ORDER BY readers DESC, path LIMIT 10').bind(t - 5 * 60000),
    // a finished day is in presence_days once the nightly job has run; until then it is counted from its rows
    env.DB.prepare('SELECT day, readers FROM presence_days WHERE day >= ?1 UNION ALL SELECT day, COUNT(*) AS readers FROM presence WHERE day >= ?1 AND day < ?2 GROUP BY day ORDER BY day').bind(eatDay(t - DAYS_SHOWN * 86400000), today),
    env.DB.prepare('SELECT day, views FROM view_days WHERE day >= ? ORDER BY day').bind(eatDay(t - DAYS_SHOWN * 86400000)),
    env.DB.prepare('SELECT path, n AS views FROM views WHERE day = ? ORDER BY n DESC, path LIMIT 10').bind(today),
  ]);
  const c = counts.results[0];
  const from = env.VIEWS_FROM ?? VIEWS_FROM;
  const views = {
    today: viewDays.results.find((d) => d.day === today)?.views ?? 0,
    pages: viewPages.results,
    days: viewDays.results.filter((d) => d.day < today && d.day >= from),
  };
  return { now: c.now, last30: c.last30, today: c.today, pages: pages.results, days: days.results, views };
}

/** The nightly job: finished days become one number each, and their rows are deleted. */
export async function rollPresence(env) {
  const t = now();
  const today = eatDay(t);
  await env.DB.batch([
    env.DB.prepare('INSERT OR REPLACE INTO presence_days (day, readers) SELECT day, COUNT(*) FROM presence WHERE day < ? GROUP BY day').bind(today),
    env.DB.prepare('DELETE FROM presence WHERE day < ?').bind(today),
    env.DB.prepare('DELETE FROM presence_days WHERE day < ?').bind(eatDay(t - DAYS_KEPT * 86400000)),
    env.DB.prepare('DELETE FROM views WHERE day < ?').bind(today),
    env.DB.prepare('DELETE FROM view_days WHERE day < ?').bind(eatDay(t - DAYS_KEPT * 86400000)),
  ]);
}
