// Makes the book cover pictures for the home page Books shelf: media-src/books/<key>.jpg -> static/img/books/<key>-{480,800}.webp.
// Portrait 2:3, cropped around a focus point (fx, fy as fractions). Needs ffmpeg. Run only when a cover photo changes.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FOCUS = { mammals: [0.3, 0.5], snakes: [0.72, 0.5], reptiles: [0.45, 0.5], amphibians: [0.5, 0.5], birds: [0.5, 0.5], fish: [0.22, 0.5], plants: [0.6, 0.5], arthropods: [0.5, 0.5], insects: [0.5, 0.5], invertebrates: [0.8, 0.5] };
mkdirSync(join(ROOT, 'static', 'img', 'books'), { recursive: true });
for (const [key, [fx, fy]] of Object.entries(FOCUS)) {
  for (const w of [480, 800]) {
    const h = Math.round(w * 1.5);
    const vf = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}:'min(max(0,(iw-${w})*${fx}),iw-${w})':'min(max(0,(ih-${h})*${fy}),ih-${h})'`;
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', join(ROOT, 'media-src', 'books', `${key}.jpg`), '-vf', vf, '-frames:v', '1', '-c:v', 'libwebp', '-quality', w === 480 ? '78' : '80', join(ROOT, 'static', 'img', 'books', `${key}-${w}.webp`)], { encoding: 'utf8' });
    if (r.status !== 0) { console.error(key, w, r.stderr); process.exit(1); }
  }
  console.log('ok', key);
}
