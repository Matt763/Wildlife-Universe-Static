// No two category or label pages may show the same picture (owner's rule, taken from the Mayobe Bros site).
// Reads the built pages in docs/ (run `node build.mjs` first) and compares the images inside each page's hero:
//   node tools/check-pictures.mjs
// Habitat plates (static/img/habitats) are shared on purpose and are ignored.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { categories } from '../src/lib/data.mjs';

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const page = (path) => {
  const f = join(DOCS, path, 'index.html');
  if (!existsSync(f)) throw new Error(`missing ${f}: run node build.mjs first`);
  return readFileSync(f, 'utf8');
};

// "/img/sections/fish-card-480.webp" -> "sections/fish"; every size, crop and format of one photograph is one stem
const stem = (u) => u.split('?')[0].replace(/^\/img\//, '').replace(/\.(avif|webp|jpe?g|png)$/i, '').replace(/-(m-cut|cut|og)$/, '').replace(/-(card-|m-)?\d+$/, '');
function stems(html) {
  const out = new Set();
  for (const m of html.matchAll(/\b(?:src|srcset|imagesrcset)="([^"]+)"/g)) {
    for (const part of m[1].split(',')) {
      const u = part.trim().split(/\s+/)[0];
      if (u.startsWith('/img/') && !u.startsWith('/img/habitats/') && !/^\/img\/logo/.test(u)) out.add(stem(u));
    }
  }
  return out;
}
const between = (html, from, to) => {
  const a = html.indexOf(from);
  if (a < 0) return '';
  const b = html.indexOf(to, a);
  return html.slice(a, b < 0 ? undefined : b);
};
const hero = (html) => between(html, 'class="hero hero--', '</section>');
const tiles = (html) => between(html, 'class="ltiles ', '</div>');

const owner = new Map();            // stem -> first page that shows it
const problems = [];
const rows = [];
const claim = (stemName, where) => {
  if (owner.has(stemName) && owner.get(stemName) !== where) problems.push(`${where} and ${owner.get(stemName)} both show "${stemName}"`);
  else owner.set(stemName, where);
};

for (const c of categories) {
  const ch = stems(hero(page(c.url)));
  if (!ch.size) problems.push(`${c.url} has no hero picture`);
  ch.forEach((s) => claim(s, c.url));
  rows.push([c.url, [...ch].join(' + ')]);
  const tileStems = stems(tiles(page(c.url)));
  for (const l of c.labels) {
    const lh = stems(hero(page(l.url)));
    if (!lh.size) problems.push(`${l.url} has no hero picture`);
    lh.forEach((s) => claim(s, l.url));
    rows.push([l.url, [...lh].join(' + ')]);
    for (const s of lh) if (ch.has(s)) problems.push(`${l.url} shows its category's picture "${s}"`);
  }
  // the tiles on a category page: one picture each, none repeated
  const seen = new Set();
  for (const m of tiles(page(c.url)).matchAll(/<a class="cat-card ltile"[^>]*href="([^"]+)"[\s\S]*?<\/a>/g)) {
    const s = [...stems(m[0])][0];
    if (seen.has(s)) problems.push(`${c.url} tiles repeat "${s}"`);
    seen.add(s);
  }
  if (c.labels.length > 1 && !tileStems.size) problems.push(`${c.url} has ${c.labels.length} sections but no photo tiles`);
}

// the home page's category cards
const home = page('/');
const cards = [...home.matchAll(/<a class="cat-card"[\s\S]*?<\/a>/g)].map((m) => [...stems(m[0])][0]);
if (new Set(cards).size !== cards.length) problems.push(`home category cards repeat a picture: ${cards.join(', ')}`);

const w = Math.max(...rows.map((r) => r[0].length));
for (const [u, s] of rows) console.log(`${u.padEnd(w)}  ${s}`);
console.log(`\nhome cards: ${cards.join(', ')}`);
if (problems.length) { console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`\nok: ${rows.length} category and label pages, every hero picture is its own`);
