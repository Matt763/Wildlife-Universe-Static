#!/usr/bin/env node
// Contrast of the glass reading area, worked out for the worst case:  node tools/check-glass.mjs
//
// The panels of src/styles/05d-reader-glass.css are translucent, so what a reader sees behind a word depends on the article's backdrop.
// This check does not sample a few pages; it takes the darkest and the lightest colour any backdrop can hold (the lightness bands and
// chroma caps in tools/ambient.py, and the flat ground an article without a backdrop gets), lays the veil and every fill of the stylesheet
// over them exactly as a browser composites them, for every article hue and chroma the palette can produce, and reports the lowest
// contrast of each kind of text. It reads the numbers from the two files, so it cannot drift from them. Exit code 1 when a floor is broken.
//
// Floors: body text 7:1 (WCAG AAA), small grey text and accent links 4.5:1 (WCAG AA), white captions on photographs 4.5:1.
// The article's own links are the owner's green #080, which is 4.3:1 on the plain paper page; here it is only reported.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const glass = readFileSync(join(ROOT, 'src', 'styles', '05d-reader-glass.css'), 'utf8');
const paper = readFileSync(join(ROOT, 'src', 'styles', '05b-reader.css'), 'utf8');
const ambient = readFileSync(join(ROOT, 'tools', 'ambient.py'), 'utf8');

// ---------- colour maths ----------
const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const lum = (rgb) => 0.2126 * toLin(rgb[0] / 255) + 0.7152 * toLin(rgb[1] / 255) + 0.0722 * toLin(rgb[2] / 255);
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
// OKLCH -> sRGB, channels clipped (what tools/ambient.py does, and near enough to what a browser does for a colour just out of gamut)
const oklch = (L, C, h) => {
  const r = (h * Math.PI) / 180, A = C * Math.cos(r), B = C * Math.sin(r);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(toGam(Math.min(1, Math.max(0, v))) * 255));
};
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
// "over": one colour with alpha laid on another, in sRGB as browsers do
const over = (top, under) => top.rgb.map((v, i) => v * top.a + under[i] * (1 - top.a));

// ---------- reading the two files ----------
// a CSS colour -> (hue, chroma) => { rgb, a }
function colour(src) {
  const t = src.trim();
  let m;
  if ((m = /^#([0-9a-f]{6})$/i.exec(t))) return () => ({ rgb: hex(t), a: 1 });
  if ((m = /^rgba?\(([^)]+)\)$/.exec(t))) { const p = m[1].split(',').map(Number); return () => ({ rgb: p.slice(0, 3), a: p[3] ?? 1 }); }
  if ((m = /^oklch\(([\d.]+) (var\(--rd-c\)|[\d.]+) (var\(--rd-h\)|[\d.]+)(?: \/ ([\d.]+))?\)$/.exec(t))) {
    return (h, c) => ({ rgb: oklch(+m[1], m[2].startsWith('var') ? c : +m[2], m[3].startsWith('var') ? h : +m[3]), a: m[4] ? +m[4] : 1 });
  }
  throw new Error(`check-glass: cannot read the colour "${t}"`);
}
// --name: light-dark(A, B);  ->  { light, dark }
function token(css, name) {
  const at = css.indexOf(`${name}: light-dark(`);
  if (at < 0) throw new Error(`check-glass: ${name} not found`);
  let depth = 0, start = at + name.length + 13, split = -1, end = -1;
  for (let i = start; i < css.length; i++) {
    const ch = css[i];
    if (ch === '(') depth++;
    else if (ch === ')') { if (depth === 0) { end = i; break; } depth--; }
    else if (ch === ',' && depth === 0 && split < 0) split = i;
  }
  return { light: colour(css.slice(start, split)), dark: colour(css.slice(split + 1, end)) };
}
const pair = (name) => { const m = new RegExp(`^${name} = \\(([\\d.]+), ([\\d.]+)\\)`, 'm').exec(ambient); if (!m) throw new Error(`check-glass: ${name} not found in tools/ambient.py`); return [+m[1], +m[2]]; };
const num = (name) => { const m = new RegExp(`^${name} = ([\\d.]+)`, 'm').exec(ambient); if (!m) throw new Error(`check-glass: ${name} not found in tools/ambient.py`); return +m[1]; };

const T = Object.fromEntries(['--gl-ground', '--gl-veil', '--gl-sheet', '--gl-menu', '--gl-bar', '--gl-card', '--gl-raise', '--gl-well', '--gl-well2', '--fg-soft', '--rd-link'].map((n) => [n, token(glass, n)]));
T['--fg'] = token(paper, '--fg');
const plate = colour(/\.rnext__body, \.reader--glass \.rpn__body \{[^}]*background: (rgba\([^)]+\))/.exec(glass)[1])();
const playerFill = +/\.rplayer \{[^}]*color-mix\(in srgb, var\(--rd-deep\) (\d+)%/.exec(glass)[1] / 100;
const BAND = { light: pair('LIGHT_BAND'), dark: pair('DARK_BAND') };
const CAP = { light: num('LIGHT_CHROMA'), dark: num('DARK_CHROMA') };

// ---------- the worst backdrop of each theme ----------
// light theme: the darkest colour of the light band hurts dark text most; dark theme: the lightest colour of the dark band
const hues = Array.from({ length: 120 }, (_, i) => i * 3);
function extreme(theme) {
  const L = theme === 'light' ? BAND.light[0] : BAND.dark[1];
  let best = null;
  for (const h of hues) for (const c of [0, CAP[theme] / 2, CAP[theme]]) {
    const rgb = oklch(L, c, h), y = lum(rgb);
    if (!best || (theme === 'light' ? y < best.y : y > best.y)) best = { rgb, y };
  }
  return best.rgb;
}

const rows = [];
let failed = 0;
function row(name, theme, floor, value) {
  const bad = floor && value < floor;
  if (bad) failed++;
  rows.push(`${bad ? 'FAIL' : ' ok '}  ${theme.padEnd(5)} ${name.padEnd(54)} ${value.toFixed(2)}:1${floor ? `  (floor ${floor}:1)` : ''}`);
}

for (const theme of ['light', 'dark']) {
  const lowest = {};
  const note = (k, v) => { lowest[k] = Math.min(lowest[k] ?? Infinity, v); };
  const photo = extreme(theme);
  // every article colour: hue 0 to 357, and the chroma range of src/lib/palette.mjs (0.045 to 0.2)
  for (const h of hues) for (const c of [0.045, 0.07, 0.1, 0.15, 0.2]) {
    const at = (name) => T[name][theme](h, c);
    for (const behind of [photo, at('--gl-ground').rgb]) {
      const back = over(at('--gl-veil'), behind);
      const sheet = over(at('--gl-sheet'), back), card = over(at('--gl-card'), back);
      const fg = at('--fg').rgb, soft = at('--fg-soft').rgb, link = at('--rd-link').rgb;
      // the contents bar floats over the sheet with text behind it: the blur spreads the ink, here taken as a third of the area, which is generous
      const bar = over(at('--gl-bar'), sheet.map((v, i) => v * 0.65 + fg[i] * 0.35));
      const menu = over(at('--gl-menu'), fg);   // the list drops over text with no blur: solid ink behind it is the worst case
      const surfaces = { sheet, card, 'contents bar': bar, 'contents list': menu,
        'box on the sheet': over(at('--gl-raise'), sheet), 'box on a card': over(at('--gl-raise'), card),
        'well on the sheet': over(at('--gl-well2'), sheet), 'well on a card': over(at('--gl-well2'), card) };
      for (const [name, s] of Object.entries(surfaces)) {
        note(`body text on ${name}`, ratio(fg, s));
        note(`small grey text on ${name}`, ratio(soft, s));
        note(`accent link on ${name}`, ratio(link, s));
      }
      note('article link #080 on the sheet', ratio([0, 136, 0], sheet));
      // the bar also passes over photographs inside the article: pure white under the dark bar, pure black under the light one
      note('small grey text on contents bar over a photograph', ratio(soft, over(at('--gl-bar'), theme === 'dark' ? [255, 255, 255] : [0, 0, 0])));
    }
  }
  for (const [k, v] of Object.entries(lowest)) row(k, theme, k.startsWith('body') ? 7 : k.startsWith('article link') ? 0 : 4.5, v);
}

// white words on the caption plate over the brightest photograph, counting on the fill alone (no blur)
const onPlate = over(plate, [255, 255, 255]);
row('caption title on a photograph', 'both', 4.5, ratio([255, 255, 255], onPlate));
row('caption small text (86% white) on a photograph', 'both', 4.5, ratio(over({ rgb: [255, 255, 255], a: 0.86 }, onPlate), onPlate));
// the listening bar over the white sheet, with the lightest ground src/lib/palette.mjs can give (lightness 0.25, chroma 0.06)
let player = Infinity;
for (const h of hues) {
  const fill = over({ rgb: oklch(0.25, 0.06, h), a: playerFill }, [255, 255, 255]);
  player = Math.min(player, ratio(over({ rgb: [255, 255, 255], a: 0.78 }, fill), fill));
}
row('listening bar small text (78% white) over the sheet', 'both', 4.5, player);

console.log(rows.join('\n'));
console.log(failed ? `\n${failed} below the floor` : '\nglass contrast holds for every article colour and backdrop');
process.exit(failed ? 1 : 0);
