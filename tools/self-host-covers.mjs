// Self-hosts the article cover photographs that are still hot-linked from Wikimedia Commons.
// One-off tool, resumable, one request at a time (Commons asks for that). Needs ffmpeg with libwebp.
//
//   node tools/self-host-covers.mjs            # every Commons cover that has no local copy yet
//   node tools/self-host-covers.mjs slug ...   # only these articles
//   node tools/self-host-covers.mjs --force    # redo existing ones too
//   node tools/self-host-covers.mjs --reencode # rebuild the image files of finished covers from the cached sources, no network
//
// Reads    content/posts.json, content/covers.json (author, licence, size, thumbnail address of each file)
// Downloads the largest standard Commons thumbnail we need (1280 px, 1920 px for full-bleed heroes) into .cache/covers/
// Writes   static/img/covers/<slug>-<width>.avif   same widths; about half the bytes of the WebP at the same look (libaom, crf 37)
//          static/img/covers/<slug>-<width>.webp   widths 480, 800, 1280 (and 1920 for animals, birds, insects), never above the original; fallback for browsers without AVIF
//          static/img/covers/<slug>-og.jpg          1200x630 crop for og:image / twitter:image
//          content/local-covers.json                slug -> { w, h, ratio, widths, og }   (read by cover() in src/lib/data.mjs)
import net from 'node:net';
import dns from 'node:dns';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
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
mkdirSync(OUT, { recursive: true });

const args = process.argv.slice(2);
const force = args.includes('--force');
const reencode = args.includes('--reencode');
const only = new Set(args.filter((a) => !a.startsWith('--')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const posts = JSON.parse(readFileSync(join(ROOT, 'content', 'posts.json'), 'utf8'));
const covers = JSON.parse(readFileSync(join(ROOT, 'content', 'covers.json'), 'utf8'));
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};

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
      const wait = r.status === 429 ? (Number(r.headers.get('retry-after')) || 30 * (i + 1)) : 8 * (i + 1);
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

const todo = posts.filter((p) => {
  if (only.size && !only.has(p.slug)) return false;
  const name = commonsName(p.cover);
  const meta = name && covers[name];
  if (!meta || meta.missing || !meta.w) return false;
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

async function one(p) {
  const name = commonsName(p.cover);
  const meta = covers[name];
  const wantHero = ['animals', 'birds', 'insects', 'invertebrates'].includes(p.category);
  const need = wantHero && meta.w >= 1920 ? 1920 : 1280;
  const std = [1920, 1280, 960, 500, 330].find((s) => s <= need && s <= meta.w);
  const url = std && meta.thumb ? meta.thumb.replace('{w}', std) : meta.original;
  const src = join(CACHE, `${p.slug}.src`);
  if (!existsSync(src) || statSync(src).size < 2000 || force) {
    if (!(await download(url, src))) { console.log(`FAILED ${p.slug} ${url}`); failed.push(p.slug); return; }
  }
  try {
    const probe = (await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src])).trim().split(',').map(Number);
    const [w, h] = probe;
    const widths = [480, 800, 1280, 1920].filter((x) => x <= w);
    if (!widths.length) widths.push(w);
    await encode(src, p.slug, widths);
    manifest[p.slug] = { w, h, ratio: Math.round((w / h) * 10000) / 10000, widths, og: true, avif: true };
    done++;
    if (done % 5 === 0) { save(); console.log(`${done}/${todo.length} (${p.slug})`); }
  } catch (e) {
    console.log(`CONVERT FAILED ${p.slug}: ${e.message}`);
    failed.push(p.slug);
  }
}

// two requests at a time, a short pause between them
async function worker() {
  while (started < todo.length) {
    const p = todo[started++];
    try { await one(p); } catch (e) { console.log(`ERROR ${p.slug}: ${e.message}`); failed.push(p.slug); }
    await sleep(800);
  }
}
await Promise.all([worker(), worker()]);
save();
console.log(`done: ${done} self-hosted, ${failed.length} failed`, failed.slice(0, 40).join(' '));
