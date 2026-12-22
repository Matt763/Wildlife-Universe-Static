// Reads notes/rewrite-log/<slug>.md and writes content/sources.json:
//   { slug: { on: 'YYYY-MM-DD' (date the rewrite log was written), checked: true|false (FACTCHECKED: yes), links: [{ label, url }] } }
// "on" is the log's own date when it has one, otherwise the log file's modified date. Links are only URLs written in the log's Fact check section.
// Usage: node tools/build-sources.mjs
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(ROOT, 'notes', 'rewrite-log');
const dead = new Set(JSON.parse(readFileSync(join(ROOT, 'content', 'sources-dead.json'), 'utf8'))); // URLs that answered 404/410 when checked on 2026-12-22
const out = {};
for (const f of readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) {
  const slug = f.slice(0, -3), txt = readFileSync(join(dir, f), 'utf8');
  const head = txt.split('\n')[0];
  const on = (/\((20\d\d-\d\d-\d\d)\)/.exec(head) || [])[1] || new Date(statSync(join(dir, f)).mtimeMs).toISOString().slice(0, 10);
  const checked = /^FACTCHECKED:\s*yes\b/mi.test(txt);
  const sec = (txt.split(/^## Fact check[^\n]*\n/m)[1] || '').split(/^## /m)[0];
  const links = []; const seen = new Set();
  for (const line of sec.split('\n')) {
    const m = /\bSource:\s*(.+?)[,;]?\s*(https:\/\/[^\s)]+)\s*\)?\s*$/.exec(line) || /\bSource:\s*(.+?)\(.*?(https:\/\/[^\s)]+)\)/.exec(line);
    if (!m) continue;
    const url = m[2].replace(/[.,;]+$/, '');
    if (seen.has(url) || dead.has(url)) continue; seen.add(url);
    const label = m[1].replace(/\s*\(.*$/, '').replace(/[\s,;:]+$/, '').trim();
    if (label.length >= 4 && label.length <= 160 && !/https?:/.test(label)) links.push({ label, url });
  }
  out[slug] = { on, checked, links };
}
writeFileSync(join(ROOT, 'content', 'sources.json'), JSON.stringify(out, null, 1) + '\n');
const n = Object.values(out);
console.log(`${n.length} logs, ${n.filter((x) => x.checked).length} fact-checked, ${n.reduce((a, x) => a + x.links.length, 0)} source links`);
