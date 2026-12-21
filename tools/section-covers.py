#!/usr/bin/env python3
"""One dedicated, high-resolution photograph for every category and label page (hero, section tile, share picture), with its credit.

One-off tool (not part of the site build). Photographs come from Wikimedia Commons only (CC0, CC BY, CC BY-SA, public domain; never NC or ND),
landscape, at least 3000 px wide, and never a file the site already shows somewhere else (article covers, other heroes, cut-outs, plates).

    .venv/bin/python tools/section-covers.py search [key ...]     # candidates -> .cache/sections/<key>/candidates.json   (key = animals-fish, plants-trees ...)
    .venv/bin/python tools/section-covers.py alts [key ...]       # contact sheets of the candidates -> .cache/sections/alts-N.jpg
    .venv/bin/python tools/section-covers.py pick <key> <n>       # use candidate n
    .venv/bin/python tools/section-covers.py focus <key> <x> <y> [trim]  # where the subject is (0 to 1) when the automatic guess is wrong; trim = fraction cut off the bottom
    .venv/bin/python tools/section-covers.py build [key ...]      # download the picks, write static/img/sections/*, content/images.json, content/photo-credits.json
    .venv/bin/python tools/section-covers.py cards [key ...]      # only the tiles and link previews again (from the downloaded source)
    .venv/bin/python tools/section-covers.py used                 # list the Commons files the site already shows (the exclusion list)

Queries live in tools/section-queries.json (key "animals/fish" is written animals-fish here).
Files written per photograph (same contract as tools/build-images.mjs, key "sections/<name>"):
  <name>-1280|1920.avif|webp        desktop hero          <name>-2560|3840.avif   large screens (AVIF only: WebP is just the fallback)
  <name>-m-640|1080.avif|webp       phone crop (portrait, centred on the subject)  <name>-m-<w>.avif  its full size (AVIF only)
  <name>-card-480|800|1280.webp     16:10 tile            <name>-og.jpg      1200 x 630 link preview
"""
import importlib.util, json, re, sys
from io import BytesIO
from pathlib import Path
from urllib.parse import unquote

import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.cache' / 'sections'
OUT = ROOT / 'static' / 'img' / 'sections'
Image.MAX_IMAGE_PIXELS = None


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'tools' / file)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


fh = load('fh', 'find-habitat-plates.py')
sc = load('sc', 'story-covers.py')          # its Commons search, scoring and contact-sheet code is reused as is
sc.CACHE = CACHE
QUERIES = {k.replace('/', '-'): v for k, v in json.load(open(ROOT / 'tools' / 'section-queries.json')).items() if not k.startswith('_')}
MIN_W = 3000
EXTRA_BAD = re.compile(r'aquarium|oceanarium|captive|enclosure|taxiderm|sculpture|statue|toy\b|mural|fountain|\bpet\b|breeding|farm\b|pig\b|hatchery', re.I)


# ---------------------------------------------------------------- files the site already shows
def norm(name):
    return re.sub(r'[\s_]+', ' ', unquote(name)).strip().lower()


def used_files():
    """every Commons file name that appears in content/*.json (article covers, credits, plates, cut-outs, story covers)"""
    pat = re.compile(r'([^/"\\]+?\.(?:jpe?g|png|webp|tiff?))', re.I)
    out = set()
    for f in (ROOT / 'content').glob('*.json'):
        if f.name in ('images.json',): continue
        text = f.read_text()
        for m in pat.finditer(text.replace('File:', '/')):
            out.add(norm(m.group(1)))
    return out


# ---------------------------------------------------------------- search
def search(keys):
    used = used_files()
    for key in keys:
        spec = QUERIES[key]
        must = spec['must']
        seen, cands = set(), []
        for q in spec['queries']:
            for c in sc.commons(q, must):
                if c['title'] in seen: continue
                seen.add(c['title'])
                if c['w'] < MIN_W or norm(c['title']) in used: continue
                if EXTRA_BAD.search(c['title'] + ' ' + c.get('desc', '')): continue
                c['q'] = q
                cands.append(c)
        cands.sort(key=lambda c: -sc.score(c, must))
        per, res = {}, []                     # at most 2 per photographer
        for c in cands:
            a = c['artist'][:30]
            if per.get(a, 0) >= 2: continue
            per[a] = per.get(a, 0) + 1; res.append(c)
        (CACHE / key).mkdir(parents=True, exist_ok=True)
        (CACHE / key / 'candidates.json').write_text(json.dumps(res[:12], indent=1, ensure_ascii=False))
        top = res[0] if res else None
        print(f'{key:<22} {len(res):>3} cand   ' + (f"{top['w']}x{top['h']} {top['license']} | {top['title'][:60]}" if top else 'NONE'), flush=True)


def alts(keys):
    sc.alts(keys, n=10, cols=4, tw=420, th=270, per=20)


def pick(key, n):
    (CACHE / key).mkdir(parents=True, exist_ok=True); (CACHE / key / 'pick').write_text(str(n))


# ---------------------------------------------------------------- build
def where(im):
    """centre of the detail in the picture (x, y as fractions), a stand-in for 'where the subject is'"""
    s = im.copy(); s.thumbnail((360, 360))
    g = ndi.gaussian_gradient_magnitude(np.asarray(s.convert('L'), dtype=np.float64), 2.0) ** 1.4
    H, W = g.shape
    g = g + g.mean() * 0.15
    ys, xs = np.mgrid[0:H, 0:W]
    return float((g * xs).sum() / g.sum() / W), float((g * ys).sum() / g.sum() / H)


def crop_to(im, ratio, cx, cy):
    """largest crop of the given width/height ratio centred on (cx, cy) as far as the picture allows"""
    W, H = im.size
    cw, ch = (W, round(W / ratio)) if W / H < ratio else (round(H * ratio), H)
    x0 = int(min(max(cx * W - cw / 2, 0), W - cw)); y0 = int(min(max(cy * H - ch / 2, 0), H - ch))
    return im.crop((x0, y0, x0 + cw, y0 + ch)), x0 / W


def save(im, path, w, kind):
    v = im if im.width == w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    if kind == 'avif': v.save(path, 'AVIF', quality=50 if w > 1920 else 56, speed=6)
    elif kind == 'webp': v.save(path, 'WEBP', quality=72, method=6)


def cards(im, name, fx, fy):
    """16:10 tiles (480, 800, 1280) and the 1200 x 630 link preview, both centred on the subject"""
    tim, _ = crop_to(im, 1.6, fx, fy)
    for w in (480, 800, 1280): save(tim, OUT / f'{name}-card-{w}.webp', w, 'webp')
    oim, _ = crop_to(im, 1200 / 630, fx, fy)
    og = oim.resize((1200, 630), Image.LANCZOS)
    for q in (82, 76, 70, 64, 58):                    # messaging apps want a small preview: under 190 KB
        og.save(OUT / f'{name}-og.jpg', 'JPEG', quality=q, optimize=True, progressive=True)
        if (OUT / f'{name}-og.jpg').stat().st_size < 190_000: break


def redo_cards(keys):
    """only the tiles and previews again, from the downloaded source (no network)"""
    for key in keys:
        c = sc.current(key)
        n = (CACHE / key / 'pick').read_text().strip() if (CACHE / key / 'pick').exists() else '1'
        src = CACHE / key / f'source-{n}.bin'
        if not c or not src.exists(): print(f'{key}: no source'); continue
        fxy = CACHE / key / 'focus.json'
        foc = json.load(open(fxy)) if fxy.exists() else None
        im = ImageOps.exif_transpose(Image.open(BytesIO(src.read_bytes()))).convert('RGB')
        if foc and len(foc) > 2 and foc[2]: im = im.crop((0, 0, im.width, int(im.height * (1 - foc[2]))))
        ax, ay = where(im)
        fx, fy = (foc[0], foc[1]) if foc else (min(max(ax, 0.3), 0.7), min(max(ay, 0.3), 0.6))
        name = key.split('-', 1)[1] if key.split('-', 1)[0] in ('animals', 'plants', 'birds', 'insects', 'invertebrates', 'posts') else key
        cards(im, name, fx, fy); print(f'{key}: tiles redone', flush=True)


def build(keys):
    OUT.mkdir(parents=True, exist_ok=True)
    img_f, cr_f = ROOT / 'content' / 'images.json', ROOT / 'content' / 'photo-credits.json'
    images, credits = json.load(open(img_f)), json.load(open(cr_f))
    for key in keys:
        c = sc.current(key)
        if not c:
            print(f'{key}: no candidate'); continue
        n = (CACHE / key / 'pick').read_text().strip() if (CACHE / key / 'pick').exists() else '1'
        src = CACHE / key / f'source-{n}.bin'
        if not src.exists(): src.write_bytes(fh.download(c).content)
        im = ImageOps.exif_transpose(Image.open(BytesIO(src.read_bytes()))).convert('RGB')
        fxy = CACHE / key / 'focus.json'
        foc = json.load(open(fxy)) if fxy.exists() else None
        if foc and len(foc) > 2 and foc[2]:          # `focus <key> x y trim`: cut that fraction off the bottom (a photographer's watermark)
            im = im.crop((0, 0, im.width, int(im.height * (1 - foc[2]))))
        W, H = im.size
        if W < 2400:
            print(f'{key}: only {W}px after download, skipped'); continue
        name = key.split('-', 1)[1] if key.count('-') and key.split('-', 1)[0] in ('animals', 'plants', 'birds', 'insects', 'invertebrates', 'posts') else key
        ref = f'sections/{name}'
        ax, ay = where(im)
        fx, fy = (foc[0], foc[1]) if foc else (min(max(ax, 0.3), 0.7), min(max(ay, 0.3), 0.6))
        # AVIF and WebP up to 1920 (WebP is only the fallback for browsers without AVIF); 2560 and the original size are AVIF only
        std = [w for w in (1280, 1920) if w <= W]
        avif_extra = [w for w in (2560,) if w <= W] + ([3840] if W >= 3840 else ([W - W % 2] if W > 2800 else []))
        for w in std:
            save(im, OUT / f'{name}-{w}.avif', w, 'avif'); save(im, OUT / f'{name}-{w}.webp', w, 'webp')
        for w in avif_extra: save(im, OUT / f'{name}-{w}.avif', w, 'avif')
        # phone crop, same height, 0.62 wide, centred on the subject
        mim, mx0 = crop_to(im, 0.62, fx, 0.5)
        mw = min(mim.width, 1600)
        mws = [w for w in (640, 1080) if w < mw]
        mavif = [mw]
        for w in mws:
            save(mim, OUT / f'{name}-m-{w}.avif', w, 'avif'); save(mim, OUT / f'{name}-m-{w}.webp', w, 'webp')
        save(mim, OUT / f'{name}-m-{mw}.avif', mw, 'avif')
        cards(im, name, fx, fy)
        images[ref] = dict(w=W, h=H, widths=std, avifWidths=avif_extra, mobile=dict(w=mw, h=H, widths=mws, avifWidths=mavif, x=round(mx0, 4)), cut=False, card=True, og=True, f=round(fy, 2))
        credits[ref] = dict(artist=c['artist'], license=c['license'], licenseUrl=c['licenseUrl'] or c['page'], page=c['page'], title=c['title'])   # public domain files carry no licence URL: link their file page
        img_f.write_text(json.dumps(images, indent=1) + '\n'); cr_f.write_text(json.dumps(credits, indent=1, ensure_ascii=False) + '\n')
        print(f'{ref}: {W}x{H} fx={fx:.2f} fy={fy:.2f} widths={std}+{avif_extra} phone={mws} [{c["license"]}] {c["artist"][:32]}', flush=True)


def main():
    if len(sys.argv) < 2: raise SystemExit(__doc__)
    cmd, args = sys.argv[1], sys.argv[2:]
    keys = args or list(QUERIES)
    if cmd == 'search': search(keys)
    elif cmd == 'alts': alts(keys)
    elif cmd == 'pick': pick(args[0], args[1])
    elif cmd == 'focus':
        (CACHE / args[0]).mkdir(parents=True, exist_ok=True); (CACHE / args[0] / 'focus.json').write_text(json.dumps([float(x) for x in args[1:4]]))
    elif cmd == 'build': build(keys)
    elif cmd == 'cards': redo_cards(keys)
    elif cmd == 'used': print('\n'.join(sorted(used_files())))
    else: raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
