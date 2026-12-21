#!/usr/bin/env node
// Local preview server that behaves like GitHub Pages: directory index, 301 to trailing slash,
// custom 404.html with a 404 status, gzip for text. Run: node serve.mjs [port]  (no-cache by default so edits show at once; CACHE=1 mimics Pages' 10-minute cache)
import { createServer } from 'node:http';
import { createReadStream, statSync, readFileSync, existsSync } from 'node:fs';
import { join, extname, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'docs');
const PORT = Number(process.argv[2]) || 4173;
const HOST = process.env.HOST || '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.xml': 'application/xml', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
};
const GZIP = new Set(['.html', '.css', '.js', '.json', '.xml', '.svg', '.webmanifest', '.txt']);

const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end('Bad request'); return; }
  let file = normalize(join(ROOT, path));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end('Forbidden'); return; }
  let status = 200;
  if (isDir(file)) {
    if (!path.endsWith('/')) { res.writeHead(301, { Location: path + '/' + url.search }).end(); return; }
    file = join(file, 'index.html');
  }
  if (!isFile(file)) { file = join(ROOT, '404.html'); status = 404; }
  if (!existsSync(file)) { res.writeHead(404).end('Not found'); return; }
  const ext = extname(file);
  const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': process.env.CACHE ? 'max-age=600' : 'no-cache', 'X-Content-Type-Options': 'nosniff' };
  const wantsGzip = GZIP.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (wantsGzip) {
    const body = gzipSync(readFileSync(file));
    res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': body.length, Vary: 'Accept-Encoding' });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }
  const size = statSync(file).size;
  headers['Accept-Ranges'] = 'bytes';
  // byte ranges, as Pages serves them: video players ask for pieces and need them to seek
  const range = status === 200 && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]), end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start < 0) start = 0;
    if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') res.end(); else createReadStream(file, { start, end }).pipe(res);
    return;
  }
  headers['Content-Length'] = size;
  res.writeHead(status, headers);
  if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
}).listen(PORT, HOST, () => console.log(`Wildlife Universe preview: http://${HOST}:${PORT}/  (serving docs/)`));
