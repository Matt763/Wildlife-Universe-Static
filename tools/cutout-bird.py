#!/usr/bin/env python3
"""Cut a bird out of a photo and write transparent WebP files for the Birds hero.

One-off tool, not part of the site build. Output is committed (static/img/cutouts/).

    python3 -m venv .venv && .venv/bin/pip install "rembg[cpu]" pillow numpy
    .venv/bin/python tools/cutout-bird.py media-src/kingfisher.jpg --name kingfisher \\
        --model birefnet-general --also u2netp --crop 320,1100,4200,4000 \\
        --clear-white "1235,1078,1285,1112;1175,1168,1215,1198"

Steps, each one a known best practice for fine edges such as feathers:
  1. crop to the bird before segmenting, so it fills the model's 1024 px input
  2. BiRefNet makes the rough mask (better than U2Net on fine detail); a second, simpler
     model is added with --also because BiRefNet leaves out a thin perch under the bird
  3. a narrow unknown band around the contour is refined by closed-form alpha matting,
     which recovers semi-transparent feather tips instead of a hard stair-stepped edge
  4. foreground colours are re-estimated under the new alpha, so the pale background
     does not bleed into the edge pixels (the halo you see on a dark page)
  5. WebP with alpha_quality 100; RGB under invisible pixels is dropped for size
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))   # the script folder is not on the path in isolated mode
from cutout_lib import theme as make_theme, finish, sharpen  # noqa: E402

Image.MAX_IMAGE_PIXELS = None


def polygon_mask(size, polys, feather):
    """1.0 inside any polygon (given in 0..1 coordinates of the frame), soft edge."""
    w, h = size
    m = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(m)
    for poly in polys:
        d.polygon([(x * w, y * h) for x, y in poly], fill=255)
    if feather:
        m = m.filter(ImageFilter.GaussianBlur(feather))
    return np.asarray(m, dtype=np.float32) / 255.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('--name', required=True)
    ap.add_argument('--out', default='static/img/cutouts')
    ap.add_argument('--model', default='birefnet-general')
    ap.add_argument('--also', default='', help='second model whose mask is added (BiRefNet treats a thin perch as background)')
    ap.add_argument('--crop', default='320,1100,4200,4000', help='x0,y0,x1,y1 in source pixels')
    ap.add_argument('--master-h', type=int, default=1600)
    ap.add_argument('--heights', default='800,1200,1600')
    ap.add_argument('--erase', default='', help='JSON list of polygons (0..1 of the cropped frame) to remove')
    ap.add_argument('--band', type=int, default=9, help='half width in px of the matting band')
    ap.add_argument('--clear-white', default='', help='x0,y0,x1,y1;... boxes (master px) where leftover white background specks are made transparent')
    ap.add_argument('--preview', default='', help='write teal preview PNGs into this folder')
    ap.add_argument('--keep-master', action='store_true', help='also write the full-size PNG (inspection only, do not commit)')
    ap.add_argument('--tone', default='#103a40')
    ap.add_argument('--themed', action='store_true', help='derive the colour theme from the subject, blend it into the edges (light wrap), trim and sharpen')
    ap.add_argument('--fade-bottom', type=float, default=0.0, help='fraction of the height at the bottom that fades out (for subjects the frame cuts off)')
    a = ap.parse_args()

    from rembg import new_session, remove
    from pymatting import estimate_alpha_cf, estimate_foreground_ml

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    x0, y0, x1, y1 = [int(v) for v in a.crop.split(',')]
    src = Image.open(a.src).convert('RGB').crop((x0, y0, x1, y1))
    scale = a.master_h / src.height
    master = src.resize((round(src.width * scale), a.master_h), Image.LANCZOS)
    W, H = master.size
    print(f'master {W}x{H}', flush=True)

    # 2. rough mask
    session = new_session(a.model)
    rough = remove(master, session=session, only_mask=True, post_process_mask=False)
    rough = np.asarray(rough, dtype=np.float32) / 255.0
    if a.also:
        extra = remove(master, session=new_session(a.also), only_mask=True, post_process_mask=False)
        rough = np.maximum(rough, np.asarray(extra, dtype=np.float32) / 255.0)

    erase = json.loads(a.erase) if a.erase else []
    if erase:
        rough *= 1.0 - polygon_mask((W, H), erase, 0)

    # 3. trimap from the rough mask, then closed-form matting inside the band
    fg = ndi.binary_erosion(rough > 0.92, iterations=a.band)
    bg = ~ndi.binary_dilation(rough > 0.04, iterations=a.band)
    tri = np.full((H, W), 0.5, dtype=np.float64)
    tri[fg] = 1.0
    tri[bg] = 0.0
    img = np.asarray(master, dtype=np.float64) / 255.0
    print(f'unknown band: {int((tri == 0.5).sum())} px', flush=True)
    alpha = estimate_alpha_cf(img, tri, laplacian_kwargs={'epsilon': 1e-6}, cg_kwargs={'maxiter': 3000})
    alpha = np.clip(alpha, 0, 1)
    if erase:
        alpha *= 1.0 - polygon_mask((W, H), erase, 1.2)
    # background that shows through small gaps (between a foot and the belly) stays white: clear it
    for box in [b for b in a.clear_white.split(';') if b]:
        bx0, by0, bx1, by1 = [int(v) for v in box.split(',')]
        sub = img[by0:by1, bx0:bx1]
        white = (sub.min(axis=2) > 0.62) & ((sub.max(axis=2) - sub.min(axis=2)) < 0.24)
        white = ndi.binary_dilation(white, iterations=2)
        alpha[by0:by1, bx0:bx1][white] = 0
    # remove stray specks far from the main subject
    lab, n = ndi.label(alpha > 0.5)
    if n > 1:
        sizes = ndi.sum(np.ones_like(alpha), lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 0.002 * W * H])
        near = ndi.binary_dilation(keep, iterations=6)
        alpha = np.where(near, alpha, 0)
    # tiny choke: kills the last faint rim without eating feather tips
    alpha = np.clip((alpha - 0.03) / 0.94, 0, 1)

    if a.fade_bottom:
        ys = np.arange(H)[:, None]
        g = np.clip((H - 1 - ys) / (H * a.fade_bottom), 0, 1)
        alpha = alpha * (g * g * (3 - 2 * g))

    # 4. decontaminate colours
    print('estimating foreground colours', flush=True)
    fgc = np.clip(estimate_foreground_ml(img, alpha), 0, 1)
    th = None
    if a.themed:
        th = make_theme(fgc, alpha)
        full = finish(fgc, alpha, th)
        W, H = full.size
        print('theme', json.dumps(th), flush=True)
    else:
        rgba = np.dstack([fgc, alpha])
        rgba = (rgba * 255 + 0.5).astype(np.uint8)
        full = Image.fromarray(rgba, 'RGBA')

    # bounding box of what is visible, for the CSS
    ys, xs = np.where(alpha > 0.2)
    bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]

    # 5. write sizes
    sizes = {}
    for h in [int(v) for v in a.heights.split(',') if int(v) <= H]:
        w = round(W * h / H)
        im = full if h == H else full.resize((w, h), Image.LANCZOS)
        if a.themed:
            im = sharpen(im)
        p = out / f'{a.name}-{h}.webp'
        im.save(p, 'WEBP', quality=84, alpha_quality=100, method=6, exact=False)
        sizes[h] = {'w': w, 'bytes': p.stat().st_size}
        print(f'wrote {p.name} {w}x{h} {p.stat().st_size // 1024} KB', flush=True)
    if a.keep_master:
        full.save(out / f'{a.name}-master.png')
    # copy widths/heights into content/cutouts.json by hand
    print(json.dumps({'ratio': round(W / H, 3), 'widths': [v['w'] for v in sizes.values()], 'heights': list(sizes), **({'theme': th} if th else {})}))

    if a.preview:
        pv = Path(a.preview)
        pv.mkdir(parents=True, exist_ok=True)
        tone = tuple(int(a.tone[i:i + 2], 16) for i in (1, 3, 5))
        for label, t in (('teal', tone), ('light', (240, 240, 236)), ('mid', (90, 120, 110))):
            bgim = Image.new('RGBA', (W, H), t + (255,))
            bgim.alpha_composite(full)
            bgim.convert('RGB').save(pv / f'{a.name}-{label}.png')
        print('previews in', pv)


if __name__ == '__main__':
    sys.exit(main())
