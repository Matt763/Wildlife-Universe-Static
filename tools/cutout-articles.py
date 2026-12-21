#!/usr/bin/env python3
"""Cut the cover photo of every article in a group (birds, mammals, plants) out of its background.

One-off tool (not part of the site build). Run it with the Python from a venv that has rembg, pymatting, scipy,
numpy and pillow:

    python3 -m venv .venv && .venv/bin/pip install "rembg[cpu]" pillow numpy scipy pymatting
    .venv/bin/python tools/cutout-articles.py birds            # one group at a time
    .venv/bin/python tools/cutout-articles.py mammals          # masters only; tools/grade-mammals.py makes the web files
    .venv/bin/python tools/cutout-articles.py plants
    options: --only slug,slug   --redo   --cache DIR (downloaded photos)   --masters DIR (lossless cut-outs, default .cache/masters/<group>)

Output (committed): static/img/cutouts/<group>/<slug>-<h>.webp and content/<group-singular>-cutouts.json.

Method, in the order a compositor would do it:
  1. fetch the largest copy of the cover that Wikimedia serves (the 1920 px thumbnail loses feather and fur detail)
  2. pass 1 finds the subject on a reduced copy; gates: one subject, whole subject in frame, big enough to enlarge
  3. pass 2 runs BiRefNet again on a tight crop of the full-resolution photo, so the subject fills the model's
     input and the mask has far finer edges than a pass over the whole frame
  4. a narrow unknown band around the contour is solved by closed-form alpha matting (soft feather and fur tips)
  5. foreground colours are re-estimated under the new alpha (no pale halo on a dark ground)
  6. colour theme from the subject; a few pixels of the theme colour are blended into the edge pixels
     ("light wrap"), which seats the subject in its ground instead of pasting it on
  7. light unsharp mask on the colour only, then WebP with alpha_quality 100
Photos that would make a poor cut-out are marked ok:false (flocks, herds, several subjects, a subject cut by the
frame, a subject too small) and keep a photo hero; their theme is still derived so the page keeps the same look.
"""
import argparse, json, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))   # the script folder is not on the path in isolated mode
from cutout_lib import theme, finish, save_sizes, title_gradient, theme_plant, ambient, detect_cut_sides, fade_cut_sides, looks_like_page  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
UA = {'User-Agent': 'StaticSiteBuild/1.0 (one-off image preparation)'}
MAX_SIDE = 3600        # cap on the source copy we work from
# photos the gates let through that still look wrong as a cut-out (found by looking at the contact sheet)
GROUPS = {
    # category, label (None = all), singular name of the json, matting size cap, smallest subject in source pixels,
    # union (a plant is several blobs, so keep every sizeable one instead of rejecting), theme style
    'birds':   dict(category='birds', label=None, singular='bird', work=(1300, 2100), min_px=450, union=False, style='ground'),
    'mammals': dict(category='animals', label='Mammals', singular='mammal', work=(1300, 2100), min_px=450, union=False, style='title'),
    'reptiles':   dict(category='animals', label='Reptiles', singular='reptile', work=(1300, 2100), min_px=450, union=False, style='title'),
    'amphibians': dict(category='animals', label='Amphibians', singular='amphibian', work=(1300, 2100), min_px=350, union=False, style='title'),
    'file':    dict(category=None, label=None, singular='file', work=(1300, 2100), min_px=300, union=True, allow_cut=True, style='ground'),
    'plants':  dict(category='plants', label=None, singular='plant', work=(1000, 1600), min_px=420, union=True, style='glass'),
}
MANUAL_SKIP = {'ostrich-3': 'a group of birds', 'congo-peafowl': 'two birds', 'mountain-gorilla': 'poor cut-out', 'three-toed-sloth': 'poor cut-out'}


# ---------------------------------------------------------------- source
def source_url(post, covers):
    u = post['cover']
    if 'upload.wikimedia.org' in u:
        name = urllib.parse.unquote(u.rsplit('/', 1)[-1])
        meta = covers.get(name)
        if meta and not meta.get('missing') and meta.get('original'):
            return meta['original']
        return u
    if 'inaturalist' in u:
        return u.rsplit('/', 1)[0] + '/large.' + u.rsplit('.', 1)[-1]
    return u


def fetch(url, cache, slug):
    """download with a polite pace; honours Retry-After when Wikimedia answers 429"""
    f = cache / f'{slug}.jpg'
    if f.exists() and f.stat().st_size > 2000:
        return f
    for t in range(7):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read()
            f.write_bytes(data)
            time.sleep(3.0)
            return f
        except urllib.error.HTTPError as e:
            wait = e.headers.get('Retry-After')
            time.sleep(min(int(wait), 120) if wait and wait.isdigit() else 40 * (t + 1))
        except Exception:
            time.sleep(6 * (t + 1))
    raise RuntimeError('download failed')


# ---------------------------------------------------------------- cut-out
def mask_of(img, session):
    from rembg import remove
    return np.asarray(remove(img, session=session, only_mask=True, post_process_mask=False), dtype=np.float32) / 255


def process(src, session, g):
    """returns (RGBA image, rgb float array, alpha) or (None, reason)"""
    W, H = src.size
    if g['union'] and looks_like_page(src):
        return None, 'illustration'
    k1 = min(1.0, 1280 / max(W, H))
    small = src.resize((round(W * k1), round(H * k1)), Image.LANCZOS) if k1 < 1 else src
    m1 = mask_of(small, session)
    lab, n = ndi.label(m1 > 0.5)
    if n == 0:
        return None, 'no subject'
    areas = ndi.sum(np.ones_like(m1), lab, range(1, n + 1))
    big = areas.max()
    keep = [i + 1 for i, a in enumerate(areas) if a > (0.03 if g['union'] else 0.12) * big]
    if len(keep) > 1 and not g['union']:
        return None, 'several subjects'
    if g['union'] and areas[[k - 1 for k in keep]].sum() > 0 and big < 0.55 * areas[[k - 1 for k in keep]].sum():
        return None, 'several subjects'
    main = np.isin(lab, keep)
    ys, xs = np.where(main)
    sh, sw = m1.shape
    x0, x1, y0, y1 = xs.min() / sw, (xs.max() + 1) / sw, ys.min() / sh, (ys.max() + 1) / sh
    if (y1 - y0) * H < g['min_px']:
        return None, 'too small'
    e = 0.01
    if (x0 < e or x1 > 1 - e or y0 < e) and not g.get('allow_cut'):
        return None, 'cut by the frame'
    # pass 2: tight crop of the full-resolution photo
    mx, my = (x1 - x0) * 0.07, (y1 - y0) * 0.07
    cx0, cx1 = max(0, int((x0 - mx) * W)), min(W, int((x1 + mx) * W) + 1)
    cy0, cy1 = max(0, int((y0 - my) * H)), min(H, int((y1 + my) * H) + 1)
    crop = src.crop((cx0, cy0, cx1, cy1))
    work = g['work']
    ks = min(1.0, work[0] / crop.height, work[1] / crop.width)
    cw, ch = round(crop.width * ks), round(crop.height * ks)
    crop = crop.resize((cw, ch), Image.LANCZOS) if ks < 1 else crop
    m2 = mask_of(crop, session)
    lab, n = ndi.label(m2 > 0.5)
    if n > 1:
        sz = ndi.sum(np.ones_like(m2), lab, range(1, n + 1))
        kept = [i + 1 for i, a in enumerate(sz) if a >= (0.03 if g['union'] else 1.0) * sz.max()]
        m2 = np.where(ndi.binary_dilation(np.isin(lab, kept), iterations=30), m2, 0)
    from pymatting import estimate_alpha_cf, estimate_foreground_ml
    band = max(5, round(ch / 115))
    fg = ndi.binary_erosion(m2 > 0.92, iterations=band)
    bg = ~ndi.binary_dilation(m2 > 0.04, iterations=band)
    tri = np.full((ch, cw), 0.5)
    tri[fg] = 1
    tri[bg] = 0
    arr = np.asarray(crop, dtype=np.float64) / 255
    alpha = np.clip(estimate_alpha_cf(arr, tri, laplacian_kwargs={'epsilon': 1e-6}, cg_kwargs={'maxiter': 2500}), 0, 1)
    lab, n = ndi.label(alpha > 0.5)
    if n > 1:
        sz = ndi.sum(np.ones_like(alpha), lab, range(1, n + 1))
        kept = [i + 1 for i, a in enumerate(sz) if a >= (0.03 if g['union'] else 1.0) * sz.max()]
        alpha = np.where(ndi.binary_dilation(np.isin(lab, kept), iterations=8), alpha, 0)
    alpha = np.clip((alpha - 0.03) / 0.94, 0, 1)
    if g['union']:   # a plant must come out as one coherent shape: not scattered fruit, not a thin sliver
        ys2, xs2 = np.where(alpha > 0.5)
        if len(ys2) == 0:
            return None, 'no subject'
        bw, bh = xs2.max() - xs2.min() + 1, ys2.max() - ys2.min() + 1
        if not (0.33 <= bw / bh <= 2.1) or len(ys2) / (bw * bh) < 0.10:
            return None, 'poor cut-out'
    # where the photo frame cut the subject, dissolve it instead of ending in a straight line
    ys3, xs3 = np.where(alpha > 0.04)
    trimmed = alpha[ys3.min():ys3.max() + 1, xs3.min():xs3.max() + 1]
    sides = detect_cut_sides(trimmed)
    if any(sides):
        full = np.zeros_like(alpha)
        full[ys3.min():ys3.max() + 1, xs3.min():xs3.max() + 1] = fade_cut_sides(trimmed, sides)
        alpha = full
    fgc = np.clip(estimate_foreground_ml(arr, alpha), 0, 1)
    return (fgc, alpha, ch), 'ok'



def photo_theme(src, style):
    s = src.copy()
    s.thumbnail((400, 400))
    a = np.asarray(s, dtype=np.float64) / 255
    w = np.ones(a.shape[:2])
    return theme_plant(a, w) if style == 'glass' else (title_gradient(a, w) or {}) if style == 'title' else theme(a, w)


def one_file(a, g):
    """cut one photograph (or reuse a master) and print the entry for content/cutouts.json"""
    import json as _json
    outdir = ROOT / 'static' / 'img' / 'cutouts'
    if a.master:
        m = np.asarray(Image.open(a.master).convert('RGBA'), dtype=np.float64) / 255
        fgc, alpha = m[..., :3], m[..., 3]
    else:
        from rembg import new_session
        src = Image.open(a.file).convert('RGB')
        if max(src.size) > MAX_SIDE:
            k = MAX_SIDE / max(src.size)
            src = src.resize((round(src.width * k), round(src.height * k)), Image.LANCZOS)
        res, why = process(src, new_session('birefnet-general'), g)
        if res is None:
            print('no cut-out:', why)
            return 1
        fgc, alpha, _ = res
    th = theme(fgc, alpha)
    im = finish(fgc, alpha, th, 0.20)
    sizes, ws = save_sizes(im, a.name, outdir)
    print(_json.dumps({'ratio': round(im.width / im.height, 3), 'widths': ws, 'heights': sizes, 'theme': th}))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('group', choices=list(GROUPS))
    ap.add_argument('--cache', default=str(ROOT / '.cache' / 'article-src'))
    ap.add_argument('--masters', default='', help='folder for the lossless RGBA master of each subject (default .cache/masters/<group>)')
    ap.add_argument('--only', default='')
    ap.add_argument('--redo', action='store_true')
    ap.add_argument('--file', default='', help="group 'file': one photograph to cut out (an editorial hero, not an article)")
    ap.add_argument('--name', default='', help="group 'file': output name, static/img/cutouts/<name>-<h>.webp")
    ap.add_argument('--master', default='', help="group 'file': start from an existing RGBA master instead of running the model")
    a = ap.parse_args()
    g = GROUPS[a.group]
    if a.group == 'file':
        return one_file(a, g)
    from rembg import new_session
    session = new_session('birefnet-general')
    cache = Path(a.cache); cache.mkdir(parents=True, exist_ok=True)
    outdir = ROOT / 'static' / 'img' / 'cutouts' / a.group; outdir.mkdir(parents=True, exist_ok=True)
    masters = Path(a.masters) if a.masters else ROOT / '.cache' / 'masters' / a.group
    masters.mkdir(parents=True, exist_ok=True)
    posts = json.load(open(ROOT / 'content' / 'posts.json'))
    covers = json.load(open(ROOT / 'content' / 'covers.json'))
    jf = ROOT / 'content' / f"{g['singular']}-cutouts.json"
    results = json.load(open(jf)) if jf.exists() else {}
    only = set(filter(None, a.only.split(',')))
    mine = [p for p in posts if p['category'] == g['category'] and (not g['label'] or (p.get('label') or '').lower() == g['label'].lower())]
    for post in mine:
        slug = post['slug']
        if only and slug not in only:
            continue
        if slug in results and not a.redo and not only:
            continue
        t0 = time.time()
        try:
            f = fetch(source_url(post, covers), cache, slug)
            src = Image.open(f).convert('RGB')
            if max(src.size) > MAX_SIDE:
                k = MAX_SIDE / max(src.size)
                src = src.resize((round(src.width * k), round(src.height * k)), Image.LANCZOS)
            res, why = (None, MANUAL_SKIP[slug]) if slug in MANUAL_SKIP else process(src, session, g)
            if res is None:
                for old in outdir.glob(f'{slug}-[0-9]*.webp'):
                    old.unlink()   # no stale cut-out for a subject that now falls back to its photograph
                pth = photo_theme(src, g['style'])
                if g['style'] == 'glass':   # the blurred backdrop is made for every plant, cut out or not
                    ambient(src, pth['ground']).save(outdir / f'{slug}-bg.webp', 'WEBP', quality=62, method=6)
                results[slug] = {'ok': False, 'reason': why, **pth}
                print(f'skip {slug}: {why}', flush=True)
            else:
                fgc, alpha, ch = res
                ys, xs = np.where(alpha > 0.04)
                rgba = (np.dstack([fgc, alpha]) * 255 + 0.5).astype(np.uint8)
                mim = Image.fromarray(rgba, 'RGBA').crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
                mim.save(masters / f'{slug}.png')
                if g['style'] == 'title':
                    # mammals: the web files come from tools/grade-mammals.py, once the habitat plate is known
                    th = title_gradient(fgc, alpha) or {}
                    results[slug] = {'ok': True, 'master': [mim.width, mim.height], **th}
                    print(f'ok   {slug} master {mim.width}x{mim.height} {time.time() - t0:.0f}s', flush=True)
                else:
                    if g['style'] == 'ground':
                        th = theme(fgc, alpha); wrap = 0.20
                    else:
                        th = theme_plant(fgc, alpha); wrap = 0.12
                    if g['style'] == 'glass':
                        ambient(src, th['ground']).save(outdir / f'{slug}-bg.webp', 'WEBP', quality=62, method=6)
                    im = finish(fgc, alpha, {'glow': th['glow']}, wrap)
                    sizes, ws = save_sizes(im, slug, outdir)
                    results[slug] = {'ok': True, 'ratio': round(im.width / im.height, 3), 'heights': sizes, 'widths': ws, **th}
                    print(f'ok   {slug} {im.width}x{im.height} {time.time() - t0:.0f}s', flush=True)
        except Exception as e:
            results[slug] = {'ok': False, 'reason': f'error: {e}'[:120]}
            print(f'ERR  {slug}: {e}', flush=True)
        jf.write_text(json.dumps(results, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    sys.exit(main())
