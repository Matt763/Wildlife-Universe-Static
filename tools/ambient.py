#!/usr/bin/env python3
"""The soft backdrop behind the glass reading area: two tiny, already blurred pictures per article, one for each theme.

    .venv/bin/python -I tools/ambient.py            # every article whose backdrop is missing or older than its cover
    .venv/bin/python -I tools/ambient.py --force    # make them all again
    .venv/bin/python -I tools/ambient.py tiger olm  # only these articles

It reads the smallest self-hosted cover of each article (static/img/covers or static/img/stories), shrinks it to fit 192 x 192 px,
lifts the colour, blurs it, and then writes two versions to static/img/ambient/ (about 1 KB each):
    <slug>.webp     for the light theme: every pixel light (LIGHT band below), colour kept
    <slug>-d.webp   for the dark theme: every pixel dark (DARK band below), colour kept

Why it is made here and not blurred in the browser: a blur filter over the whole screen is work a phone would repeat while the page scrolls.
A small picture that is already soft costs nothing to stretch.

Why the lightness is put in a band: the glass panels are translucent, so the darkest and the lightest thing that can ever sit behind the
text has to be known for the contrast figures to hold on every article. tools/check-glass.mjs reads the bands and the chroma caps from
this file and works the contrast out for every surface; run it after changing them.

No gold: the site carries no gold (owner, 2026-12-22), and a backdrop made from a photograph of dry grass or a lion would wash the whole
reading area in it. So the same band of colour that src/lib/palette.mjs calls gold (GOLD_BAND there, copied below) is drained to a stone
grey here, at every lightness and softly at its edges so no outline shows. Greens, blues, reds and browns outside the band are left as
the photograph has them.

An article whose cover is not self-hosted gets no backdrop files, and its reading area falls back to a flat tint of its own colour.
"""
import argparse, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'static' / 'img' / 'ambient'
BOX = 192                  # the picture fits inside BOX x BOX pixels
BLUR = 0.042               # blur radius as a share of the longer side (8 px at 192)
LIFT = 1.5                 # chroma lift before anything else
# OKLCH lightness band and chroma cap of each version. tools/check-glass.mjs reads these four lines.
LIGHT_BAND = (0.80, 0.93)
LIGHT_CHROMA = 0.085
DARK_BAND = (0.21, 0.40)
DARK_CHROMA = 0.075
MIN_SPAN = 0.3             # a picture with less lightness range than this is not stretched further (keeps flat pictures calm)
GOLD = dict(start=60, end=108, min_chroma=0.05, min_light=0.4)   # the same band as GOLD_BAND in src/lib/palette.mjs
GOLD_LEFT = 0.02           # chroma left in a gold pixel: a stone grey that keeps a trace of warmth
PAGE_PHOTOS = ['lions', 'starling', 'lioness', 'balloon', 'snake', 'branch', 'warthog', 'elephants']   # HEROES in src/templates/static.mjs
GOLD_EDGE = 14             # degrees of hue over which the draining fades in and out


def source(slug, category, local, stories):
    if category == 'posts' and stories.get(slug, {}).get('widths'):
        return ROOT / 'static' / 'img' / 'stories' / f"{slug}-{min(stories[slug]['widths'])}.webp"
    if local.get(slug, {}).get('widths'):
        return ROOT / 'static' / 'img' / 'covers' / f"{slug}-{min(local[slug]['widths'])}.webp"
    return None


# ---------- colour: sRGB <-> OKLab (Björn Ottosson), the same maths as src/lib/palette.mjs ----------
def to_oklab(rgb):
    v = rgb.astype(np.float64) / 255
    lin = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    r, g, b = lin[..., 0], lin[..., 1], lin[..., 2]
    l = np.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    m = np.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    s = np.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s)


def from_oklab(L, A, B):
    l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
    m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
    s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
    lin = np.stack([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s], axis=-1).clip(0, 1)
    v = np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * lin ** (1 / 2.4) - 0.055)
    return (v.clip(0, 1) * 255).round().astype(np.uint8)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def version(L, C, h, band, cap):
    """one theme's version: lightness stretched into its band, gold drained, chroma capped softly"""
    lo, hi = np.percentile(L, 2), np.percentile(L, 98)
    span = max(hi - lo, MIN_SPAN)
    mid = (lo + hi) / 2
    t = np.clip((L - (mid - span / 2)) / span, 0, 1)
    L2 = band[0] + t * (band[1] - band[0])
    # 1 inside the gold band, fading to 0 over GOLD_EDGE degrees on each side. The site's rule spares dark earth browns in a hero; a
    # backdrop fills the whole screen, so here the band is drained at every lightness
    w = smooth((h - (GOLD['start'] - GOLD_EDGE)) / GOLD_EDGE) * smooth(((GOLD['end'] + GOLD_EDGE) - h) / GOLD_EDGE)
    C2 = C * (1 - w) + np.minimum(C, GOLD_LEFT) * w
    C2 = cap * np.tanh(C2 / cap)
    rad = np.radians(h)
    return Image.fromarray(from_oklab(L2, C2 * np.cos(rad), C2 * np.sin(rad)), 'RGB')


def make(src, dst_light, dst_dark):
    im = Image.open(src).convert('RGB')
    im.thumbnail((BOX, BOX), Image.LANCZOS)
    # lift the colour first, so that blurring does not wash it out, then blur
    L, A, B = to_oklab(np.asarray(im))
    C, rad = np.hypot(A, B) * LIFT, np.arctan2(B, A)
    im = Image.fromarray(from_oklab(L, C * np.cos(rad), C * np.sin(rad)), 'RGB').filter(ImageFilter.GaussianBlur(max(im.size) * BLUR))
    L, A, B = to_oklab(np.asarray(im))
    C, h = np.hypot(A, B), np.degrees(np.arctan2(B, A)) % 360
    version(L, C, h, LIGHT_BAND, LIGHT_CHROMA).save(dst_light, 'WEBP', quality=92, method=6)
    version(L, C, h, DARK_BAND, DARK_CHROMA).save(dst_dark, 'WEBP', quality=92, method=6)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('slugs', nargs='*', help='only these articles')
    ap.add_argument('--force', action='store_true', help='make every backdrop again')
    args = ap.parse_args()
    posts = json.loads((ROOT / 'content' / 'posts.json').read_text(encoding='utf-8'))
    local = json.loads((ROOT / 'content' / 'local-covers.json').read_text(encoding='utf-8'))
    stories = json.loads((ROOT / 'content' / 'story-covers.json').read_text(encoding='utf-8'))
    OUT.mkdir(parents=True, exist_ok=True)
    made = kept = 0
    none, failed = [], []
    wanted = set(args.slugs)
    # the site and legal pages (src/templates/static.mjs) take theirs from their own header photograph: page-<photo>.webp
    for name in PAGE_PHOTOS:
        src = ROOT / 'static' / 'img' / f'{name}-card-480.webp'
        dst, dark = OUT / f'page-{name}.webp', OUT / f'page-{name}-d.webp'
        if wanted or not src.exists() or (dst.exists() and dark.exists() and not args.force and min(dst.stat().st_mtime, dark.stat().st_mtime) >= src.stat().st_mtime):
            continue
        make(src, dst, dark)
        made += 1
    for p in posts:
        slug = p['slug']
        if wanted and slug not in wanted:
            continue
        src = source(slug, p.get('category'), local, stories)
        if not src or not src.exists():
            none.append(slug)
            continue
        dst, dark = OUT / f'{slug}.webp', OUT / f'{slug}-d.webp'
        if dst.exists() and dark.exists() and not args.force and not wanted and min(dst.stat().st_mtime, dark.stat().st_mtime) >= src.stat().st_mtime:
            kept += 1
            continue
        try:
            make(src, dst, dark)
            made += 1
        except Exception as e:  # one unreadable picture must not stop the rest
            failed.append(f'{slug}: {e}')
    # a backdrop whose article is gone is removed, so the folder never grows past the site
    if not wanted:
        live = {p['slug'] for p in posts}
        for f in OUT.glob('*.webp'):
            if f.stem.removesuffix('-d') not in live and f.stem not in live and not f.stem.startswith('page-'):
                f.unlink()
    size = sum(f.stat().st_size for f in OUT.glob('*.webp'))
    print(f'articles: made {made}, kept {kept}, no self-hosted cover {len(none)}, failed {len(failed)}; folder {size / 1024:.0f} KB')
    if none:
        print('no backdrop (flat tint instead): ' + ', '.join(none))
    for line in failed:
        print('FAILED ' + line, file=sys.stderr)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
