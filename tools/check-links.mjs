// Checks every internal link, image and asset reference in docs/ resolves to a file.
// Run after build: node tools/check-links.mjs
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '..', process.env.BUILD_OUT || 'docs');
const files = [];
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) files.push(p);
  }
})(DOCS);

const resolves = (url) => {
  let p = decodeURIComponent(url.split('#')[0].split('?')[0]);
  if (!p) return true;
  const full = join(DOCS, p);
  if (existsSync(full) && statSync(full).isFile()) return true;
  return existsSync(join(full, 'index.html'));
};

const missing = new Map();
const idsOf = new Map();
let checked = 0;
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  const rel = f.slice(DOCS.length);
  const ids = new Set([...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  idsOf.set(rel, ids);
  for (const m of text.matchAll(/\s(?:href|src|poster)="(\/[^"]*)"/g)) {
    checked++;
    if (!resolves(m[1])) (missing.get(m[1]) ?? missing.set(m[1], []).get(m[1])).push(rel);
  }
  for (const m of text.matchAll(/\ssrcset="([^"]+)"/g)) {
    for (const part of m[1].split(',')) {
      const u = part.trim().split(/\s+/)[0];
      if (u.startsWith('/')) { checked++; if (!resolves(u)) (missing.get(u) ?? missing.set(u, []).get(u)).push(rel); }
    }
  }
  // same-page anchors
  for (const m of text.matchAll(/\shref="#([^"]+)"/g)) if (!ids.has(m[1])) (missing.get('#' + m[1]) ?? missing.set('#' + m[1], []).get('#' + m[1])).push(rel);
}
console.log(`${files.length} pages, ${checked} references checked, ${missing.size} broken`);
for (const [u, from] of [...missing].slice(0, 25)) console.log(`  ${u}  <- ${from[0]}${from.length > 1 ? ` (+${from.length - 1})` : ''}`);
process.exit(missing.size ? 1 : 0);
