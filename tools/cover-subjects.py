#!/usr/bin/env python3
"""Find where the animal (or plant) stands in every cover photograph, so a hero can keep it in view on any screen.

One-off tool (not part of the site build). Needs the venv with rembg (see README); the small u2netp model is enough
for a box and takes about a tenth of a second per photograph.

    .venv/bin/python tools/cover-subjects.py                 # every cover and story photograph that has no entry yet
    .venv/bin/python tools/cover-subjects.py --force         # measure all of them again
    .venv/bin/python tools/cover-subjects.py tiger kakapo    # only these slugs (always measured again)
    .venv/bin/python tools/cover-subjects.py --sheet DIR     # also write contact sheets with the boxes drawn, to check by eye

Reads   static/img/covers/<slug>-<width>.webp, static/img/stories/<slug>-<width>.webp
Writes  content/cover-subjects.json   "covers/<slug>" | "stories/<slug>" -> { box, core, area, ok }

  box   [x0, y0, x1, y1]  everything the model calls subject, as fractions of the photograph
  core  [x0, y0, x1, y1]  the box that holds the bulk of the subject: thin ends (a tail, a branch, an antler tip) are left out,
                          so a hero may let those run off the screen but never the body or the head
  area  share of the photograph the subject covers
  ok    false when there is no clear subject (a landscape, a crowd, a photograph that is all subject): the hero then
        shows the photograph the plain way, filling the frame from its middle
  by    "hand" marks a box somebody set after looking at the photograph, where the model finds nothing to hold on to
        (a shark on pale sand, one tree on a plain, a waterfall in a canyon). Such an entry has only `box` and `by`;
        the hero keeps that box in view, and this tool never measures the photograph again, not even with --force.
        To let the tool decide again, delete the entry.
  whole true, on a hand-set entry only: the whole box must fit the clear part of the screen. Without it a hero shows an animal
        from its top and lets the lower part of a tall one go under the text, which is wrong when the head is at the foot of
        the box (a jellyfish swimming down).
"""
import argparse, json, re, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'content' / 'cover-subjects.json'
DIRS = {'covers': ROOT / 'static' / 'img' / 'covers', 'stories': ROOT / 'static' / 'img' / 'stories'}
NAME = re.compile(r'^(?P<slug>.+)-(?P<w>\d+)\.webp$')


def families():
    """(key, path of the file nearest 800 px wide) for every photograph."""
    out = {}
    for group, d in DIRS.items():
        if not d.is_dir():
            continue
        by = {}
        for f in d.iterdir():
            m = NAME.match(f.name)
            if m:
                by.setdefault(m['slug'], []).append((int(m['w']), f))
        for slug, files in by.items():
            out[f'{group}/{slug}'] = min(files, key=lambda t: (abs(t[0] - 800), t[0]))[1]
    return out


def spread(weights, lo, hi):
    """Positions (fractions) below which lo and hi of the mass lie."""
    c = np.cumsum(weights)
    if c[-1] <= 0:
        return 0.0, 1.0
    c = c / c[-1]
    n = len(weights)
    return float(np.searchsorted(c, lo) / n), float(min(n, np.searchsorted(c, hi) + 1) / n)


def measure(path, session, remove, label):
    im = Image.open(path).convert('RGB')
    m = np.asarray(remove(im, session=session, only_mask=True, post_process_mask=False)).astype(np.float32) / 255
    b = m > 0.5
    if not b.any():
        return {'ok': False, 'area': 0.0}
    # keep the largest blob and any blob at least a fifth of its size: stray specks do not move the box
    lab, n = label(b)
    if n > 1:
        sizes = np.bincount(lab.ravel())[1:]
        keep = np.flatnonzero(sizes >= sizes.max() * 0.2) + 1
        b = np.isin(lab, keep)
    h, w = b.shape
    ys, xs = np.where(b)
    box = [xs.min() / w, ys.min() / h, (xs.max() + 1) / w, (ys.max() + 1) / h]
    mass = m * b
    x0, x1 = spread(mass.sum(axis=0), 0.04, 0.96)
    y0, y1 = spread(mass.sum(axis=1), 0.03, 0.97)
    core = [max(box[0], x0), max(box[1], y0), min(box[2], x1), min(box[3], y1)]
    area = float(b.mean())
    bw, bh = box[2] - box[0], box[3] - box[1]
    # no clear subject: next to nothing found, or the "subject" is the whole photograph
    ok = 0.012 <= area <= 0.8 and not (bw > 0.97 and bh > 0.97) and (core[2] - core[0]) > 0.04 and (core[3] - core[1]) > 0.04
    r = lambda v: [round(float(x), 3) for x in v]
    return {'box': r(box), 'core': r(core), 'area': round(area, 3), 'ok': bool(ok)}


def sheets(data, fams, outdir, cols=9, tile=200):
    outdir.mkdir(parents=True, exist_ok=True)
    keys = sorted(k for k in data if k in fams)
    per = cols * 6
    for n in range(0, len(keys), per):
        part = keys[n:n + per]
        rows = (len(part) + cols - 1) // cols
        sheet = Image.new('RGB', (cols * tile, rows * tile), '#222')
        for i, k in enumerate(part):
            im = Image.open(fams[k]).convert('RGB')
            im.thumbnail((tile - 6, tile - 22))
            d = ImageDraw.Draw(im)
            e = data[k]
            if e.get('box'):
                W, H = im.size
                hand = e.get('by') == 'hand'
                bx = e['box']; cx = e.get('core', bx)
                rect = lambda v: [v[0] * W, v[1] * H, max(v[0] * W + 1, v[2] * W - 1), max(v[1] * H + 1, v[3] * H - 1)]
                d.rectangle(rect(bx), outline='#ff4040', width=1)
                d.rectangle(rect(cx), outline='#40a0ff' if hand else '#30ff60' if e.get('ok') else '#ffd000', width=2)   # blue: set by hand
            x, y = (i % cols) * tile + 3, (i // cols) * tile + 3
            sheet.paste(im, (x, y))
            ImageDraw.Draw(sheet).text((x, y + tile - 20), k.split('/', 1)[1][:30] + ('' if e.get('ok') or e.get('by') == 'hand' else ' ✗'), fill='#fff' if e.get('ok') or e.get('by') == 'hand' else '#ffd000')
        sheet.save(outdir / f'subjects-{n // per + 1:02d}.jpg', quality=82)
        print('sheet', outdir / f'subjects-{n // per + 1:02d}.jpg', part[0], '…', part[-1])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('slugs', nargs='*')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--sheet', default='')
    ap.add_argument('--model', default='u2netp')
    a = ap.parse_args()

    fams = families()
    data = json.loads(OUT.read_text()) if OUT.exists() else {}
    by_hand = {k for k, v in data.items() if v.get('by') == 'hand'}
    want = [k for k in sorted(fams) if k not in by_hand and (k.split('/', 1)[1] in a.slugs if a.slugs else (a.force or k not in data))]
    if want:
        from rembg import new_session, remove
        from scipy.ndimage import label
        session = new_session(a.model)
        for i, k in enumerate(want, 1):
            data[k] = measure(fams[k], session, remove, label)
            if i % 100 == 0:
                print(f'{i}/{len(want)}', file=sys.stderr)
    for k in [k for k in data if k not in fams]:
        del data[k]          # the photograph is gone
    OUT.write_text('{\n' + ',\n'.join(f'{json.dumps(k)}: {json.dumps(v)}' for k, v in sorted(data.items())) + '\n}\n')   # one photograph per line
    oks = sum(1 for v in data.values() if v.get('ok'))
    print(f'{len(want)} measured, {len(data)} in {OUT.relative_to(ROOT)}, {oks} with a clear subject, {len(by_hand)} set by hand, {len(data) - oks - len(by_hand)} without')
    if a.sheet:
        sheets(data, fams, Path(a.sheet))


if __name__ == '__main__':
    main()
