// Small helpers: tokens (HMAC, nothing stored), hashing, escaping, JSON replies, the day's count of emails.
const enc = new TextEncoder();
export const now = () => Math.floor(Date.now() / 1000);
export const dayKey = (t = now()) => new Date(t * 1000).toISOString().slice(0, 10);

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

// A link token is "<subscriber id>.<expiry, 0 = never>.<signature>". Confirm links last 7 days; unsubscribe links never expire.
export async function makeToken(env, kind, id, ttl = 0) {
  const exp = ttl ? now() + ttl : 0;
  return `${id}.${exp}.${await hmac(env.TOKEN_SECRET, `${kind}:${id}:${exp}`)}`;
}

export async function readToken(env, kind, token) {
  const m = /^(\d{1,12})\.(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(String(token || ''));
  if (!m) return null;
  const [, id, exp, sig] = m;
  if (+exp && +exp < now()) return null;
  const good = await hmac(env.TOKEN_SECRET, `${kind}:${id}:${exp}`);
  let diff = good.length ^ sig.length;
  for (let i = 0; i < good.length; i++) diff |= good.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? +id : null;
}

// the visitor's network, hashed with a salt: an IPv6 visitor counts per /64
export async function visitor(env, request) {
  let ip = request.headers.get('CF-Connecting-IP') || '0';
  if (ip.includes(':')) ip = ip.split(':').slice(0, 4).join(':');
  return (await hmac(env.TOKEN_SECRET, `ip:${ip}`)).slice(0, 16);
}

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
// The one way an address is cleaned and checked, for the sign-up form and for the addresses the team adds by hand: the address as it is stored, or null.
export const cleanEmail = (raw) => {
  const email = String(raw ?? '').trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
};

// SHA-256 as hex, and a constant-time comparison of two equal-length strings: how the admin token is checked (as engage-worker does it).
export async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function corsHeaders(env, request) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const h = { Vary: 'Origin' };
  if (allowed.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}

export const json = (data, status, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });

// ---------- shared by the public routes (index.js) and the admin routes (admin.js) ----------
export const unsubLink = async (env, id) => `${env.SITE_ORIGIN}/newsletter/#u=${await makeToken(env, 'u', id)}`;

// emails sent per UTC day (table `daily`), to stay under the sending plan's daily limit
export const sentTodayQuery = (env) => env.DB.prepare('SELECT sent FROM daily WHERE day = ?').bind(dayKey()); // as a statement, so it can ride in a batch
export async function sentToday(env) {
  const r = await sentTodayQuery(env).first();
  return r ? r.sent : 0;
}
export const countSent = (env, n) => env.DB.prepare('INSERT INTO daily (day, sent) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET sent = sent + ?').bind(dayKey(), n, n).run();
export const dailyLimit = (env) => +env.DAILY_EMAIL_LIMIT || 90;
