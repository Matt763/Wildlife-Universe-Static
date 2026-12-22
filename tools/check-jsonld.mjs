#!/usr/bin/env node
// Offline JSON-LD check for the built site. Usage: node tools/check-jsonld.mjs [docs-dir]   (zero dependencies)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DOCS = resolve(process.argv[2] || 'docs');
const SITE = 'https://www.wildlifeuniverse.org';
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.html$/.test(f) && files.push(p); } })(DOCS);

const problems = [], stats = { pages: 0, indexable: 0, withLd: 0, blocks: 0, nodes: 0 };
const bad = (file, msg) => problems.push(`${file.slice(DOCS.length)}: ${msg}`);
const walkObj = (o, fn, path = '') => { if (Array.isArray(o)) o.forEach((v, i) => walkObj(v, fn, `${path}[${i}]`)); else if (o && typeof o === 'object') { fn(o, path); for (const [k, v] of Object.entries(o)) walkObj(v, fn, `${path}.${k}`); } };
const TZ = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;

for (const file of files) {
  const html = readFileSync(file, 'utf8'); stats.pages++;
  const noindex = /<meta name="robots" content="[^"]*noindex/.test(html);
  const refresh = /http-equiv="refresh"/i.test(html);
  const canonical = (/<link rel="canonical" href="([^"]*)"/.exec(html) || [])[1];
  const raws = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (!noindex && !refresh) stats.indexable++;
  if (raws.length) stats.withLd++;
  if (!raws.length) { if (!noindex && !refresh) bad(file, 'indexable page without JSON-LD'); continue; }
  const blocks = [];
  for (const r of raws) { try { blocks.push(JSON.parse(r)); } catch (e) { bad(file, `invalid JSON: ${e.message}`); } }
  stats.blocks += blocks.length;
  const nodes = blocks.flatMap((b) => (Array.isArray(b['@graph']) ? b['@graph'] : [b]));
  stats.nodes += nodes.length;
  const ids = new Map();
  walkObj(nodes, (o) => { if (o['@id'] && Object.keys(o).length > 1) { if (ids.has(o['@id']) && ids.get(o['@id']) !== o) bad(file, `@id defined twice: ${o['@id']}`); ids.set(o['@id'], o); } });
  walkObj(nodes, (o, path) => {
    if (Object.keys(o).length === 1 && o['@id'] && !ids.has(o['@id'])) bad(file, `unresolved @id reference ${o['@id']} at ${path}`);
    for (const [k, v] of Object.entries(o)) {
      if (v === '' || v === null || v === undefined) bad(file, `empty "${k}" at ${path}`);
      if (typeof v === 'string' && /^http:\/\//.test(v)) bad(file, `http:// URL in "${k}": ${v}`);
      if (typeof v === 'string' && v.startsWith(SITE) && /\s/.test(v)) bad(file, `whitespace in URL ${v}`);
      if (typeof v === 'string' && /creativecommons\.org\/licenses/.test(v) && !v.endsWith('/')) bad(file, `licence URL without trailing slash: ${v}`);
    }
  });
  for (const n of nodes) {
    const t = [].concat(n['@type']);
    if (t.includes('Article')) {
      if (!n.headline || n.headline.length > 110) bad(file, `headline length ${n.headline && n.headline.length}`);
      for (const k of ['datePublished', 'dateModified']) if (!TZ.test(n[k] || '')) bad(file, `${k} not ISO 8601 with timezone: ${n[k]}`);
      if (n.dateModified < n.datePublished) bad(file, 'dateModified before datePublished');
      if (!n.image || !n.image.length) bad(file, 'Article without image');
      if (!n.author) bad(file, 'Article without author');
    }
    if (t.includes('BreadcrumbList')) {
      const it = n.itemListElement || [];
      if (it.length < 2) bad(file, 'BreadcrumbList with fewer than 2 items');
      it.forEach((x, i) => { if (x.position !== i + 1 || !x.name || !x.item) bad(file, `breadcrumb item ${i + 1} incomplete`); });
    }
    if (t.includes('ImageObject') && !(n.contentUrl || n.url)) bad(file, 'ImageObject without contentUrl/url');
    if (t.some((x) => /Page$/.test(x)) && n.url && canonical && n.url !== canonical) bad(file, `page url ${n.url} differs from canonical ${canonical}`);
  }
}
console.log(JSON.stringify(stats));
console.log(`problems: ${problems.length}`);
const byMsg = {};
for (const p of problems) { const m = p.replace(/^[^:]*: /, '').replace(/https?:\/\/\S+/g, '<url>').replace(/\d+/g, 'N'); (byMsg[m] ||= []).push(p); }
for (const [m, list] of Object.entries(byMsg)) console.log(`  ${list.length} x ${m}   e.g. ${list[0].slice(0, 140)}`);
process.exitCode = problems.length ? 1 : 0;
