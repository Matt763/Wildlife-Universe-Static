// Self-hosts the article cover photographs that are still hot-linked from Wikimedia Commons.
// One-off tool, resumable, one request at a time (Commons asks for that). Needs ffmpeg with libwebp.
//
//   node tools/self-host-covers.mjs            # every Commons cover that has no local copy yet
//   node tools/self-host-covers.mjs slug ...   # only these articles
//   node tools/self-host-covers.mjs --force    # redo existing ones too
//   node tools/self-host-covers.mjs --reencode # rebuild the image files of finished covers from the cached sources, no network
//   node tools/self-host-covers.mjs --upgrade  # fetch again only the covers that are stored smaller than their photograph allows
//                                              # (one at a time, 5 s apart: --pause=8000 for longer; stops when Commons answers 429)
//
// Reads    content/posts.json, content/covers.json (author, licence, size, thumbnail address of each file)
//          content/cover-crops.json (optional): slug -> { top, bottom, left, right }, the fractions of a photograph to cut away before it is
//          stored, for a file that carries a label band or a border. The cut is made once, on the downloaded file in .cache/covers/.
// Downloads the largest standard Commons thumbnail we need (1280 px, 1920 px for full-bleed heroes) into .cache/covers/;
// a photograph that is smaller than that is downloaded as the original file, so none of its detail is thrown away
// Writes   static/img/covers/<slug>-<width>.avif   same widths; about half the bytes of the WebP at the same look (libaom, crf 37)
//          static/img/covers/<slug>-<width>.webp   widths 480, 800, 1280 (and 1920 for animals, birds, insects, invertebrates, posts), never above the original,
//                                                   plus the photograph's own width when it lies between two steps; fallback for browsers without AVIF
//          static/img/covers/<slug>-og.jpg          1200x630 crop for og:image / twitter:image
//          content/local-covers.json                slug -> { w, h, ratio, widths, og }   (read by cover() in src/lib/data.mjs)
import net from 'node:net';
import dns from 'node:dns';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, rmSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

net.setDefaultAutoSelectFamily(false);
dns.setDefaultResultOrder('ipv4first');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'StaticSiteBuilder/1.0 (static website build; low volume)';
const CACHE = join(ROOT, '.cache', 'covers');
const OUT = join(ROOT, 'static', 'img', 'covers');
const MANIFEST = join(ROOT, 'content', 'local-covers.json');
mkdirSync(CACHE, { recursive: true });
const CROPS = existsSync(join(ROOT, 'content', 'cover-crops.json')) ? JSON.parse(readFileSync(join(ROOT, 'content', 'cover-crops.json'), 'utf8')) : {};
mkdirSync(OUT, { recursive: true });

const args = process.argv.slice(2);
const force = args.includes('--force');
const reencode = args.includes('--reencode');
const upgrade = args.includes('--upgrade');
const only = new Set(args.filter((a) => !a.startsWith('--')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const posts = JSON.parse(readFileSync(join(ROOT, 'content', 'posts.json'), 'utf8'));
const covers = JSON.parse(readFileSync(join(ROOT, 'content', 'covers.json'), 'utf8'));
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
const STORIES = join(ROOT, 'content', 'story-covers.json');
const stories = existsSync(STORIES) ? JSON.parse(readFileSync(STORIES, 'utf8')) : {};

const commonsName = (url) => {
  const u = new URL(url);
  if (u.hostname !== 'upload.wikimedia.org') return null;
  const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const i = parts.indexOf('thumb');
  return i >= 0 ? parts[parts.length - 2] : parts[parts.length - 1];
};

const run = (cmd, a) => new Promise((resolve, reject) => {
  const p = spawn(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (err += d));
  p.on('close', (c) => (c === 0 ? resolve(out) : reject(new Error(`${cmd} exit ${c}: ${err.slice(-300)}`))));
});

let limited = 0, stop = false;   // answers of "429 too many requests" so far; set when the run should end early
async function download(url, file) {
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(90000) });
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 2000) throw new Error('too small');
        writeFileSync(file, buf);
        return true;
      }
      if (r.status === 429) {
        const ask = Number(r.headers.get('retry-after')) || 30 * (i + 1);
        if (ask > 120 || ++limited >= 3) { console.log(`  HTTP 429 (retry after ${ask}s): Commons is limiting requests, stopping; run again later`); stop = true; return false; }
        console.log(`  HTTP 429, waiting ${ask}s`);
        await sleep(ask * 1000);
        continue;
      }
      const wait = 8 * (i + 1);
      console.log(`  HTTP ${r.status}, waiting ${wait}s`);
      if (r.status === 404 || r.status === 400) return false;
      await sleep(wait * 1000);
    } catch (e) {
      console.log(`  ${e.cause?.code || e.message}, retrying`);
      await sleep(10000 * (i + 1));
    }
  }
  return false;
}

if (reencode) {
  let n = 0;
  for (const [slug, m] of Object.entries(manifest)) {
    if (only.size && !only.has(slug)) continue;
    if (m.avif && m.ogq7 && !force) continue;
    const cached = join(CACHE, `${slug}.src`);
    const have = existsSync(cached) && statSync(cached).size > 2000;
    // no cached original (the first self-hosted cover): AVIF from its largest WebP, WebP files stay as they are
    const src = have ? cached : join(OUT, `${slug}-${m.widths[m.widths.length - 1]}.webp`);
    if (!existsSync(src)) { console.log(`skip ${slug}: no source`); continue; }
    await encode(src, slug, m.widths, { webp: have, og: have });
    m.avif = true;
    m.ogq7 = true;
    if (++n % 10 === 0) { writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n'); console.log(`re-encoded ${n}`); }
  }
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');
  console.log(`re-encoded ${n} covers`);
  process.exit(0);
}

// What to fetch for a cover: the standard Commons thumbnail of the width the page needs or, when the photograph is smaller than that,
// the original file (JPEG and PNG only: an SVG or a TIFF is always taken as a thumbnail).
const HERO = ['animals', 'birds', 'insects', 'invertebrates', 'posts'];
function plan(p, meta) {
  const need = HERO.includes(p.category) ? 1920 : 1280;
  const std = [1920, 1280, 960, 500, 330].find((s) => s <= need && s <= meta.w);
  const raster = /\.(jpe?g|png)$/i.test(commonsName(p.cover) || '');
  const whole = raster && meta.original && meta.w < need && meta.w > (std || 0) * 1.12;   // worth more than the next thumbnail down
  return { url: whole || !std || !meta.thumb ? meta.original : meta.thumb.replace('{w}', std), width: whole ? meta.w : (std || meta.w) };
}
// 480, 800, 1280, 1920 up to the photograph's width, and that width itself when it is clearly above the last step
const widthsFor = (w) => {
  const list = [480, 800, 1280, 1920].filter((x) => x <= w);
  if (!list.length || w > list[list.length - 1] * 1.12) list.push(w);
  return list;
};

const todo = posts.filter((p) => {
  if (only.size && !only.has(p.slug)) return false;
  const name = commonsName(p.cover);
  const meta = name && covers[name];
  if (!meta || meta.missing || !meta.w) return false;
  if (upgrade) return manifest[p.slug]?.w > 0 && !(p.category === 'posts' && stories[p.slug]?.widths?.length) && plan(p, meta).width > manifest[p.slug].w * 1.12;   // a story post shows its own photograph (tools/story-covers.py)
  if (!force && manifest[p.slug]?.og && manifest[p.slug]?.widths?.length) return false;
  if (!force && manifest[p.slug]?.widths?.length && !only.size) return false;
  return true;
});
console.log(`${todo.length} covers to self-host`);

// pages whose hero shows the photograph itself come first (plants: glass card, insects: full-bleed), then newest first
const rank = (p) => (p.category === 'plants' || p.category === 'insects' || p.category === 'invertebrates' ? 0 : p.category === 'animals' ? 1 : 2);
todo.sort((x, y) => rank(x) - rank(y) || String(y.published).localeCompare(String(x.published)));

let done = 0, started = 0;
const failed = [];
const save = () => writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');

// WebP (fallback) and AVIF (preferred) for each width; the share image is cut from the same source
async function encode(src, slug, widths, { webp = true, og = true } = {}) {
  // 1200x630 share image: crop around the upper third, where the subject usually is in portrait photographs (q 7: link previews do not need more)
  if (og) await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', 'scale=1200:630:force_original_aspect_ratio=increase:flags=lanczos,crop=1200:630:(iw-1200)/2:(ih-630)*0.3', '-q:v', '7', '-frames:v', '1', join(OUT, `${slug}-og.jpg`)]);
  await Promise.all(widths.flatMap((x) => [
    webp && run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', `scale=${x}:-2:flags=lanczos`, '-c:v', 'libwebp', '-quality', x >= 1280 ? '70' : '74', '-compression_level', '6', join(OUT, `${slug}-${x}.webp`)]),
    run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', `scale=${x}:-2:flags=lanczos`, '-c:v', 'libaom-av1', '-crf', '37', '-b:v', '0', '-cpu-used', '6', '-row-mt', '1', '-tiles', '2x2', '-still-picture', '1', join(OUT, `${slug}-${x}.avif`)]),
  ].filter(Boolean)));
}

// Cuts the listed edges off a freshly downloaded photograph (a label band, a border) and keeps the result as the cached source.
async function cropSource(src, { top = 0, bottom = 0, left = 0, right = 0 }) {
  const [w, h] = (await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src])).trim().split(',').map(Number);
  const x = Math.round(w * left), y = Math.round(h * top);
  const cw = Math.round(w * (1 - left - right)), ch = Math.round(h * (1 - top - bottom));
  if (!(cw > 100 && ch > 100)) throw new Error('crop leaves nothing');
  const tmp = `${src}.crop.jpg`;
  await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', `crop=${cw}:${ch}:${x}:${y}`, '-frames:v', '1', '-q:v', '1', '-pix_fmt', 'yuvj444p', tmp]);
  renameSync(tmp, src);
}

async function one(p) {
  const name = commonsName(p.cover);
  const meta = covers[name];
  const { url } = plan(p, meta);
  const src = join(CACHE, `${p.slug}.src`);
  if (!existsSync(src) || statSync(src).size < 2000 || force || upgrade) {
    if (!(await download(url, src))) { console.log(`FAILED ${p.slug} ${url}`); failed.push(p.slug); return; }
    if (CROPS[p.slug]) await cropSource(src, CROPS[p.slug]);
  }
  try {
    const probe = (await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src])).trim().split(',').map(Number);
    const [w, h] = probe;
    const widths = widthsFor(w);
    const before = manifest[p.slug]?.widths || [];
    await encode(src, p.slug, widths);
    for (const x of before) if (!widths.includes(x)) for (const ext of ['webp', 'avif']) rmSync(join(OUT, `${p.slug}-${x}.${ext}`), { force: true });   // a width the cover no longer has
    manifest[p.slug] = { w, h, ratio: Math.round((w / h) * 10000) / 10000, widths, og: true, avif: true, ogq7: true };
    done++;
    save();
    if (done % 5 === 0) console.log(`${done}/${todo.length} (${p.slug})`);
  } catch (e) {
    console.log(`CONVERT FAILED ${p.slug}: ${e.message}`);
    failed.push(p.slug);
  }
}

// two requests at a time, a short pause between them; an upgrade run fetches original files, which Commons limits much harder
// than thumbnails, so it goes one at a time with a long pause
const pause = Number((args.find((a) => a.startsWith('--pause=')) || '').slice(8)) || (upgrade ? 5000 : 800);
async function worker() {
  while (started < todo.length && !stop) {
    const p = todo[started++];
    try { await one(p); } catch (e) { console.log(`ERROR ${p.slug}: ${e.message}`); failed.push(p.slug); }
    await sleep(pause);
  }
}
await Promise.all(upgrade ? [worker()] : [worker(), worker()]);
save();
console.log(`done: ${done} self-hosted, ${failed.length} failed`, failed.slice(0, 40).join(' '));
