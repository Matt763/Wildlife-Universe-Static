// No gold on the site (owner, 2026-12-22): the accent is the green #080. This reads the built site in docs/ and exits with an error
// if a gold, amber or golden-yellow colour is still painted anywhere. Run it after `node build.mjs`:
//
//   node tools/check-gold.mjs            every stylesheet, script, page, SVG, manifest and JSON file in docs/
//   node tools/check-gold.mjs --list     also print what was allowed, and why
//
// What counts as gold is GOLD_BAND in src/lib/palette.mjs (OKLCH hue 60 to 108, with enough chroma to read as a colour and
// light enough not to be a dark brown).
// It checks: colour literals in CSS and JS (hex, rgb, hsl, oklch, colour names), every style attribute and <style> block in the pages,
// colour attributes (fill, stroke, stop-color, data-glow, theme-color) and each article's reading-area hue (--rd-h).
// Photographs are not read: a lion is allowed to be golden.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hexToOklch, GOLD_BAND } from '../src/lib/palette.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, 'docs');
const LIST = process.argv.includes('--list');

// Deliberate exceptions. Each one is a colour that carries a meaning the green cannot take over.
const ALLOWED = new Map([
  ['#e6bd10', 'IUCN Red List code: Vulnerable (badge on cards). Green there would read as Least Concern.'],
  ['#d4a800', 'IUCN Red List code: Vulnerable (conservation-status section and pages).'],
  ['#cc9900', 'IUCN Red List code: Vulnerable (status label drawn by site.js).'],
  ['#f09433', "Instagram's own brand gradient, shown only when its icon is hovered (social links keep their brand colours)."],
]);

// CSS colour names that fall in the band, with their values, so a name cannot slip past the hex check
const NAMES = { gold: '#ffd700', goldenrod: '#daa520', darkgoldenrod: '#b8860b', palegoldenrod: '#eee8aa', lightgoldenrodyellow: '#fafad2', khaki: '#f0e68c', darkkhaki: '#bdb76b', yellow: '#ffff00', orange: '#ffa500', darkorange: '#ff8c00', moccasin: '#ffe4b5', navajowhite: '#ffdead', wheat: '#f5deb3', burlywood: '#deb887', tan: '#d2b48c', sandybrown: '#f4a460', peru: '#cd853f', lemonchiffon: '#fffacd', peachpuff: '#ffdab9', bisque: '#ffe4c4', blanchedalmond: '#ffebcd', papayawhip: '#ffefd5', cornsilk: '#fff8dc', lightyellow: '#ffffe0' };

const inBand = (C, h, L = 1) => L >= GOLD_BAND.minLight && C >= GOLD_BAND.minChroma && Math.round(h) >= GOLD_BAND.from && Math.round(h) <= GOLD_BAND.to;
const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const toHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);
const normHex = (h) => { h = h.slice(1).toLowerCase(); if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join(''); return '#' + h.slice(0, 6); };
function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
const num = (t) => (t.endsWith('%') ? parseFloat(t) * 2.55 : parseFloat(t));

// every colour literal in a piece of CSS or JS text: [{ raw, hex }] or, for oklch, { raw, C, h }
function colours(text, names) {
  const out = [];
  // a file address is not a colour: /img/ambient/wheat.webp names an article, and "wheat" is also a CSS colour name. Blanked, not
  // removed, so the positions reported below still point into the original text.
  text = text.replace(/url\(([^)]*)\)/gi, (m, inner) => `url(${' '.repeat(inner.length)})`);
  for (const m of text.matchAll(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-z_-])/gi)) out.push({ raw: m[0], hex: normHex(m[0]), at: m.index });
  for (const m of text.matchAll(/rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,/]+([\d.]+%?))?\s*\)/gi)) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) continue;   // fully transparent: the end of a fade
    out.push({ raw: m[0], hex: toHex(num(m[1]), num(m[2]), num(m[3])), at: m.index });
  }
  for (const m of text.matchAll(/hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+%?))?\s*\)/gi)) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) continue;
    out.push({ raw: m[0], hex: hslToHex(+m[1], +m[2], +m[3]), at: m.index });
  }
  for (const m of text.matchAll(/oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?(?:\s*\/\s*[\d.]+%?)?\s*\)/gi)) out.push({ raw: m[0], L: m[1].endsWith('%') ? parseFloat(m[1]) / 100 : +m[1], C: +m[2], h: +m[3], at: m.index });
  if (names) for (const m of text.matchAll(/(?<![\w#.-])([a-z]{3,22})(?![\w(-])/gi)) { const k = m[1].toLowerCase(); if (NAMES[k]) out.push({ raw: m[1], hex: NAMES[k], at: m.index }); }
  return out;
}

const found = [], allowed = [];
function judge(file, list, text, where) {
  for (const c of list) {
    let gold;
    if (c.hex) { const o = hexToOklch(c.hex); gold = !!o && inBand(o.C, o.h, o.L); } else gold = inBand(c.C, c.h, c.L);
    if (!gold) continue;
    const ctx = text.slice(Math.max(0, c.at - 70), c.at + c.raw.length + 30).replace(/\s+/g, ' ');
    const row = { file: relative(ROOT, file), value: c.raw, as: c.hex || `oklch C${c.C} h${c.h}`, where, ctx };
    if (c.hex && ALLOWED.has(c.hex)) allowed.push({ ...row, why: ALLOWED.get(c.hex) }); else found.push(row);
  }
}

// value of every declaration in a CSS text, so names are only read where a colour can stand (not in selectors or urls)
const declValues = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/:\s*([^;{}]+)[;}]/g)].map((m) => m[1].replace(/url\([^)]*\)/g, '')).join(' ; ');

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

let pages = 0, sheets = 0, scripts = 0, others = 0, hues = 0;
const hueCount = new Map();
for (const file of walk(DOCS)) {
  const ext = extname(file).toLowerCase();
  if (ext === '.css') {
    sheets++;
    const css = readFileSync(file, 'utf8');
    judge(file, colours(css.replace(/url\([^)]*\)/g, ''), false), css, 'stylesheet');
    const vals = declValues(css);
    judge(file, colours(vals, true).filter((c) => NAMES[c.raw.toLowerCase()]), vals, 'stylesheet, colour name');
  } else if (ext === '.js' || ext === '.mjs') {
    scripts++;
    const js = readFileSync(file, 'utf8');
    judge(file, colours(js, false), js, 'script');
  } else if (ext === '.html') {
    pages++;
    const html = readFileSync(file, 'utf8');
    for (const m of html.matchAll(/\sstyle="([^"]*)"/g)) judge(file, colours(m[1], true), m[1], 'style attribute');
    for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) judge(file, colours(m[1], false), m[1], 'style block');
    for (const m of html.matchAll(/\s(?:fill|stroke|stop-color|flood-color|color|bgcolor|data-glow|data-color|data-accent)="([^"]*)"/g)) judge(file, colours(m[1], true), m[1], 'colour attribute');
    for (const m of html.matchAll(/<meta[^>]+name="(?:theme-color|msapplication-TileColor)"[^>]*>/g)) judge(file, colours(m[0], false), m[0], 'theme-color');
    for (const m of html.matchAll(/--rd-h:\s*([\d.]+)/g)) {
      hues++;
      const h = +m[1];
      hueCount.set(h, (hueCount.get(h) || 0) + 1);
      if (h >= GOLD_BAND.from && h <= GOLD_BAND.to) found.push({ file: relative(ROOT, file), value: m[0], as: `reading-area hue ${h}`, where: 'article', ctx: m[0] });
    }
  } else if (ext === '.svg' || ext === '.webmanifest' || ext === '.json' || ext === '.xml' || ext === '.xsl' || ext === '.txt') {
    if (statSync(file).size > 30e6) continue;
    others++;
    const t = readFileSync(file, 'utf8');
    judge(file, colours(t, false), t, ext.slice(1));
  }
}

const group = (rows) => { const g = new Map(); for (const r of rows) { const k = `${r.as}  (${r.where})`; if (!g.has(k)) g.set(k, []); g.get(k).push(r); } return g; };
console.log(`read ${pages} pages, ${sheets} stylesheets, ${scripts} scripts, ${others} other files; ${hues} reading-area hues`);
console.log(`gold band: OKLCH hue ${GOLD_BAND.from} to ${GOLD_BAND.to}, chroma from ${GOLD_BAND.minChroma}, lightness from ${GOLD_BAND.minLight}`);
if (LIST || allowed.length) {
  console.log(`\nallowed on purpose: ${allowed.length} uses of ${new Set(allowed.map((r) => r.as)).size} colours`);
  for (const [k, rows] of group(allowed)) console.log(`  ${k}  x${rows.length}  ${rows[0].why}${LIST ? `\n      e.g. ${rows[0].file}: ...${rows[0].ctx}...` : ''}`);
}
if (LIST) console.log('\nreading-area hues in use: ' + [...hueCount.entries()].sort((a, b) => a[0] - b[0]).map(([h, n]) => `${h}:${n}`).join(' '));
if (found.length) {
  console.log(`\nGOLD FOUND: ${found.length} uses`);
  for (const [k, rows] of group(found)) {
    console.log(`  ${k}  x${rows.length}`);
    for (const r of rows.slice(0, 4)) console.log(`      ${r.file}: ...${r.ctx}...`);
    if (rows.length > 4) console.log(`      and ${rows.length - 4} more`);
  }
  process.exit(1);
}
console.log('\nno gold found');
