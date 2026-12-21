// Local test server: the real Worker code and a pretend D1, so the site can be tried with comments on this computer.
//   node engage-worker/dev/server.mjs [port]          then open the site (node serve.mjs, port 4173)
// The page's engage endpoint is the real workers.dev address; a test tool (or a browser route) sends it here instead.
// GET /__db?q=SELECT...   look inside the pretend database      POST /__reset   empty it
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { makeDb } from './d1.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const port = +process.argv[2] || 8789;
let db = makeDb();
const mails = [];
const env = () => ({ DB: db, ALLOWED_ORIGINS: 'http://localhost:4173,http://127.0.0.1:4173', SITE_ORIGIN: 'http://localhost:4173', HASH_SALT: 'dev-salt', ADMIN_TOKEN: 'dev-admin-token-1234567', AUTO_APPROVE: 'true', RESEND_API_KEY: 're_dev', OWNER_EMAIL: 'owner@example.test', MAIL_FROM: 'Wildlife Universe <news@example.test>' });

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === 'http://localhost:4173/data/slugs.json') return new Response(readFileSync(join(ROOT, 'docs', 'data', 'slugs.json')), { status: 200 });
  if (u === 'https://api.resend.com/emails') { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
  return realFetch(url, init);
};

http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const data = Buffer.concat(chunks);
  const url = new URL(req.url, `http://localhost:${port}`);
  const send = (s, b) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
  if (url.pathname === '/__reset') { db = makeDb(); mails.length = 0; return send(200, { ok: true }); }
  if (url.pathname === '/__db') return send(200, db.raw.prepare(url.searchParams.get('q')).all());
  if (url.pathname === '/__mails') return send(200, mails);
  const pending = [];
  const r = await worker.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : data }), env(), { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  const headers = Object.fromEntries(r.headers); delete headers['content-length'];
  res.writeHead(r.status, headers); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log(`engage test server on http://localhost:${port}`));
