#!/usr/bin/env python3
"""Find a better photograph for a mammal (or reptile, amphibian: add --group reptiles|amphibians) whose cover did not cut out cleanly (cut by the frame, too small, several subjects).

One-off tool (not part of the site build). Needs the venv with rembg (see README) and the BiRefNet weights (U2NET_HOME).

    U2NET_HOME=/var/data/rembg .venv/bin/python tools/alt-source.py try  giant-otter "Giant otter Pteronura brasiliensis" [--keep 2] [--max 8]
    .venv/bin/python tools/alt-source.py apply giant-otter 1            # use candidate 1: master + credit go into place
    .venv/bin/python tools/grade-mammals.py --only giant-otter          # then make the web files

`try` searches Wikimedia Commons (CC BY, CC BY-SA, CC0, public domain; photographs of at least 2000 px), runs each photograph
through the same gates and cut-out as tools/cutout-articles.py and stops after --keep clean ones. Previews (the animal on grey)
land in .cache/alt-src/<slug>/cand<k>.png together with cand<k>.json (the credit). `apply` adds a "source" credit to
content/mammal-cutouts.json, which the article template shows instead of the cover's credit.
"""
import argparse, importlib.util, json, re, shutil, sys, time
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'tools' / file)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


BAD = re.compile(r'skull|skeleton|museum|taxiderm|drawing|illustration|painting|stamp|\bmap\b|range|distribution|cub|baby|juvenile|cage|statue|toy|fur coat|specimen|dead|carcass|hunted|meat|market|pet\b', re.I)


def find(term, fh, want=40):
    seen, out = set(), []
    for flag, extra in (('FQ', 'incategory:"Featured pictures on Wikimedia Commons"|"Quality images"'), ('', 'filew:>2400')):
        d = fh.api(action='query', generator='search', gsrsearch=f'{term} {extra} filetype:bitmap', gsrnamespace=6, gsrlimit=want,
                   prop='imageinfo', iiprop='url|size|mime|extmetadata')
        for pg in d.get('query', {}).get('pages', []):
            ii = (pg.get('imageinfo') or [None])[0]
            if not ii or pg['title'] in seen: continue
            seen.add(pg['title'])
            w, h = ii['width'], ii['height']
            md = ii.get('extmetadata', {})
            lic = fh.clean(md.get('LicenseShortName', {}).get('value'))
            desc = fh.clean(md.get('ImageDescription', {}).get('value'))[:200]
            if ii['mime'] != 'image/jpeg' or max(w, h) < 2000 or min(w, h) < 1300 or not (0.55 <= w / h <= 2.6) or not fh.licence_ok(lic): continue
            if BAD.search(pg['title'][5:] + ' ' + desc): continue
            out.append(dict(title=pg['title'][5:], w=w, h=h, mp=round(w * h / 1e6, 1), fq=bool(flag), url=ii['url'], page=ii['descriptionurl'], license=lic,
                            licenseUrl=fh.clean(md.get('LicenseUrl', {}).get('value')), artist=fh.clean(md.get('Artist', {}).get('value')) or 'Unknown', via='Wikimedia Commons'))
    return sorted(out, key=lambda c: (not c['fq'], -c['mp']))


OV_LIC = {'cc0': 'CC0 1.0', 'pdm': 'Public Domain Mark 1.0'}
OV_SRC = {'flickr': 'Flickr', 'inaturalist': 'iNaturalist', 'wikimedia': 'Wikimedia Commons', 'smithsonian': 'Smithsonian Open Access', 'nypl': 'NYPL', 'geographorg': 'Geograph', 'europeana': 'Europeana', 'rawpixel': 'Rawpixel', 'stocksnap': 'StockSnap', 'animaldiversity': 'Animal Diversity Web'}


def find_openverse(term, fh, pages=2):
    """Openverse (keyless API): CC0, CC BY, CC BY-SA and public-domain photographs only (no NC, no ND: we adapt the photo).
    Wikimedia is left out here, find() already covers it. Anonymous quota is small, so two pages per species."""
    out = []
    for pg in range(1, pages + 1):
        try:
            r = fh.get('https://api.openverse.org/v1/images/', params=dict(q=term, license='cc0,by,by-sa,pdm', category='photograph', extension='jpg', size='large',
                       page_size=40, page=pg, mature='false', excluded_source='wikimedia,wikimedia_audio'), pause=1.0, timeout=60)
            d = r.json()
        except (Exception, SystemExit) as e:
            print('  openverse:', e); break
        for x in d.get('results', []):
            w, h = x.get('width') or 0, x.get('height') or 0
            if max(w, h) < 2000 or min(w, h) < 1300 or not (0.55 <= w / h <= 2.6): continue
            if BAD.search((x.get('title') or '') + ' ' + ' '.join(t['name'] for t in x.get('tags', [])[:12])): continue
            v = x.get('license_version') or ''
            lic = OV_LIC.get(x['license']) or f"CC {x['license'].upper()} {v}".strip()
            out.append(dict(title=x.get('title') or term, w=w, h=h, mp=round(w * h / 1e6, 1), fq=False, url=x['url'], page=x.get('foreign_landing_url') or x['url'], license=lic,
                            licenseUrl=x.get('license_url') or '', artist=x.get('creator') or 'Unknown', via=OV_SRC.get(x.get('source'), (x.get('source') or 'Openverse').title())))
        if not d.get('results') or pg >= d.get('page_count', 1): break
    return out


def try_cmd(a):
    fh = load('fh', 'find-habitat-plates.py')
    ca = load('ca', 'cutout-articles.py')
    from rembg import new_session
    session = new_session('birefnet-general')
    g = ca.GROUPS[a.group]
    d = ROOT / '.cache' / 'alt-src' / a.slug; d.mkdir(parents=True, exist_ok=True)
    cands = find(a.term, fh)
    if not a.commons_only:
        cands = cands + find_openverse(a.term, fh)
        cands.sort(key=lambda c: (not c['fq'], -c['mp']))
    print(f'{len(cands)} candidates for {a.slug}', flush=True)
    got = 0
    for i, c in enumerate(cands[:a.max], 1):
        if got >= a.keep: break
        t0 = time.time()
        try:
            r = fh.download(c, prefer_original=False); r.raise_for_status()
            src = Image.open(BytesIO(r.content)).convert('RGB')
            if max(src.size) > ca.MAX_SIDE:
                k = ca.MAX_SIDE / max(src.size)
                src = src.resize((round(src.width * k), round(src.height * k)), Image.LANCZOS)
            res, why = ca.process(src, session, g)
        except Exception as e:
            print(f'  {i}: ERR {e}', flush=True); time.sleep(5); continue
        time.sleep(2)
        if res is None:
            print(f'  {i}: {why:<18} {c["title"][:70]}', flush=True); continue
        fgc, alpha, _ = res
        ys, xs = np.where(alpha > 0.04)
        rgba = (np.dstack([fgc, alpha]) * 255 + 0.5).astype(np.uint8)
        m = Image.fromarray(rgba, 'RGBA').crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
        got += 1
        m.save(d / f'cand{got}.png')
        prev = Image.new('RGB', (m.width, m.height), (96, 100, 92)); prev.paste(m, mask=m.split()[3])
        prev.thumbnail((900, 700)); prev.save(d / f'cand{got}.jpg', quality=88)
        (d / f'cand{got}.json').write_text(json.dumps(c, indent=1, ensure_ascii=False))
        print(f'  {i}: OK cand{got} {m.width}x{m.height} {time.time() - t0:.0f}s  {c["title"][:50]}  [{c["license"]}] {c["artist"][:24]} via {c.get("via")}', flush=True)


def apply_cmd(a):
    ca = load('ca', 'cutout-articles.py')
    cl = load('cl', 'cutout_lib.py')
    d = ROOT / '.cache' / 'alt-src' / a.slug
    c = json.load(open(d / f'cand{a.k}.json'))
    mdir = ROOT / '.cache' / 'masters' / a.group
    dst = mdir / f'{a.slug}.png'
    if dst.exists() and not (mdir / f'{a.slug}.orig.png').exists():
        shutil.copy(dst, mdir / f'{a.slug}.orig.png')
    shutil.copy(d / f'cand{a.k}.png', dst)
    m = np.asarray(Image.open(dst).convert('RGBA'), dtype=np.float64) / 255
    th = cl.title_gradient(m[..., :3], m[..., 3]) or {}
    jf = ROOT / 'content' / f"{ca.GROUPS[a.group]['singular']}-cutouts.json"
    res = json.load(open(jf))
    res[a.slug] = {'ok': True, 'master': [m.shape[1], m.shape[0]], **th,
                   'source': {k: c.get(k, '') for k in ('artist', 'license', 'licenseUrl', 'page', 'title', 'via')}}
    jf.write_text(json.dumps(res, indent=1, ensure_ascii=False))
    print('applied', a.slug, c['title'])


def main():
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest='cmd', required=True)
    t = sub.add_parser('try'); t.add_argument('slug'); t.add_argument('term'); t.add_argument('--keep', type=int, default=2); t.add_argument('--max', type=int, default=8); t.add_argument('--commons-only', action='store_true'); t.add_argument('--group', default='mammals')
    p = sub.add_parser('apply'); p.add_argument('slug'); p.add_argument('k', type=int); p.add_argument('--group', default='mammals')
    a = ap.parse_args()
    (try_cmd if a.cmd == 'try' else apply_cmd)(a)


if __name__ == '__main__':
    main()
