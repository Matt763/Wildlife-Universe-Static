// Makes the 1200x630 JPEG share image (og:image, twitter:image) for every self-hosted story cover.
// Social crawlers read JPEG everywhere; WebP and AVIF are not safe for link previews.
//   node tools/story-og.mjs [--force]      needs ffmpeg
import { readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'static', 'img', 'stories');
const force = process.argv.includes('--force');
let made = 0;
for (const f of readdirSync(DIR)) {
  const m = /^(.+)-1920\.webp$/.exec(f);
  if (!m) continue;
  const out = join(DIR, `${m[1]}-og.jpg`);
  if (existsSync(out) && !force) continue;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(DIR, f), '-vf', 'scale=1200:630:force_original_aspect_ratio=increase:flags=lanczos,crop=1200:630:(iw-1200)/2:(ih-630)*0.4', '-q:v', '7', '-frames:v', '1', out]);
  made++;
}
console.log(`${made} share images written`);
