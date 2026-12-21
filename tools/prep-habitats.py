#!/usr/bin/env python3
"""Turn the chosen habitat photographs into the plates the mammal heroes stand in front of.

One-off tool (not part of the site build). The photographs come from Wikimedia Commons (CC BY, CC BY-SA, CC0 or public
domain only); the folder holds one JPEG per plate plus a manifest.json with the credit of each:

    .venv/bin/python tools/prep-habitats.py --src <folder with manifest.json> --pick savanna-1,savanna-2,rainforest-1,...

Writes static/img/habitats/<id>-<width>.webp (1280, 1920, 2560, never above the original) and content/habitats.json,
which lists the plates of each habitat with their credit and the colours the page and tools/grade-mammals.py need:
  ambient  mean colour where the animal stands (lower left), used to grade the cut-out
  haze     how much to lift the animal's blacks (low contrast plate = misty = more)
  accentLo/accentHi  headline colours for grey, black or white animals, taken from the plate
"""
import argparse, colorsys, json, sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutout_lib import hls, rgb2hex  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
NAMES = {
    'savanna': 'African savanna', 'rainforest': 'Tropical rainforest', 'cloud-forest': 'Mountain cloud forest', 'bamboo-forest': 'Bamboo forest',
    'arctic-ice': 'Arctic ice and tundra', 'underwater-blue': 'Open ocean', 'coast': 'Rocky coast', 'desert-dunes': 'Desert',
    'prairie-steppe': 'Prairie and steppe', 'alpine-mountain': 'High mountains', 'boreal-forest': 'Northern forest',
    'temperate-woodland': 'Temperate woodland', 'wetland-river': 'River and wetland', 'outback': 'Australian outback', 'eucalyptus-forest': 'Eucalyptus forest',
    'mangrove-swamp': 'Mangrove swamp', 'pond-forest': 'Forest pond', 'jungle-stream': 'Jungle stream', 'rocky-desert': 'Rocky desert', 'tropical-shore': 'Tropical shore',
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', required=True)
    ap.add_argument('--pick', required=True, help='comma separated plate ids, e.g. savanna-1,rainforest-2 (as in manifest.json "file": <habitat>/<id>.jpg)')
    ap.add_argument('--focus', default='', help='id=percent pairs, horizontal focus when the page crops the plate, e.g. savanna-1=40%%')
    a = ap.parse_args()
    src = Path(a.src)
    man = json.load(open(src / 'manifest.json'))
    byid = {Path(m['file']).stem: m for m in man}
    focus = dict(kv.split('=') for kv in a.focus.split(',') if kv)
    out = ROOT / 'static' / 'img' / 'habitats'
    out.mkdir(parents=True, exist_ok=True)
    habitats = {}
    for pid in [x for x in a.pick.split(',') if x]:
        m = byid[pid]
        hab = m['habitat']
        im = Image.open(src / m['file']).convert('RGB')
        W, H = im.size
        widths = [w for w in (1280, 1920, 2560) if w <= W] or [W]
        for w in widths:
            v = im if w == W else im.resize((w, round(H * w / W)), Image.LANCZOS)
            v.save(out / f'{pid}-{w}.webp', 'WEBP', quality=74, method=6)
        s = im.copy(); s.thumbnail((480, 480))
        arr = np.asarray(s, dtype=np.float64) / 255
        h, w = arr.shape[:2]
        reg = arr[int(h * 0.4):int(h * 0.95), int(w * 0.05):int(w * 0.55)]
        amb = reg.reshape(-1, 3).mean(0)
        luma = reg @ np.array([0.2126, 0.7152, 0.0722])
        haze = float(np.clip(0.11 - luma.std() * 0.30, 0.02, 0.10))
        hh, ll, ss = colorsys.rgb_to_hls(*amb)
        entry = {
            'id': pid, 'w': W, 'h': H, 'widths': widths, 'focus': focus.get(pid, '50%'), 'artist': m['artist'], 'license': m['licence'], 'licenseUrl': m['licence_url'],
            'page': m['page'], 'title': m['title'], 'ambient': rgb2hex(amb), 'haze': round(haze, 3),
            'accentLo': rgb2hex(hls(hh, 0.58, min(0.6, ss + 0.15))), 'accentHi': rgb2hex(hls(hh, 0.82, min(0.7, ss + 0.2))),
        }
        habitats.setdefault(hab, {'name': NAMES.get(hab, hab), 'plates': []})['plates'].append(entry)
        print(f'{pid}: {W}x{H} -> {widths}  ambient {entry["ambient"]} haze {entry["haze"]}')
    (ROOT / 'content' / 'habitats.json').write_text(json.dumps(habitats, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    sys.exit(main())
