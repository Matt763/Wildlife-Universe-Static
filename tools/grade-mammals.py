#!/usr/bin/env python3
"""Grade each mammal cut-out toward the habitat photograph it will stand in front of, and write the web files.

Second step after tools/cutout-articles.py mammals (which saves lossless masters in .cache/masters/mammals/).
No model runs here, so it is quick and can be repeated whenever a plate or the grade changes:

    .venv/bin/python tools/grade-mammals.py [--group mammals|reptiles|amphibians] [--only slug,slug]

What a compositor does to make a subject belong to its background, in the same order:
  1. colour balance: nudge the animal's white balance toward the plate's ambient light (half way, clipped)
  2. atmosphere: lift the blacks a little toward the plate's haze colour (more in a misty forest than on a savanna)
  3. light wrap: a few pixels of the plate's light blended into the animal's edge pixels
  4. where the photo frame cut the animal, dissolve it toward that edge
  5. unsharp mask on colour only, then WebP with alpha_quality 100
The contact shadow is drawn by the page's CSS. The plate is chosen by the same hash the page uses.
"""
import argparse, json, sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutout_lib import hex2rgb, lum, save_sizes, sharpen, detect_cut_sides, fade_cut_sides  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MAX_H = 1500
# the photo shows a reflection under the animal: keep only the top part of the master (fraction of its height)
MANUAL_CROP = {'eurasian-badger': 0.785}
SINGULAR = {'mammals': 'mammal', 'reptiles': 'reptile', 'amphibians': 'amphibian'}


def plate_index(slug, n):
    a = 7
    for ch in slug:
        a = (a * 31 + ord(ch)) & 0xFFFFFFFF
    return a % n


def grade(rgba, amb, haze, wrap=0.16):
    a = np.asarray(rgba, dtype=np.float64) / 255
    rgb, al = a[..., :3], a[..., 3]
    w = al > 0.9
    sub = rgb[w].mean(0) if w.any() else rgb.reshape(-1, 3).mean(0)
    A = np.array(amb)
    ga = A / max(lum(A), 1e-3)
    gs = sub / max(lum(sub), 1e-3)
    gain = np.clip((ga / np.maximum(gs, 1e-3)) ** 0.5, 0.9, 1.1)
    out = np.clip(rgb * gain, 0, 1)
    out = out * (1 - haze) + A * haze
    inside = ndi.distance_transform_edt(al > 0.5)
    k = (np.exp(-inside / 2.6) * wrap * (al > 0.02))[..., None]
    out = out * (1 - k) + np.clip(A * 1.25, 0, 1) * k
    sides = detect_cut_sides(al)
    if any(sides):   # the photo frame cut the animal here (legs at the bottom, say): dissolve instead of a straight line
        al = fade_cut_sides(al, sides, 0.06)
    res = np.dstack([np.clip(out, 0, 1), al])
    return Image.fromarray((res * 255 + 0.5).astype(np.uint8), 'RGBA')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--group', default='mammals', choices=sorted(SINGULAR))
    a = ap.parse_args()
    one = SINGULAR[a.group]
    cuts_f = ROOT / 'content' / f'{one}-cutouts.json'
    cuts = json.load(open(cuts_f))
    hab = json.load(open(ROOT / 'content' / f'{one}-habitats.json'))['species']
    plates = json.load(open(ROOT / 'content' / 'habitats.json'))
    outdir = ROOT / 'static' / 'img' / 'cutouts' / a.group
    outdir.mkdir(parents=True, exist_ok=True)
    only = set(filter(None, a.only.split(',')))
    for slug, c in cuts.items():
        if not c.get('ok') or (only and slug not in only):
            continue
        pm = ROOT / '.cache' / 'masters' / a.group / f'{slug}.png'
        h = plates.get(hab.get(slug, ''), {})
        pl = h.get('plates') or []
        if not pm.exists() or not pl:
            print(f'skip {slug}: {"no master" if not pm.exists() else "no plate for " + str(hab.get(slug))}')
            continue
        plate = pl[plate_index(slug, len(pl))]
        im = Image.open(pm).convert('RGBA')
        if a.group == 'mammals' and slug in MANUAL_CROP:
            im = im.crop((0, 0, im.width, round(im.height * MANUAL_CROP[slug])))
        if im.height > MAX_H:
            im = im.resize((round(im.width * MAX_H / im.height), MAX_H), Image.LANCZOS)
        im = grade(im, hex2rgb(plate['ambient']), plate.get('haze', 0.05))
        sizes, ws = save_sizes(im, slug, outdir)
        c.update({'ratio': round(im.width / im.height, 3), 'heights': sizes, 'widths': ws, 'habitat': hab.get(slug)})
        print(f'ok   {slug} {im.width}x{im.height} -> {plate["id"]}', flush=True)
    cuts_f.write_text(json.dumps(cuts, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    sys.exit(main())
