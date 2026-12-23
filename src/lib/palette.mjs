// Reading-area colours. Every article is coloured from its own hero:
//   birds, plants, stories -> the colours stored with the hero (accent + ground)
//   mammals, reptiles, amphibians with a cut-out -> the animal's own colours (lo / hi)
//   everything else (the hero is the cover photograph) -> colours read from that photograph (tools/article-palettes.py)
// The page gets three numbers (hue, chroma, ground) and the stylesheet (05b-reader.css) derives every light and dark shade from them in OKLCH,
// at fixed lightness steps that keep text above WCAG AA. Nothing here is decorative guesswork: change the hero colours and the page follows.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, birdCutouts, mammalCutouts, plantCutouts, storyThemes, reptileCutouts, amphibianCutouts } from './data.mjs';

const photoPalettes = existsSync(join(ROOT, 'content', 'article-palettes.json')) ? JSON.parse(readFileSync(join(ROOT, 'content', 'article-palettes.json'), 'utf8')) : {};

// ---------- colour maths (OKLab, Björn Ottosson) ----------
const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export function hexToOklch(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = toLin(((n >> 16) & 255) / 255), g = toLin(((n >> 8) & 255) / 255), b = toLin((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
// out-of-gamut colours are brought in by lowering chroma, which keeps lightness and hue
export function oklchToRgb(L, C, h) {
  const rad = (h * Math.PI) / 180;
  const at = (c) => {
    const A = c * Math.cos(rad), B = c * Math.sin(rad);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  };
  const inGamut = (rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);
  let c = C;
  for (let i = 0; i < 24 && !inGamut(at(c)); i++) c *= 0.93;
  return at(c).map((v) => Math.round(Math.min(1, Math.max(0, toGam(Math.min(1, Math.max(0, v))))) * 255));
}
export const oklchToHex = (L, C, h) => '#' + oklchToRgb(L, C, h).map((v) => v.toString(16).padStart(2, '0')).join('');
export const luminance = (rgb) => { const [r, g, b] = rgb.map((v) => toLin(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

// ---------- no gold ----------
// The site carries no gold (owner, 2026-12-22). The cut-out and story tools read a colour from each photograph, and many photographs
// give ochre, amber, gold or golden yellow (HSL hue about 30 to 58); the old fallback for a colourless picture was the gold #d4af37 itself.
// Whatever lands in that band (OKLCH hue 60 to 108, with enough chroma to read as a colour) is replaced by the site's accent green,
// here and in the hero builders (src/templates/components.mjs). Peach and orange (hue below 60, such as #f59c5c) and lime (above 108,
// such as #dae561) are left alone, and so are the very dark browns and olives of a hero's floor (lightness under 0.4), which are earth, not gold.
// To widen or narrow what counts as gold, change GOLD_BAND; tools/check-gold.mjs reads the same values.
export const BRAND = '#008800';
export const GOLD_BAND = { from: 60, to: 108, minChroma: 0.05, minLight: 0.4 };
export const isGold = (hex) => { const o = hexToOklch(hex); return !!o && o.L >= GOLD_BAND.minLight && o.C >= GOLD_BAND.minChroma && Math.round(o.h) >= GOLD_BAND.from && Math.round(o.h) <= GOLD_BAND.to; };
export const noGold = (hex, alt = BRAND) => (isGold(hex) ? alt : hex);
// The lit companion of the accent green: the site's own leaf green for dark surfaces (--accent in dark mode, the Animals colour).
// A headline set in #080 on a hero's dark ground can fall under 3:1, the least WCAG allows for large type; then the lit green is used.
export const BRAND_LIT = '#5dc23a';
const rgbOf = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const brandOn = (ground) => (/^#[0-9a-f]{6}$/i.test(ground || '') && contrast(rgbOf(BRAND), rgbOf(ground)) < 3 ? BRAND_LIT : BRAND);

// ---------- the colours of an article's hero ----------
// returns { a: accent hex, d: ground hex | null, from: where it came from }
export function heroColours(p) {
  const slug = p.slug;
  const label = p.label;
  if (p.category === 'birds' && birdCutouts[slug]?.accent) { const t = birdCutouts[slug]; return { a: t.accent, d: t.ground || t.deep, from: 'bird theme' }; }
  if (p.category === 'plants' && plantCutouts[slug]?.accent) { const t = plantCutouts[slug]; return { a: t.accent, d: t.ground || t.deep, from: 'plant theme' }; }
  if (p.category === 'posts' && storyThemes[slug]?.accent) { const t = storyThemes[slug]; return { a: t.accent, d: t.mid || t.deep, from: 'story theme' }; }
  const animal = (label === 'Mammals' && mammalCutouts[slug]) || (label === 'Reptiles' && reptileCutouts[slug]) || (label === 'Amphibians' && amphibianCutouts[slug]) || null;
  if (animal?.lo) return { a: animal.lo, d: null, hi: animal.hi, from: 'animal colours' };
  const ph = photoPalettes[slug];
  if (ph?.a) return { a: ph.a, d: ph.d, grey: !!ph.g, from: 'cover photograph' };
  return null;
}

// a quiet default for the rare article with no hero colours at all: the site's own green
const DEFAULT = { a: '#2f8f3a', d: '#10261a', from: 'site default' };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// -> { style: 'inline custom properties', from }
export function readerTheme(p) {
  const hc = heroColours(p) || DEFAULT;
  const src = hexToOklch(hc.a) || hexToOklch(DEFAULT.a);
  // no gold in the reading area either. Every tint is drawn with at least some chroma, so here the hue alone decides:
  // a khaki or sand photograph would otherwise give mustard links and, in dark mode, pale gold ones
  const golden = Math.round(src.h) >= GOLD_BAND.from && Math.round(src.h) <= GOLD_BAND.to;
  const ac = golden ? hexToOklch(BRAND) : src;
  // a nearly grey source still gets a readable tint; a very vivid one is calmed so long pages stay easy on the eyes.
  // The accent green keeps its full strength (0.2), which draws the fills at #107f04, the nearest AA-safe step to #080
  const c = golden ? 0.2 : hc.grey || ac.C < 0.035 ? 0.045 : clamp(ac.C, 0.07, 0.15);
  const h = Math.round(ac.h);
  const dk = hc.d ? hexToOklch(hc.d) : null;
  // a hero designed with its own ground (bird, plant, story) keeps that ground's hue; a photograph's dark half is often sand, soil or shadow
  // that has nothing to do with the accent, so there the ground takes the accent's hue and only keeps the photograph's depth
  const designed = /theme$/.test(hc.from);
  const dh = designed && dk && dk.C > 0.012 ? Math.round(dk.h) : h;
  const deep = oklchToHex(clamp(dk ? dk.L : 0.2, 0.17, 0.25), clamp(dk ? dk.C : 0.04, 0.02, 0.06), dh);
  return { style: `--rd-h:${h};--rd-c:${c.toFixed(3)};--rd-deep:${deep};`, h, c, deep, from: golden ? `${hc.from}, gold replaced` : hc.from };
}
