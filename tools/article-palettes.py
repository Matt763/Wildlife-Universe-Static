#!/usr/bin/env python3
"""Reads one accent colour and one dark ground colour from each article's cover photograph.

Why: the reading area of an article is coloured from the hero. Articles whose hero is a cut-out, a story gradient or a bird theme already carry
those colours in content/*-cutouts.json and content/story-themes.json. The rest (most reptiles, amphibians, fish, insects, trees, shrubs, herbs)
show the cover photograph itself, so the colours come from that photograph.

Output: content/article-palettes.json   { slug: { "a": "#rrggbb" (accent), "d": "#rrggbb" (dark ground), "g": 0|1 (1 = nearly grey photo) } }

Usage (from the project root, with the project venv):
    .venv/bin/python tools/article-palettes.py            # every article that has no hero colours yet, resumable
    .venv/bin/python tools/article-palettes.py --only slug,slug
    .venv/bin/python tools/article-palettes.py --all      # also redo the ones already in the file

Network: one small thumbnail per article (330 px wide Wikimedia thumbnails, 'small' for iNaturalist), one request at a time with a pause between them.
"""
import argparse, io, json, math, re, sys, time
from pathlib import Path
from urllib.parse import urlparse, unquote

import numpy as np
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / 'content'
OUT = CONTENT / 'article-palettes.json'
UA = 'WildlifeUniverseStaticSite/1.0 (article colour palettes from cover photographs; contact via site owner)'
S = requests.Session()
S.headers['User-Agent'] = UA


def load(name, default):
    f = CONTENT / name
    return json.loads(f.read_text('utf8')) if f.exists() else default


def commons_name(url):
    try:
        u = urlparse(url)
        if u.hostname != 'upload.wikimedia.org':
            return None
        parts = [unquote(p) for p in u.path.split('/') if p]
        return parts[-2] if 'thumb' in parts else parts[-1]
    except Exception:
        return None


def thumb_url(p, covers):
    """A small copy of the cover: the same file the page uses, at 330 px."""
    url = p.get('cover') or ''
    name = commons_name(url)
    meta = covers.get(name) if name else None
    if meta and not meta.get('missing'):
        if meta.get('thumb') and meta.get('w', 0) >= 330:
            return meta['thumb'].replace('{w}', '330')
        return meta.get('original') or url
    m = re.search(r'inaturalist-open-data\.s3\.amazonaws\.com/photos/\d+/[a-z]+\.(jpe?g|png)$', url, re.I)
    if m:
        return re.sub(r'/[a-z]+\.(jpe?g|png)$', '/small.' + m.group(1).lower(), url, flags=re.I)
    return url or None


def fetch(url, pause=0.45):
    """GET with backoff: honours Retry-After on 429. One stream at a time keeps Wikimedia happy."""
    for t in range(6):
        try:
            r = S.get(url, timeout=40)
        except requests.RequestException:
            time.sleep(6 * (t + 1)); continue
        if r.status_code == 429 or r.status_code >= 500:
            wait = r.headers.get('Retry-After', '')
            time.sleep(min(int(wait), 120) if wait.isdigit() else 20 * (t + 1)); continue
        if r.status_code != 200:
            return None
        time.sleep(pause)
        return r.content
    return None


def hexc(rgb):
    r, g, b = [int(round(max(0, min(255, v)))) for v in rgb]
    return f'#{r:02x}{g:02x}{b:02x}'


def palette(data):
    """Accent = the most characteristic vivid hue of the photograph; ground = its darker half, kept dark."""
    im = Image.open(io.BytesIO(data)).convert('RGB')
    im.thumbnail((96, 96))
    rgb = np.asarray(im, dtype=np.float32)
    hsv = np.asarray(im.convert('HSV'), dtype=np.float32)
    h, s, v = hsv[..., 0] / 255.0, hsv[..., 1] / 255.0, hsv[..., 2] / 255.0
    H, W = h.shape
    yy, xx = np.mgrid[0:H, 0:W]
    centre = 0.55 + 0.45 * np.exp(-(((xx / W - 0.5) ** 2) + ((yy / H - 0.52) ** 2)) / 0.16)   # the subject is usually near the middle
    tone = np.clip((v - 0.16) / 0.2, 0, 1) * np.clip((0.98 - v) / 0.18, 0, 1)                   # leave out near-black and near-white
    w = (s ** 1.6) * tone * centre
    grey = float(np.average(s, weights=tone + 1e-6)) < 0.13 or float(w.sum()) < 4.0
    flat_rgb = rgb.reshape(-1, 3)
    if grey:
        mid = (tone * centre).reshape(-1)
        a = (flat_rgb * mid[:, None]).sum(0) / max(mid.sum(), 1e-6)
    else:
        bins = 36
        idx = np.minimum((h * bins).astype(int), bins - 1).reshape(-1)
        hist = np.bincount(idx, weights=w.reshape(-1), minlength=bins)
        hist = hist + 0.5 * (np.roll(hist, 1) + np.roll(hist, -1))                              # circular smoothing
        top = int(hist.argmax())
        near = ((idx - top + bins // 2) % bins - bins // 2)
        sel = (np.abs(near) <= 1) * w.reshape(-1)
        a = (flat_rgb * sel[:, None]).sum(0) / max(sel.sum(), 1e-6)
    dark = np.argsort(v.reshape(-1))[: max(12, int(0.4 * v.size))]
    d = flat_rgb[dark].mean(0)
    return hexc(a), hexc(d), int(grey)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--all', action='store_true')
    args = ap.parse_args()

    posts = load('posts.json', [])
    covers = load('covers.json', {})
    mam = load('mammal-cutouts.json', {})
    themed = {
        'birds': set(load('bird-cutouts.json', {})),
        'plants': set(load('plant-cutouts.json', {})),
        'posts': set(load('story-themes.json', {})),
        'Mammals': {k for k, v in mam.items() if v.get('lo')},
        'Reptiles': set(load('reptile-cutouts.json', {})),
        'Amphibians': set(load('amphibian-cutouts.json', {})),
    }
    done = load('article-palettes.json', {})
    only = {x for x in args.only.split(',') if x}
    todo = []
    for p in posts:
        slug = p['slug']
        if only and slug not in only:
            continue
        if not only:
            if p['category'] == 'posts' and slug in themed['posts']:
                continue
            if p['category'] in ('birds', 'plants') and slug in themed[p['category']]:
                continue
            if p.get('label') in ('Mammals', 'Reptiles', 'Amphibians') and slug in themed[p['label']]:
                continue
            if slug in done and not args.all:
                continue
        todo.append(p)
    print(f'{len(todo)} covers to read', flush=True)
    for i, p in enumerate(todo, 1):
        url = thumb_url(p, covers)
        data = fetch(url) if url else None
        if not data:
            print(f'[{i}/{len(todo)}] {p["slug"]}: no image', flush=True)
            continue
        try:
            a, d, g = palette(data)
        except Exception as e:  # a broken file should not stop the run
            print(f'[{i}/{len(todo)}] {p["slug"]}: {e}', flush=True)
            continue
        done[p['slug']] = {'a': a, 'd': d, 'g': g}
        print(f'[{i}/{len(todo)}] {p["slug"]}: {a} {d}{" grey" if g else ""}', flush=True)
        if i % 20 == 0:
            OUT.write_text(json.dumps(done, indent=0, sort_keys=True), 'utf8')
    OUT.write_text(json.dumps(done, indent=0, sort_keys=True), 'utf8')
    print(f'wrote {OUT} ({len(done)} articles)')


if __name__ == '__main__':
    sys.exit(main())
