#!/usr/bin/env python3
"""High-resolution covers for the story posts (Posts section), with their credits, plus the gradient colours of each story hero.

One-off tool (not part of the site build). Photographs come from Wikimedia Commons and Openverse (Flickr, iNaturalist, ...), CC0, CC BY,
CC BY-SA or public domain only (no NC, no ND: the photograph is resized, cropped and graded). At least 2400 px wide, landscape.

    .venv/bin/python tools/story-covers.py search [slug ...]     # candidates -> .cache/story/<slug>/candidates.json
    .venv/bin/python tools/story-covers.py sheet                 # contact sheets of the current pick of every post -> .cache/story/sheet-N.jpg
    .venv/bin/python tools/story-covers.py pick <slug> <n>       # use candidate n instead of the first one
    .venv/bin/python tools/story-covers.py build [slug ...]      # download the picks, write static/img/stories/*, content/story-covers.json, content/story-themes.json

Queries live in tools/story-queries.json: slug -> [search words, regex the title/description/tags must contain].
Output sizes: 480 and 960 (cards), 1920, 2560, 3840 (never above the original), AVIF everywhere and WebP up to 1920 as the fallback.
Theme: the gradient floor, its middle colour, the button accent and the ink on the accent come from the photograph itself (lower half for the
gradient, brightest saturated colour of the upper half for the accent), so every story has its own deep tone while keeping one luxury look.
"""
import colorsys, importlib.util, json, re, sys, time
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.cache' / 'story'
OUT = ROOT / 'static' / 'img' / 'stories'
Image.MAX_IMAGE_PIXELS = None


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'tools' / file)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


fh = load('fh', 'find-habitat-plates.py')
asrc = load('asrc', 'alt-source.py')
QUERIES = json.load(open(ROOT / 'tools' / 'story-queries.json'))
BAD = re.compile(r'\bmap\b|diagram|logo|poster|infographic|illustration|drawing|painting|stamp|skull|skeleton|museum|taxiderm|screenshot|banner|flag\b|satellite|\bcub\b|dead|carcass|hunted|slaughter|meat|market|zoo\b|cage', re.I)


def score(c, must):
    hay = (c['title'] + ' ' + c.get('desc', '')).lower()
    s = (3.0 if c.get('fq') else 0.0) + (2.0 if re.search(must, c['title'], re.I) else 0.0) + (1.0 if re.search(must, hay, re.I) else 0.0) + min(c['w'] / 3840, 1.0)
    return s


def commons(q, must, want=40):
    out, seen = [], set()
    for flag, extra in (('FQ', 'incategory:"Featured pictures on Wikimedia Commons"|"Quality images"'), ('', 'filew:>2800')):
        d = fh.api(action='query', generator='search', gsrsearch=f'{q} {extra} filetype:bitmap', gsrnamespace=6, gsrlimit=want,
                   prop='imageinfo', iiprop='url|size|mime|extmetadata', iiurlwidth=520)
        for pg in d.get('query', {}).get('pages', []):
            ii = (pg.get('imageinfo') or [None])[0]
            if not ii or pg['title'] in seen: continue
            seen.add(pg['title'])
            w, h = ii['width'], ii['height']
            md = ii.get('extmetadata', {})
            lic = fh.clean(md.get('LicenseShortName', {}).get('value'))
            desc = fh.clean(md.get('ImageDescription', {}).get('value'))[:200]
            cats = fh.clean(md.get('Categories', {}).get('value'))
            if ii['mime'] != 'image/jpeg' or w < 2400 or not (1.25 <= w / h <= 2.4) or not fh.licence_ok(lic): continue
            if BAD.search(pg['title'][5:] + ' ' + desc): continue
            if not re.search(must, pg['title'][5:] + ' ' + desc + ' ' + cats, re.I): continue
            out.append(dict(title=pg['title'][5:], w=w, h=h, mp=round(w * h / 1e6, 1), fq=bool(flag), url=ii['url'], thumb=ii['thumburl'], page=ii['descriptionurl'],
                            license=lic, licenseUrl=fh.clean(md.get('LicenseUrl', {}).get('value')), artist=fh.clean(md.get('Artist', {}).get('value')) or 'Unknown',
                            via='Wikimedia Commons', desc=desc))
    return out


def openverse(q, must, pages=1):
    out = []
    for pg in range(1, pages + 1):
        try:
            r = fh.get('https://api.openverse.org/v1/images/', params=dict(q=q, license='cc0,by,by-sa,pdm', category='photograph', extension='jpg', size='large', page_size=40,
                       page=pg, mature='false', excluded_source='wikimedia,wikimedia_audio'), pause=1.0, timeout=60)
            d = r.json()
        except (Exception, SystemExit) as e:
            print('   openverse:', str(e)[:80]); break
        for x in d.get('results', []):
            w, h = x.get('width') or 0, x.get('height') or 0
            if w < 2400 or not (1.25 <= w / h <= 2.4): continue
            tags = ' '.join(t['name'] for t in x.get('tags', [])[:15])
            hay = (x.get('title') or '') + ' ' + tags
            if BAD.search(hay) or not re.search(must, hay, re.I): continue
            v = x.get('license_version') or ''
            lic = asrc.OV_LIC.get(x['license']) or f"CC {x['license'].upper()} {v}".strip()
            out.append(dict(title=x.get('title') or q, w=w, h=h, mp=round(w * h / 1e6, 1), fq=False, url=x['url'], thumb=x.get('thumbnail') or x['url'], page=x.get('foreign_landing_url') or x['url'],
                            license=lic, licenseUrl=x.get('license_url') or '', artist=x.get('creator') or 'Unknown', via=asrc.OV_SRC.get(x.get('source'), (x.get('source') or 'Openverse').title()), desc=tags[:200]))
    return out


def search(slugs):
    for slug in slugs:
        q, must = QUERIES[slug]
        c = commons(q, must)
        if len(c) < 5:
            c += openverse(q, must)
        c.sort(key=lambda x: -score(x, must))
        (CACHE / slug).mkdir(parents=True, exist_ok=True)
        (CACHE / slug / 'candidates.json').write_text(json.dumps(c[:10], indent=1, ensure_ascii=False))
        top = c[0] if c else None
        print(f'{slug:<44} {len(c):>3} cand   ' + (f"{top['w']}x{top['h']} {top['license']} {top['via']} | {top['title'][:50]}" if top else 'NONE'), flush=True)


def current(slug):
    p = CACHE / slug / 'candidates.json'
    if not p.exists(): return None
    c = json.load(open(p))
    n = int(open(CACHE / slug / 'pick').read()) if (CACHE / slug / 'pick').exists() else 1
    return c[n - 1] if len(c) >= n else None


def sheet():
    font = ImageFont.load_default(size=14)
    items = [(s, current(s)) for s in QUERIES]
    tw, th, cols, per = 520, 300, 3, 12
    for k in range(0, len(items), per):
        chunk = items[k:k + per]
        rows = (len(chunk) + cols - 1) // cols
        img = Image.new('RGB', (cols * tw, rows * (th + 24)), '#111'); dr = ImageDraw.Draw(img)
        for i, (slug, c) in enumerate(chunk):
            x, y = (i % cols) * tw, (i // cols) * (th + 24)
            if c:
                try:
                    im = Image.open(BytesIO(fh.get(c['thumb'], pause=0.5, timeout=60).content)).convert('RGB'); im.thumbnail((tw, th)); img.paste(im, (x, y))
                except Exception as e:
                    dr.text((x + 6, y + 6), f'thumb failed {e}', fill='#f88', font=font)
            dr.text((x + 4, y + th + 4), f"{slug[:34]}  {c['w'] if c else 0}px  {c['via'][:10] if c else ''}", fill='#fff', font=font)
        img.save(CACHE / f'sheet-{k // per + 1}.jpg', quality=84)
        print('sheet', k // per + 1, flush=True)


def alts(slugs, n=6, cols=4, tw=380, th=240, per=24):
    """contact sheets of the first n candidates of each slug: .cache/story/alts-N.jpg, labelled slug#k"""
    font = ImageFont.load_default(size=13)
    tiles = []
    for slug in slugs:
        p = CACHE / slug / 'candidates.json'
        if not p.exists(): continue
        for k, c in enumerate(json.load(open(p))[:n], 1):
            tiles.append((f'{slug[:30]}#{k} {c["w"]}px {c["via"][:8]}', c))
    for a in range(0, len(tiles), per):
        chunk = tiles[a:a + per]
        rows = (len(chunk) + cols - 1) // cols
        img = Image.new('RGB', (cols * tw, rows * (th + 20)), '#111'); dr = ImageDraw.Draw(img)
        for i, (label, c) in enumerate(chunk):
            x, y = (i % cols) * tw, (i // cols) * (th + 20)
            try:
                im = Image.open(BytesIO(fh.get(c['thumb'], pause=0.4, timeout=60).content)).convert('RGB'); im.thumbnail((tw - 4, th)); img.paste(im, (x, y))
            except Exception as e:
                dr.text((x + 4, y + 4), 'thumb failed', fill='#f88', font=font)
            dr.text((x + 3, y + th + 3), label, fill='#fff', font=font)
        img.save(CACHE / f'alts-{a // per + 1}.jpg', quality=82); print('alts', a // per + 1, flush=True)


# ---------------------------------------------------------------- theme
def hls(h, l, s):
    return colorsys.hls_to_rgb(h % 1.0, max(0, min(1, l)), max(0, min(1, s)))


def hexc(c):
    return '#%02x%02x%02x' % tuple(max(0, min(255, round(v * 255))) for v in c)


def theme_of(im):
    """gradient floor/middle from the lower half, accent from the brightest saturated colour of the upper half, focus from where the detail is"""
    s = im.copy(); s.thumbnail((320, 320))
    a = np.asarray(s, dtype=np.float64) / 255
    H, W = a.shape[:2]
    mx, mn = a.max(2), a.min(2)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    hue = np.zeros_like(mx)
    d = mx - mn
    m = d > 1e-6
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    rc = m & (mx == r); gc = m & (mx == g) & ~rc; bc = m & ~rc & ~gc
    hue[rc] = ((g - b)[rc] / d[rc]) % 6; hue[gc] = (b - r)[gc] / d[gc] + 2; hue[bc] = (r - g)[bc] / d[bc] + 4
    hue /= 6

    def dominant(y0, y1, minv=0.08):
        sl = slice(int(H * y0), int(H * y1))
        w = (sat[sl] * mx[sl]) * (mx[sl] > minv)
        bins = np.zeros(36)
        np.add.at(bins, np.minimum((hue[sl] * 36).astype(int), 35).ravel(), w.ravel())
        bins = ndi.gaussian_filter1d(bins, 1.2, mode='wrap')
        return ((int(bins.argmax()) + 0.5) / 36, float(w.mean())) if bins.sum() > 1e-6 else (0.38, 0.0)

    h_low, chroma = dominant(0.5, 1.0)
    lower_sat = float(np.clip(np.average(sat[int(H * .5):], weights=mx[int(H * .5):] + 1e-3), 0, 1))
    s_deep = float(np.clip(0.22 + lower_sat * 0.45, 0.24, 0.52))
    if chroma < 0.05:                      # snow, sky, sand, grey: a quiet blue-green slate instead of a muddy grey
        h_low, s_deep = 0.47, 0.32
    deep = hexc(hls(h_low, 0.075, s_deep))
    mid = hexc(hls(h_low, 0.17, min(0.6, s_deep + 0.08)))
    ink = hexc(hls(h_low, 0.045, min(0.5, s_deep)))
    # accent: the brightest saturated hue of the upper half, kept luminous but not neon; the site green when the picture has no colour
    h_up, c_up = dominant(0.0, 0.55, 0.35)
    if c_up < 0.07:
        accent = '#008800'
    else:
        accent = hexc(hls(h_up, 0.64, 0.72))
    # where the detail sits vertically: keeps the subject out of the gradient when the photograph is cropped
    gy = ndi.gaussian_gradient_magnitude(a.mean(2), 2)
    rows = gy.sum(1) + 1e-9
    fy = float((rows * np.arange(H)).sum() / rows.sum() / H)
    return dict(deep=deep, mid=mid, accent=accent, ink=ink, focus=round(float(np.clip(fy, 0.3, 0.52)), 2))


# ---------------------------------------------------------------- build
SIZES = [480, 960, 1920, 2560, 3840]


def build(slugs):
    OUT.mkdir(parents=True, exist_ok=True)
    cov_f, th_f = ROOT / 'content' / 'story-covers.json', ROOT / 'content' / 'story-themes.json'
    covers = json.load(open(cov_f)) if cov_f.exists() else {}
    themes = json.load(open(th_f)) if th_f.exists() else {}
    for slug in slugs:
        c = current(slug)
        if not c:
            print(f'{slug}: no candidate, keeps its old cover', flush=True); continue
        r = fh.download(c, prefer_original=False)
        im = Image.open(BytesIO(r.content)).convert('RGB')
        W, H = im.size
        if W < 1900:
            print(f'{slug}: only {W}px after download ({c["via"]}), skipped', flush=True); continue
        widths = [w for w in SIZES if w <= W] or [W]
        if W > max(widths) and W <= 3840 and W not in widths and W > 2560:
            widths.append(W)
        for w in widths:
            v = im if w == W else im.resize((w, round(H * w / W)), Image.LANCZOS)
            v.save(OUT / f'{slug}-{w}.avif', 'AVIF', quality=52 if w > 1920 else 58, speed=6)
            if w <= 1920:
                v.save(OUT / f'{slug}-{w}.webp', 'WEBP', quality=80, method=6)
        covers[slug] = dict(w=W, h=H, ratio=round(W / H, 4), widths=widths, credit=dict(by=c['artist'], license=c['license'], licenseUrl=c['licenseUrl'], href=c['page'], source=c['via'], title=c['title']))
        themes[slug] = theme_of(im)
        cov_f.write_text(json.dumps(covers, indent=1, ensure_ascii=False)); th_f.write_text(json.dumps(themes, indent=1, ensure_ascii=False))
        print(f'{slug}: {W}x{H} -> {widths}  {themes[slug]["deep"]} {themes[slug]["accent"]}  [{c["license"]}] {c["artist"][:30]} via {c["via"]}', flush=True)


def main():
    if len(sys.argv) < 2: raise SystemExit(__doc__)
    cmd, args = sys.argv[1], sys.argv[2:]
    slugs = args or list(QUERIES)
    if cmd == 'search': search(slugs)
    elif cmd == 'sheet': sheet()
    elif cmd == 'pick':
        (CACHE / args[0]).mkdir(parents=True, exist_ok=True); (CACHE / args[0] / 'pick').write_text(args[1])
    elif cmd == 'alts': alts(args)
    elif cmd == 'build': build(slugs)
    elif cmd == 'theme-only':   # recompute the theme of already built covers from the local 1920 file
        th_f = ROOT / 'content' / 'story-themes.json'; themes = json.load(open(th_f))
        for s in slugs:
            f = OUT / f'{s}-1920.webp'
            if f.exists(): themes[s] = theme_of(Image.open(f).convert('RGB'))
        th_f.write_text(json.dumps(themes, indent=1, ensure_ascii=False))
    else: raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
