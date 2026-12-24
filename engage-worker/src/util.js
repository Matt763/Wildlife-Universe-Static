// Small helpers for the Wildlife Universe comments and reactions Worker.

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;
export const CID_RE = /^[A-Za-z0-9-]{16,64}$/;
const MAX_BODY = 4000;

export const enc = new TextEncoder();
export const now = () => Date.now();

export function reply(body, status, cors, cache) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache || 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", ...cors },
  });
}
export const fail = (msg, status, cors) => reply({ error: msg }, status, cors);

export async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// One visitor, however the address is written. An IPv6 visitor controls a whole /64, so only the first four groups count.
export function visitorNet(raw) {
  const ip = String(raw || 'unknown').trim().toLowerCase();
  if (!ip.includes(':')) return ip;
  const v4tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(ip); // ::ffff:1.2.3.4 style: the IPv4 part is the identity
  if (v4tail && /^::ffff:$/.test(v4tail[1])) return v4tail[2];
  const [head, tail = null] = ip.split('::');
  const a = head ? head.split(':') : [];
  const z = tail === null ? [] : tail ? tail.split(':') : [];
  const groups = tail === null ? a : [...a, ...Array(Math.max(0, 8 - a.length - z.length)).fill('0'), ...z];
  return `v6:${groups.slice(0, 4).map((g) => g.padStart(4, '0')).join(':')}`;
}
// The only trace of a visitor's network that is ever stored: a salted hash that changes every day. Raw addresses are never kept.
export async function ipHash(request, env) {
  const ip = visitorNet(request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown');
  const day = new Date().toISOString().slice(0, 10);
  return (await sha(`${ip}|${env.HASH_SALT || 'wildlife'}|${day}`)).slice(0, 24);
}
// Constant-time comparison of two equal-length strings.
export function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// A random secret for one comment: 24 random bytes as base64url (32 characters, no padding).
export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function readJson(request, max = MAX_BODY) {
  // a body that announces itself as huge is refused before it is read (4 bytes per character is the most UTF-8 can use)
  const len = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(len) && len > max * 4) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  const text = await request.text();
  if (text.length > max) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  try {
    const v = JSON.parse(text || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0;
    return v;
  } catch {
    throw Object.assign(new Error('Invalid JSON.'), { status: 400 });
  }
}

// Counts how often a key was used; returns false once the limit for the window is passed.
export async function hit(env, ctx, key, limit, ttlSec) {
  const row = await env.DB.prepare('INSERT INTO hits(k, n, expires) VALUES(?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(key, now() + ttlSec * 1000).first();
  if (Math.random() < 0.02 && ctx?.waitUntil) ctx.waitUntil(env.DB.prepare('DELETE FROM hits WHERE expires < ?').bind(now()).run());
  return (row?.n || 1) <= limit;
}
// How often a key has been counted so far (0 = never). It only reads, so a caller can be refused without being counted again.
export async function hitCount(env, key) {
  return (await env.DB.prepare('SELECT n FROM hits WHERE k = ?').bind(key).first())?.n || 0;
}

export const siteOrigin = (env) => String(env.SITE_ORIGIN || 'https://www.wildlifeuniverse.org').replace(/\/$/, '');
