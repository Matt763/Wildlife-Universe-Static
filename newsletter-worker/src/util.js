// Small helpers: tokens (HMAC, nothing stored), hashing, escaping, JSON replies.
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
