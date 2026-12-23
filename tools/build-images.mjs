// Prepares every self-hosted photo: grading, depth cut-outs, responsive sizes.
// Run only when photos change: `node tools/build-images.mjs`. Needs ffmpeg.
// Output goes to static/img/ and content/images.json (both committed).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'media-src');
const OUT = join(ROOT, 'static', 'img');
const WIDTHS = [1280, 1920, 2560];
const MOBILE_WIDTHS = [640, 1080];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// `focus` is the fraction of image height where the giant title's baseline sits.
// `mx` is the horizontal centre of the portrait (phone) crop.
// `cut` marks which pixels belong in front of the title; `band` limits it to the
// rows the title can reach, which keeps the extra file small.
const PHOTOS = {
  elephants: {
    mx: 0.47,
    cut: { band: [0.37, 0.54], minArea: 0.0012, holeArea: 0.004, alpha: (r, g, b) => clamp01((128 - luma(r, g, b)) / 14) },
    grade(r, g, b, x, y, a) {
      // darker, cooler sky and warmer grass, so white type reads and the herd stands out
      const sky = (1 - a) * (1 - smooth(0.28, 0.50, y));
      const k = lerp(1, lerp(0.56, 0.86, smooth(0, 0.40, y)), sky);
      const l = luma(r, g, b);
      const sat = lerp(1, 0.82, sky);
      const warm = smooth(0.42, 0.62, y) * (1 - a);
      return [(l + (r - l) * sat) * k * (1 + 0.05 * warm), (l + (g - l) * sat) * k * (1 - 0.01 * warm), (l + (b - l) * sat) * k * (1 - 0.10 * warm)];
    },
  },
  lions: {
    mx: 0.73,
    inset: 0.006,
    cut: {
      band: [0.24, 0.62], minArea: 0.004, holeArea: 0.02,
      // manes are warm, the sky is blue or white
      alpha: (r, g, b) => (luma(r, g, b) < 60 ? 1 : luma(r, g, b) > 225 ? 0 : clamp01((r - b - 14) / 26)),
    },
    grade(r, g, b, x, y, a) {
      const sky = (1 - a) * (1 - smooth(0.58, 0.74, y));
      const k = lerp(1, lerp(0.52, 0.80, smooth(0, 0.55, y)), sky);
      const l = luma(r, g, b);
      const sat = lerp(1, 0.86, sky);
      return [(l + (r - l) * sat) * k, (l + (g - l) * sat) * k, (l + (b - l) * sat) * k];
    },
  },
  baobabs: {
    mx: 0.47,
    cut: { band: [0.08, 0.46], minArea: 0.0006, alpha: (r, g, b) => clamp01((78 - luma(r, g, b)) / 22) },
  },
  flamingos: {
    mx: 0.5,
    grade(r, g, b, x, y) {
      const k = lerp(0.80, 1, smooth(0, 0.36, y));
      return [r * k, g * k, b * k];
    },
  },
  balloon: { mx: 0.67 },
  lioness: { mx: 0.46 },
  butterfly: { mx: 0.63 },
  crane: { mx: 0.55 },
  warthog: { mx: 0.5 },
  snake: { mx: 0.68 },
  starling: { mx: 0.44 },
  branch: { mx: 0.5 },
};

function run(args, input) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
}
function size(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]);
  if (r.status !== 0) throw new Error(`ffprobe ${file}: ${r.stderr}`);
  return String(r.stdout).trim().split(',').map(Number);
}
const decode = (file, filters, fmt = 'rgb24') => run(['-i', file, '-vf', filters, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', fmt, 'pipe:1']);
const encode = (raw, w, h, fmt, filters, codecArgs, out) =>
  run(['-f', 'rawvideo', '-pix_fmt', fmt, '-s', `${w}x${h}`, '-i', 'pipe:0', ...(filters ? ['-vf', filters] : []), '-frames:v', '1', ...codecArgs, out], raw);

const AVIF = ['-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '35', '-b:v', '0', '-cpu-used', '5', '-row-mt', '1', '-pix_fmt', 'yuv420p'];
const WEBP = (q) => ['-c:v', 'libwebp', '-quality', String(q), '-compression_level', '6'];

// Keep only blobs larger than minArea, fill holes inside them, make interiors
// solid and drop stray half-transparent pixels, leaving a soft 2px edge.
function cleanMask(alpha, w, h, y0, y1, minArea, holeArea = minArea * 2) {
  const solid = new Uint8Array(w * h);
  for (let p = y0 * w; p < y1 * w; p++) solid[p] = alpha[p] > 127 ? 1 : 0;
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const flood = (start, value) => {
    let top = 0, open = false;
    const members = [];
    stack[top++] = start; seen[start] = 1;
    while (top) {
      const p = stack[--top];
      members.push(p);
      const x = p % w, y = (p / w) | 0;
      // the subject carries on below the band, so only the other three sides count as "outside"
      if (x === 0 || x === w - 1 || y === y0) open = true;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > y0 ? p - w : -1, y < y1 - 1 ? p + w : -1]) {
        if (q >= 0 && !seen[q] && solid[q] === value) { seen[q] = 1; stack[top++] = q; }
      }
    }
    return { members, open };
  };
  for (let p = y0 * w; p < y1 * w; p++) {
    if (!seen[p] && solid[p]) { const c = flood(p, 1); if (c.members.length < minArea) for (const q of c.members) solid[q] = 0; }
  }
  seen.fill(0);
  for (let p = y0 * w; p < y1 * w; p++) {
    if (!seen[p] && !solid[p]) { const c = flood(p, 0); if (!c.open && c.members.length < holeArea) for (const q of c.members) solid[q] = 1; }
  }
  const R = 2;
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    let any = false, all = true;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(y1 - 1, Math.max(y0, y + dy));
      if (solid[yy * w + xx]) any = true; else all = false;
    }
    const p = y * w + x;
    if (all) alpha[p] = 255;
    else if (!any) alpha[p] = 0;
    else if (solid[p]) alpha[p] = Math.max(alpha[p], 160);
  }
}

function soften(alpha, w, h) {
  const out = new Uint8Array(alpha.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) { sum += alpha[yy * w + xx]; n++; }
      }
      out[y * w + x] = Math.round(sum / n);
    }
  }
  return out;
}

// WebP still encodes the colour of invisible pixels, so flatten every block that
// is far from the subject. Blocks next to an edge keep their colour (no fringes).
function flattenHidden(rgba, alpha, w, h, block = 16) {
  const bw = Math.ceil(w / block), bh = Math.ceil(h / block);
  const used = new Uint8Array(bw * bh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x]) used[((y / block) | 0) * bw + ((x / block) | 0)] = 1;
  const near = (bx, by) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (used[(by + dy) * bw + bx + dx] && bx + dx >= 0 && bx + dx < bw && by + dy >= 0 && by + dy < bh) return true;
    }
    return false;
  };
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    if (near(bx, by)) continue;
    for (let y = by * block; y < Math.min(h, (by + 1) * block); y++) for (let x = bx * block; x < Math.min(w, (bx + 1) * block); x++) {
      const i = (y * w + x) * 4;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = 128;
    }
  }
}

function cropRaw(raw, w, h, channels, x0, cw) {
  const out = Buffer.alloc(cw * h * channels);
  for (let y = 0; y < h; y++) raw.copy(out, y * cw * channels, (y * w + x0) * channels, (y * w + x0 + cw) * channels);
  return out;
}

function hero(name, spec) {
  const file = join(SRC, `${name}.jpg`);
  let [sw, sh] = size(file);
  const ins = spec.inset || 0;
  const cx = Math.round(sw * ins), cy = Math.round(sh * ins);
  sw -= cx * 2; sh -= cy * 2;
  const W = Math.min(sw, 3200) & ~1;
  const H = Math.round((W * sh) / sw) & ~1;
  const rgb = decode(file, `crop=${sw}:${sh}:${cx}:${cy},scale=${W}:${H}:flags=lanczos`);

  let alpha = null;
  if (spec.cut) {
    alpha = new Uint8Array(W * H);
    const y0 = Math.round(H * spec.cut.band[0]), y1 = Math.round(H * spec.cut.band[1]);
    for (let p = y0 * W; p < y1 * W; p++) alpha[p] = Math.round(255 * spec.cut.alpha(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]));
    cleanMask(alpha, W, H, y0, y1, spec.cut.minArea * W * H, spec.cut.holeArea ? spec.cut.holeArea * W * H : undefined);
    alpha = soften(alpha, W, H);
  }
  if (spec.grade) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x, i = p * 3;
      const [r, g, b] = spec.grade(rgb[i], rgb[i + 1], rgb[i + 2], x / W, y / H, alpha ? alpha[p] / 255 : 0);
      rgb[i] = Math.max(0, Math.min(255, r)); rgb[i + 1] = Math.max(0, Math.min(255, g)); rgb[i + 2] = Math.max(0, Math.min(255, b));
    }
  }
  let rgba = null;
  if (alpha) {
    rgba = Buffer.alloc(W * H * 4);
    for (let p = 0; p < W * H; p++) {
      rgba[p * 4] = rgb[p * 3]; rgba[p * 4 + 1] = rgb[p * 3 + 1]; rgba[p * 4 + 2] = rgb[p * 3 + 2]; rgba[p * 4 + 3] = alpha[p];
    }
    flattenHidden(rgba, alpha, W, H);
  }

  const info = { w: W, h: H, widths: [], mobile: null, cut: Boolean(alpha), card: true };
  const widths = [...new Set(WIDTHS.map((w) => Math.min(w, W)))];
  for (const w of widths) {
    const filter = w === W ? null : `scale=${w}:-2:flags=lanczos`;
    encode(rgb, W, H, 'rgb24', filter, AVIF, join(OUT, `${name}-${w}.avif`));
    encode(rgb, W, H, 'rgb24', filter, WEBP(70), join(OUT, `${name}-${w}.webp`));
    info.widths.push(w);
  }
  if (rgba) {
    encode(rgba, W, H, 'rgba', `scale=${Math.min(1920, W)}:-2:flags=lanczos`, [...WEBP(80), '-pix_fmt', 'yuva420p'], join(OUT, `${name}-cut.webp`));
  }

  // portrait crop for phones, same pixels so the cut-out still lines up
  const mw = Math.min(W, Math.round(H * 0.62)) & ~1;
  const mx = Math.max(0, Math.min(W - mw, Math.round(W * spec.mx - mw / 2)));
  const mrgb = cropRaw(rgb, W, H, 3, mx, mw);
  const mwidths = [...new Set(MOBILE_WIDTHS.map((w) => Math.min(w, mw)))];
  for (const w of mwidths) {
    const filter = w === mw ? null : `scale=${w}:-2:flags=lanczos`;
    encode(mrgb, mw, H, 'rgb24', filter, AVIF, join(OUT, `${name}-m-${w}.avif`));
    encode(mrgb, mw, H, 'rgb24', filter, WEBP(70), join(OUT, `${name}-m-${w}.webp`));
  }
  info.mobile = { w: mw, h: H, widths: mwidths, x: mx / W };
  if (rgba) {
    encode(cropRaw(rgba, W, H, 4, mx, mw), mw, H, 'rgba', `scale=${Math.min(1080, mw)}:-2:flags=lanczos`, [...WEBP(80), '-pix_fmt', 'yuva420p'], join(OUT, `${name}-m-cut.webp`));
  }

  // 16:10 card crop
  for (const w of [480, 800]) {
    encode(rgb, W, H, 'rgb24', `scale=${w}:${(w * 10) / 16}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${(w * 10) / 16}`, WEBP(72), join(OUT, `${name}-card-${w}.webp`));
  }
  return info;
}

// The logo's wordmark is dark green with a black rule; make a white version for photos.
function logos() {
  const file = join(SRC, 'logo.png');
  const [w, h] = size(file);
  const raw = decode(file, 'null', 'rgba');
  encode(raw, w, h, 'rgba', null, [...WEBP(92), '-pix_fmt', 'yuva420p'], join(OUT, 'logo.webp'));
  // The logo for dark grounds (the header and the footer): the rule and the word "Wildlife" in white, the word "Universe" in the
  // site's accent green #080 (owner, 2026-12-22). In media-src/logo.png the emblem ends at column 81 of 300, the rule sits at 92 to 98,
  // the words start at 107; "Wildlife" fills rows 3 to 38 of 79 and "Universe" rows 41 to 75, with rows 39 and 40 empty between them.
  // Only the colour is replaced; the alpha channel keeps the letters' own edges.
  const white = Buffer.from(raw);
  const wordsFrom = Math.round(w * 0.345), universeFrom = Math.round(h * 0.5);
  for (let y = 0; y < h; y++) for (let x = Math.round(w * 0.3); x < w; x++) {
    const i = (y * w + x) * 4;
    if (x >= wordsFrom && y >= universeFrom) { white[i] = 0; white[i + 1] = 0x88; white[i + 2] = 0; }
    else white[i] = white[i + 1] = white[i + 2] = 255;
  }
  encode(white, w, h, 'rgba', null, [...WEBP(92), '-pix_fmt', 'yuva420p'], join(OUT, 'logo-white.webp'));
  // the same logo for light grounds (the header over a daylight hero): the rule and "Wildlife" in the dark ink #14261c, "Universe" in #080
  const ink = Buffer.from(white);
  for (let y = 0; y < h; y++) for (let x = Math.round(w * 0.3); x < w; x++) {
    const i = (y * w + x) * 4;
    if (!(x >= wordsFrom && y >= universeFrom)) { ink[i] = 0x14; ink[i + 1] = 0x26; ink[i + 2] = 0x1c; }
  }
  encode(ink, w, h, 'rgba', null, [...WEBP(92), '-pix_fmt', 'yuva420p'], join(OUT, 'logo-ink.webp'));
  const fav = join(SRC, 'favicon.png');
  for (const [s, name] of [[48, 'favicon-48.png'], [180, 'apple-touch-icon.png'], [192, 'icon-192.png'], [512, 'icon-512.png']]) {
    run(['-i', fav, '-vf', `scale=${s}:${s}:flags=lanczos`, '-frames:v', '1', '-pix_fmt', 'rgba', join(OUT, name)]);
  }
  run(['-i', join(SRC, 'og-default.jpg'), '-vf', 'scale=1200:630:force_original_aspect_ratio=increase:flags=lanczos,crop=1200:630', '-frames:v', '1', '-q:v', '4', join(OUT, 'og-default.jpg')]);
  return { w, h };
}

const only = process.argv.slice(2);
// start clean, but keep what the other tools in tools/ make (cutouts/, habitats/, stories/, sections/, follow/); this script does not
if (!only.length && existsSync(OUT)) for (const f of readdirSync(OUT)) if (!['cutouts', 'habitats', 'stories', 'sections', 'follow'].includes(f)) rmSync(join(OUT, f), { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
mkdirSync(join(ROOT, 'content'), { recursive: true });
let manifest = {};
try { manifest = JSON.parse((await import('node:fs')).readFileSync(join(ROOT, 'content', 'images.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
for (const [name, spec] of Object.entries(PHOTOS)) {
  if (only.length && !only.includes(name)) continue;
  manifest[name] = hero(name, spec);
  console.log('built', name, `${manifest[name].w}x${manifest[name].h}`);
}
manifest.logo = logos();
writeFileSync(join(ROOT, 'content', 'images.json'), JSON.stringify(manifest, null, 1) + '\n');
console.log('done');
