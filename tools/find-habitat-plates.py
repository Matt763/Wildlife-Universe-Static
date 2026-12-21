#!/usr/bin/env python3
"""Find candidate habitat photographs on Wikimedia Commons and lay them out on contact sheets for a human to judge.

One-off tool (not part of the site build). Only CC BY, CC BY-SA, CC0 and public-domain files qualify, only landscape
photographs at least 2400 px wide (the hero is full-bleed, up to 2560 px).

    .venv/bin/python tools/find-habitat-plates.py search savanna            # list candidates + write .cache/plates/savanna/sheet-*.jpg
    .venv/bin/python tools/find-habitat-plates.py fetch savanna-3 savanna-7 # download the originals + credits into .cache/plates/<habitat>/
Then tools/prep-habitats.py turns the chosen files into the web plates.
"""
import json, re, sys, time, html
from io import BytesIO
from pathlib import Path

import requests
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / '.cache' / 'plates'
API = 'https://commons.wikimedia.org/w/api.php'
UA = 'WildlifeUniverseStaticSite/1.0 (habitat background photographs; contact via site owner)'
S = requests.Session(); S.headers['User-Agent'] = UA

QUERIES = {
    'savanna': ['African savanna landscape acacia grassland', 'Serengeti landscape', 'Maasai Mara plains landscape', 'savanna sunset acacia tree', 'Amboseli landscape', 'Kruger savanna landscape'],
    'rainforest': ['tropical rainforest interior', 'rainforest jungle river', 'Borneo rainforest', 'Amazon rainforest', 'tropical forest canopy mist', 'Sumatra rainforest'],
    'cloud-forest': ['cloud forest mist', 'montane forest mist Uganda', 'Bwindi forest', 'Virunga forest', 'misty mountain forest moss'],
    'bamboo-forest': ['bamboo forest', 'bamboo grove path', 'Sichuan bamboo forest mist'],
    'arctic-ice': ['Arctic sea ice landscape', 'Arctic tundra landscape', 'Svalbard landscape ice', 'Greenland iceberg sea', 'polar landscape snow ice', 'Antarctic ice landscape'],
    'underwater-blue': ['underwater blue open ocean sunbeams', 'blue water ocean surface underwater', 'open ocean underwater light rays', 'underwater blue water diver view'],
    'coast': ['rocky coast sea landscape', 'rocky shoreline kelp', 'coastal rocks sea sunset', 'California coast rocks waves', 'Alaska coast shoreline', 'Pacific coast rocky beach'],
    'desert-dunes': ['desert dunes landscape sunrise', 'Sahara dunes', 'Namib desert dunes', 'desert landscape sand dunes light', 'Wadi Rum desert'],
    'prairie-steppe': ['prairie grassland landscape', 'steppe grassland landscape', 'Great Plains grass landscape', 'Mongolia steppe landscape', 'short grass prairie sky'],
    'alpine-mountain': ['alpine mountain landscape rocky', 'Himalaya landscape rocks', 'Andes landscape high plateau', 'Rocky Mountains alpine meadow', 'Tibetan plateau landscape', 'Patagonia mountains landscape'],
    'boreal-forest': ['boreal forest taiga', 'spruce forest lake landscape', 'taiga forest snow', 'northern forest autumn lake', 'Yellowstone forest meadow'],
    'temperate-woodland': ['deciduous forest woodland', 'beech forest sunlight', 'oak woodland path', 'forest autumn sunlight trees', 'woodland meadow edge'],
    'wetland-river': ['river wetland landscape', 'marsh reeds river bank', 'Pantanal river', 'slow river forest bank', 'wetland lake reeds sunrise', 'river landscape riverbank vegetation'],
    'outback': ['Australian outback landscape', 'red earth outback plain', 'Australian bush plain sunset', 'Australia desert scrub landscape'],
    'eucalyptus-forest': ['eucalyptus forest', 'Tasmania forest', 'Australian eucalypt woodland', 'gum trees forest Australia light'],
    # reptiles and amphibians (the mirror hero): dark, wet, low-key scenes
    'mangrove-swamp': ['mangrove forest water roots', 'cypress swamp dusk', 'Everglades swamp sunset', 'mangrove tidal channel', 'bayou swamp moss trees'],
    'pond-forest': ['forest pond still water reflection', 'pond lily pads dusk', 'woodland pond reeds morning', 'quiet pond trees reflection'],
    'jungle-stream': ['jungle stream rocks moss', 'rainforest creek moss stones', 'tropical stream waterfall forest', 'forest stream mossy rocks'],
    'rocky-desert': ['Sonoran desert saguaro landscape', 'Mojave desert rocks landscape', 'rocky desert canyon dusk', 'Arizona desert landscape evening'],
    'tropical-shore': ['tropical beach dusk sea', 'Galapagos coast lava rocks', 'turtle nesting beach evening', 'volcanic rocky shore tropical'],
}
OK_LIC = re.compile(r'^(CC BY(-SA)? [0-9.]+( [A-Za-z]+)?|CC0.*|Public domain|PD.*|CC BY(-SA)? [0-9.]+ .*)$', re.I)


def get(url, tries=9, pause=2.0, quiet=False, **kw):
    """GET with backoff: honours Retry-After on 429 and retries dropped connections. One download stream at a time keeps Wikimedia happy."""
    for t in range(tries):
        try:
            r = S.get(url, timeout=kw.pop('timeout', 300), **kw)
        except requests.RequestException:
            time.sleep(10 * (t + 1)); continue
        if r.status_code == 429 or r.status_code >= 500:
            wait = r.headers.get('Retry-After', '')
            time.sleep(min(int(wait), 180) if wait.isdigit() else 30 * (t + 1)); continue
        time.sleep(pause)
        return r
    raise SystemExit(f'giving up on {url}')


def thumb_url(url, width):
    """upload.wikimedia.org serves standard thumbnail sizes (1280, 1920, 3840 ...) from a separate, far more generous pool than the originals"""
    u = url.split('?')[0]
    m = re.match(r'(https://upload\.wikimedia\.org/wikipedia/commons)/(\w/\w\w)/(.+)$', u)
    return f'{m.group(1)}/thumb/{m.group(2)}/{m.group(3)}/{width}px-{m.group(3)}' if m else url


def download(c, prefer_original=True):
    """best copy of a Commons candidate: the 3840 px thumbnail when the original is bigger, else the original, else the 1920 thumbnail when the original is throttled"""
    url = c['url']
    if 'upload.wikimedia.org' not in url:
        return get(url)
    if c['w'] >= 3840 or not prefer_original:
        return get(thumb_url(url, 3840 if c['w'] >= 3840 else 1920))
    try:
        r = S.get(url, timeout=300)
        if r.status_code == 200:
            time.sleep(2.0); return r
    except requests.RequestException:
        pass
    return get(thumb_url(url, 1920))


def clean(s):
    return html.unescape(re.sub(r'<[^>]+>', '', s or '')).strip()


def licence_ok(lic):
    l = (lic or '').strip()
    if re.search(r'\bNC\b|\bND\b|non-?commercial|no derivatives', l, re.I):
        return False
    return bool(re.match(r'(CC[ -]BY(-SA)?|CC0|Public domain|PD|Attribution)', l, re.I))


def api(**p):
    p.update(format='json', formatversion='2')
    for attempt in range(6):
        r = S.get(API, params=p, timeout=60)
        if r.status_code == 429:
            time.sleep(8 * (attempt + 1)); continue
        r.raise_for_status()
        return r.json()
    raise SystemExit('Commons keeps answering 429')


ANIMAL = re.compile(r'\b(zebra|lion|lioness|elephant|rhino|rhinoceros|buffalo|bird|duck|goose|swan|heron|eagle|owl|kingfisher|tortoise|turtle|warthog|giraffe|antelope|impala|wildebeest|gnu|deer|bear|wolf|fox|cat|dog|horse|cow|cattle|sheep|goat|camel|monkey|ape|gorilla|chimp|tiger|leopard|cheetah|hippo|crocodile|snake|lizard|frog|butterfly|bee|insect|spider|fish|whale|dolphin|seal|penguin|person|people|man|woman|tourist|hiker|climber|boat|ship|car|vehicle|jeep|road|village|house|building|church|city|town|bridge|tent|camp|portrait)s?\b', re.I)


def candidates(habitat, want=24, queries=None, skip=()):
    seen, out = set(skip), []
    for q in (queries or QUERIES[habitat]):
        for flag, extra in (('FQ', 'incategory:"Featured pictures on Wikimedia Commons"|"Quality images"'), ('', 'filew:>2800')):
            d = api(action='query', generator='search', gsrsearch=f'{q} {extra} filetype:bitmap', gsrnamespace=6, gsrlimit=40,
                    prop='imageinfo', iiprop='url|size|mime|extmetadata', iiurlwidth=520)
            for pg in d.get('query', {}).get('pages', []):
                ii = (pg.get('imageinfo') or [None])[0]
                if not ii or pg['title'] in seen: continue
                seen.add(pg['title'])
                w, h = ii['width'], ii['height']
                md = ii.get('extmetadata', {})
                lic = clean(md.get('LicenseShortName', {}).get('value'))
                desc = clean(md.get('ImageDescription', {}).get('value'))[:160]
                if ii['mime'] not in ('image/jpeg', 'image/png') or w < 2400 or not (1.3 <= w / h <= 2.4) or not licence_ok(lic):
                    continue
                if ANIMAL.search(pg['title'][5:] + ' ' + desc):
                    continue
                out.append(dict(title=pg['title'], w=w, h=h, mp=round(w * h / 1e6, 1), licence=lic, licence_url=clean(md.get('LicenseUrl', {}).get('value')),
                                artist=clean(md.get('Artist', {}).get('value')) or 'Unknown', page=ii['descriptionurl'], url=ii['url'], thumb=ii['thumburl'], desc=desc, fq=bool(flag)))
        time.sleep(0.5)
    # at most 3 per photographer, featured/quality first, then bigger files
    per, res = {}, []
    for c in sorted(out, key=lambda c: (not c['fq'], -c['mp'])):
        k = c['artist'][:30]
        if per.get(k, 0) >= 3: continue
        per[k] = per.get(k, 0) + 1; res.append(c)
    return res[:want]


def sheet(habitat, cands, per=12, start=0, tag='sheet'):
    d = OUT / habitat; d.mkdir(parents=True, exist_ok=True)
    font = ImageFont.load_default(size=15)
    pages = []
    for s in range(0, len(cands), per):
        chunk = cands[s:s + per]
        tw, th, cols = 520, 300, 3
        rows = (len(chunk) + cols - 1) // cols
        img = Image.new('RGB', (cols * tw, rows * (th + 26)), '#111')
        dr = ImageDraw.Draw(img)
        for i, c in enumerate(chunk):
            try:
                im = Image.open(BytesIO(get(c['thumb'], pause=0.6).content)).convert('RGB')
            except Exception as e:
                print('thumb failed', c['title'], e); continue
            im.thumbnail((tw, th))
            x, y = (i % cols) * tw, (i // cols) * (th + 26)
            img.paste(im, (x, y))
            dr.text((x + 4, y + th + 4), f"{habitat}-{start + s + i + 1}  {c['mp']}MP  {c['licence']}{'  FQ' if c.get('fq') else ''}", fill='#fff', font=font)
            time.sleep(0.25)
        p = d / f'{tag}-{s // per + 1}.jpg'
        img.save(p, quality=84); pages.append(p)
    return pages


def main():
    if len(sys.argv) < 3: raise SystemExit(__doc__)
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == 'search':
        for hab in args:
            c = candidates(hab)
            (OUT / hab).mkdir(parents=True, exist_ok=True)
            (OUT / hab / 'candidates.json').write_text(json.dumps(c, indent=1, ensure_ascii=False))
            print(f'{hab}: {len(c)} candidates')
            for i, x in enumerate(c, 1): print(f"  {hab}-{i}: {x['mp']}MP {x['licence']:<14} {x['title'][5:70]} | {x['desc'][:60]}")
            print('  sheets:', *[str(p) for p in sheet(hab, c)])
    elif cmd == 'more':   # more <habitat> "query" "query" ...: append new candidates, numbered after the existing ones
        hab, qs = args[0], args[1:]
        f = OUT / hab / 'candidates.json'
        old = json.load(open(f)) if f.exists() else []
        new = candidates(hab, want=24, queries=qs, skip={c['title'] for c in old})
        f.write_text(json.dumps(old + new, indent=1, ensure_ascii=False))
        print(f'{hab}: +{len(new)} (numbers {len(old) + 1}-{len(old) + len(new)})')
        for i, x in enumerate(new, len(old) + 1): print(f"  {hab}-{i}: {x['mp']}MP {x['licence']:<14} {x['title'][5:70]} | {x['desc'][:60]}")
        print('  sheets:', *[str(p) for p in sheet(hab, new, start=len(old), tag=f'more{len(old)}')])
    elif cmd == 'fetch':
        for pid in args:
            hab, n = pid.rsplit('-', 1)
            c = json.load(open(OUT / hab / 'candidates.json'))[int(n) - 1]
            f = OUT / hab / f'{pid}.jpg'
            r = download(c); r.raise_for_status()
            Image.open(BytesIO(r.content)).convert('RGB').save(f, quality=94)
            man = OUT / 'manifest.json'
            m = json.load(open(man)) if man.exists() else []
            m = [x for x in m if Path(x['file']).stem != pid]
            m.append(dict(file=f'{hab}/{pid}.jpg', habitat=hab, artist=c['artist'], licence=c['licence'], licence_url=c['licence_url'], page=c['page'], title=c['title'][5:]))
            man.write_text(json.dumps(m, indent=1, ensure_ascii=False))
            print('saved', f, c['w'], 'x', c['h'], c['licence'], c['artist'][:50]); time.sleep(1.5)


if __name__ == '__main__':
    main()
