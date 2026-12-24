// Local test server: the real Worker code, a pretend D1, and a pretend Resend that keeps every email in memory.
//   node newsletter-worker/dev/server.mjs [port]
// GET  /__emails          every email "sent" so far (JSON)
// POST /__cron            run the daily job; body = the rss.xml text to use (default: docs/rss.xml of this project)
// POST /__reset           empty the database
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { makeDb } from './d1.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const port = +process.argv[2] || 8788;
let db = makeDb();
let emails = [];
let rss = readFileSync(join(ROOT, 'docs', 'rss.xml'), 'utf8');
const env = () => ({
  DB: db, ALLOWED_ORIGINS: 'http://localhost:4173,http://127.0.0.1:4173', SITE_ORIGIN: 'http://localhost:4173', MAIL_FROM: 'Wildlife Universe <news@example.test>',
  REPLY_TO: 'mclean@example.test', API_ORIGIN: `http://localhost:${port}`, NEWSLETTER_SEND: 'true', DAILY_EMAIL_LIMIT: '90', RESEND_API_KEY: 're_test', TOKEN_SECRET: 'test-secret-test-secret-test-secret', ADMIN_TOKEN: 'dev-admin-token-1234567',
});

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.startsWith('https://api.resend.com/emails/batch')) { emails.push(...JSON.parse(init.body).map((m) => ({ ...m, at: Date.now() }))); return new Response('{}', { status: 200 }); }
  if (u.startsWith('https://api.resend.com/emails')) { emails.push({ ...JSON.parse(init.body), at: Date.now() }); return new Response('{}', { status: 200 }); }
  if (u.endsWith('/rss.xml')) return new Response(rss, { status: 200 });
  return realFetch(url, init);
};

http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const data = Buffer.concat(chunks);
  const url = new URL(req.url, `http://localhost:${port}`);
  const send = (s, b, h = {}) => { res.writeHead(s, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...h }); res.end(typeof b === 'string' ? b : JSON.stringify(b)); };
  if (url.pathname === '/__emails') return send(200, emails);
  if (url.pathname === '/__reset') { db = makeDb(); emails = []; rss = readFileSync(join(ROOT, 'docs', 'rss.xml'), 'utf8'); return send(200, { ok: true }); }
  if (url.pathname === '/__cron') {
    if (data.length) rss = data.toString();
    const out = []; await worker.scheduled({}, env(), { waitUntil: (p) => out.push(p) }); await Promise.all(out); return send(200, { ok: true });
  }
  if (url.pathname === '/__db') return send(200, db.raw.prepare(url.searchParams.get('q')).all());
  const pending = [];
  const r = await worker.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : data }), env(), { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  const headers = Object.fromEntries(r.headers); delete headers['content-length'];
  res.writeHead(r.status, headers); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log(`newsletter test server on http://localhost:${port}`));
