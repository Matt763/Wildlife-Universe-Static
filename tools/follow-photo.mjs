// The photograph behind the home page's "Follow along" section.
// One 8K-class wildlife photograph from Wikimedia Commons, cropped once for wide screens and once for phones,
// encoded at responsive sizes (the widest file is a true 7680 px), with its credit.
//
// One-off tool, not part of the site build. Its output is committed.
//   node tools/follow-photo.mjs          download the source once into .cache/follow/ (33 MB), write static/img/follow/*,
//                                        content/images.json ("follow") and content/photo-credits.json ("follow")
//   node tools/follow-photo.mjs --small  only the sizes up to 2560 px (quick, for trying another crop)
// Needs ffmpeg with libaom-av1 and libwebp. To change the photograph, replace PHOTO below (file name, SHA-1, credit, crops).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import dns from 'node:dns';
import net from 'node:net';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, '.cache', 'follow');
const OUT = join(ROOT, 'static', 'img', 'follow');
const UA = 'StaticSiteBuilder/1.0 (static website build; low volume)';
// as in tools/self-host-covers.mjs: on a slow line Node gives up on IPv4 after 250 ms and then fails on IPv6
net.setDefaultAutoSelectFamily(false);
dns.setDefaultResultOrder('ipv4first');

// Licence, author and size were read from the Commons API on 2026-12-22.
const PHOTO = {
  file: '065 Mountain gorilla looking around at Bwindi Impenetrable Forest National Park Photo by Giles Laurent.jpg',
  url: 'https://upload.wikimedia.org/wikipedia/commons/3/3c/065_Mountain_gorilla_looking_around_at_Bwindi_Impenetrable_Forest_National_Park_Photo_by_Giles_Laurent.jpg',
  sha1: '0439c77b2337ef0ce88ce3fabe2ef7fbcd039c9c',
  size: [8430, 5620],
  credit: {
    artist: 'Giles Laurent',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    page: 'https://commons.wikimedia.org/wiki/File:065_Mountain_gorilla_looking_around_at_Bwindi_Impenetrable_Forest_National_Park_Photo_by_Giles_Laurent.jpg',
    note: 'cropped',
  },
  caption: 'Mountain gorilla in Bwindi Impenetrable Forest, Uganda',
  // Crops are fractions of the source. In the source the face runs from 0.37 to 0.80 across and from 0.22 to 0.80 down.
  // wide: the left 92% at 2:1, which leaves the left side free for the panels. `clear` is how far across this crop they may reach:
  //       the coat begins at 0.40 and the nose at 0.49, so 0.42 is the edge of the coat (src/styles/04e-follow.css reads it as --fk
  //       and the 2:1 ratio as --fa).
  wide: { x: 0, w: 0.92, y: 0.185, ratio: 2, clear: 0.42 },
  // tall: the face alone, a little wider than high, for phones held upright
  tall: { x: 0.31, w: 0.56, y: 0.12, h: 0.8 },
};

const WIDE = { avif: [1280, 1920, 2560, 3840, 5120, 7680], webp: [1280, 1920, 2560] };
const TALL = { avif: [720, 1080, 1440, 2160], webp: [720, 1080] };
const small = process.argv.includes('--small');

function run(args, input) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 29 });
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
}
// Finer than the site's usual settings (crf 35, WebP 70 in tools/build-images.mjs): this picture is shown for its detail, and at crf 35
// the skin around the eyes goes smooth. Compared by eye against the source at 2560 px: crf 26 keeps it, at about twice the bytes.
const AVIF = ['-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '26', '-b:v', '0', '-cpu-used', '5', '-row-mt', '1', '-pix_fmt', 'yuv420p'];
const WEBP = ['-c:v', 'libwebp', '-quality', '80', '-compression_level', '6'];

async function source() {
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, 'source.jpg');
  if (!existsSync(file)) {
    console.log('downloading', PHOTO.file);
    const r = await fetch(PHOTO.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(600000) });
    if (!r.ok) throw new Error(`download failed: HTTP ${r.status}${r.headers.get('retry-after') ? `, retry after ${r.headers.get('retry-after')} s` : ''}`);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  const sha1 = createHash('sha1').update(readFileSync(file)).digest('hex');
  if (sha1 !== PHOTO.sha1) { rmSync(file); throw new Error(`the downloaded file is not the photograph recorded here (SHA-1 ${sha1}); it was removed`); }
  return file;
}

// crop box in source pixels, even numbers
function box(c) {
  const [W, H] = PHOTO.size;
  const w = Math.round(W * c.w) & ~1;
  const h = (c.ratio ? Math.round(w / c.ratio) : Math.round(H * c.h)) & ~1;
  const x = Math.round(W * c.x) & ~1, y = Math.round(H * c.y) & ~1;
  if (x + w > W || y + h > H) throw new Error(`crop ${JSON.stringify(c)} leaves the photograph`);
  return { x, y, w, h };
}

function build(file, name, c, sizes) {
  const b = box(c);
  // decoded once to plain RGB, so the colour range of the JPEG cannot leak into the encoders
  const rgb = run(['-i', file, '-vf', `crop=${b.w}:${b.h}:${b.x}:${b.y}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
  const made = { avif: [], webp: [] };
  for (const [ext, codec] of [['avif', AVIF], ['webp', WEBP]]) {
    for (const w of sizes[ext]) {
      if (w > b.w || (small && w > 2560)) continue;
      const h = Math.round((w * b.h) / b.w) & ~1;
      const out = join(OUT, `${name}-${w}.${ext}`);
      run(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${b.w}x${b.h}`, '-i', 'pipe:0', '-vf', `scale=${w}:${h}:flags=lanczos`, '-frames:v', '1', ...codec, out], rgb);
      made[ext].push(w);
      console.log(`${name}-${w}.${ext}`.padEnd(22), `${w}x${h}`.padEnd(11), `${(statSync(out).size / 1024).toFixed(0)} KB`);
    }
  }
  return { w: b.w, h: b.h, ...made };
}

const file = await source();
mkdirSync(OUT, { recursive: true });
const wide = build(file, 'wide', PHOTO.wide, WIDE);
const tall = build(file, 'tall', PHOTO.tall, TALL);

if (small) console.log('--small: the records in content/ were left as they are');
else {
  const read = (f) => JSON.parse(readFileSync(join(ROOT, 'content', f), 'utf8'));
  const images = read('images.json');
  images.follow = { caption: PHOTO.caption, clear: PHOTO.wide.clear, wide, tall };
  writeFileSync(join(ROOT, 'content', 'images.json'), JSON.stringify(images, null, 1) + '\n');
  const credits = read('photo-credits.json');
  credits.follow = { artist: PHOTO.credit.artist, license: PHOTO.credit.license, licenseUrl: PHOTO.credit.licenseUrl, page: PHOTO.credit.page, title: PHOTO.file, note: PHOTO.credit.note };
  writeFileSync(join(ROOT, 'content', 'photo-credits.json'), JSON.stringify(credits, null, 1) + '\n');
  console.log('recorded in content/images.json and content/photo-credits.json');
}
