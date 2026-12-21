"""Shared helpers for the cut-out tools: colour theme from the subject, light wrap, sharpening, WebP output.

Used by tools/cutout-articles.py (one cut-out per article), tools/grade-mammals.py and tools/cutout-bird.py (editorial cut-outs).
"""
import colorsys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

# ---------------------------------------------------------------- colour
def rgb_to_hsv(a):
    r, g, b = a[:, 0], a[:, 1], a[:, 2]
    mx, mn = a.max(1), a.min(1)
    d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rc = m & (mx == r); gc = m & (mx == g) & ~rc; bc = m & ~rc & ~gc
    h[rc] = ((g - b)[rc] / d[rc]) % 6
    h[gc] = (b - r)[gc] / d[gc] + 2
    h[bc] = (r - g)[bc] / d[bc] + 4
    return h / 6, np.where(mx > 0, d / np.maximum(mx, 1e-6), 0), mx


def lum(rgb):
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])


def contrast(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def hex2rgb(h):
    return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))


def rgb2hex(c):
    return '#%02x%02x%02x' % tuple(max(0, min(255, round(v * 255))) for v in c)


def hls(h, l, s):
    return colorsys.hls_to_rgb(h % 1.0, l, s)


def theme(rgb, weight):
    """rgb: HxWx3 floats, weight: HxW 0..1 (1 = bird). Deep ground, glow and accent from the bird's own colours."""
    m = weight > 0.9
    px = rgb[m]
    if len(px) > 90000:
        px = px[:: len(px) // 90000]
    h, s, v = rgb_to_hsv(px)
    chroma = (s > 0.22) & (v > 0.2)
    share = float(chroma.mean())
    bright = float(np.mean([lum(p) for p in px[:: max(1, len(px) // 4000)]]))
    w = np.where(chroma, s * v, 0)
    bins = np.zeros(36)
    np.add.at(bins, np.minimum((h * 36).astype(int), 35), w)
    bins = ndi.gaussian_filter1d(bins, 1.1, mode='wrap')
    if share >= 0.12 and bins.sum() > 0:
        i = int(bins.argmax())
        dom = (i + 0.5) / 36
        warm = dom < 0.17 or dom > 0.94           # red, orange, yellow, brown
        far = [(k, bins[k]) for k in range(36) if min((k - i) % 36, (i - k) % 36) >= 5]
        k2, b2 = max(far, key=lambda t: t[1])
        second = (k2 + 0.5) / 36 if b2 > 0.3 * bins[i] else None
        if warm:   # warm bird: a cool ground separates it, its own colour becomes the accent
            accent_h = dom
            cool = [(k, bins[k]) for k in range(36) if 0.45 <= (k + 0.5) / 36 <= 0.75]   # blue bill, teal sheen
            kc, bc = max(cool, key=lambda t: t[1])
            if bc >= 0.35 * bins[i]:
                ground_h = (kc + 0.5) / 36
            else:
                ground_h = min(max(dom + 0.5 if dom < 0.5 else dom - 0.5, 0.5), 0.64)
        else:      # cool bird: a deep ground of the same family, a warm accent
            ground_h = dom
            accent_h = second if (second is not None and (second < 0.17 or second > 0.94)) else 0.085
        sat = 0.52
    else:          # white, grey, black, dull brown: deep slate ground, amber accent
        ground_h, accent_h, sat = 0.56, 0.095, 0.34
    L0 = 0.13 if bright > 0.30 else (0.18 if bright > 0.08 else 0.24)
    ground = hls(ground_h, L0, sat)
    deep = hls(ground_h, L0 * 0.68, sat)
    glow = hls(ground_h, min(0.40, L0 + 0.15), min(0.62, sat + 0.06))
    accent = hls(accent_h, 0.66, 0.88)
    for _ in range(8):   # accent must read on the ground, white copy must read on the glow
        if contrast(accent, ground) >= 4.8:
            break
        accent = hls(accent_h, 0.66 + 0.03 * (_ + 1), 0.88)
    ink = (0.953, 0.969, 0.957)
    while contrast(ink, glow) < 5.0 and sum(glow) > 0.15:
        glow = tuple(c * 0.94 for c in glow)
    return {'ground': rgb2hex(ground), 'deep': rgb2hex(deep), 'glow': rgb2hex(glow), 'accent': rgb2hex(accent)}


def finish(fgc, alpha, th, strength=0.20):
    """light wrap with the glow colour (strength 0 = none), then trim to the visible box"""
    inside = ndi.distance_transform_edt(alpha > 0.5)
    wgt = (np.exp(-inside / 2.6) * strength * (alpha > 0.02))[..., None]
    glow = np.array(hex2rgb(th['glow']))
    out = fgc * (1 - wgt) + glow * wgt
    ys, xs = np.where(alpha > 0.04)
    box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    rgba = (np.dstack([np.clip(out, 0, 1), alpha]) * 255 + 0.5).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA').crop(box)


def sharpen(im):
    r, g, b, a = im.split()
    rgb = Image.merge('RGB', (r, g, b)).filter(ImageFilter.UnsharpMask(radius=1.1, percent=55, threshold=2))
    return Image.merge('RGBA', (*rgb.split(), a))



def save_sizes(im, name, outdir, tall=760, small=0.62, quality=85):
    """full size plus one smaller size, sharpened after resizing; returns (heights, widths)"""
    H = im.height
    sizes = [H] + ([round(H * small)] if H > tall else [])
    ws = []
    for h in sizes:
        v = im if h == H else im.resize((round(im.width * h / H), h), Image.LANCZOS)
        v = sharpen(v)
        v.save(outdir / f'{name}-{h}.webp', 'WEBP', quality=quality, alpha_quality=100, method=6, exact=False)
        ws.append(v.width)
    return sizes, ws


def _hue_hist(rgb, weight):
    m = weight > 0.9
    px = rgb[m]
    if len(px) > 90000:
        px = px[:: len(px) // 90000]
    h, sat, v = rgb_to_hsv(px)
    chroma = (sat > 0.22) & (v > 0.2)
    w = np.where(chroma, sat * v, 0)
    bins = np.zeros(36)
    np.add.at(bins, np.minimum((h * 36).astype(int), 35), w)
    return ndi.gaussian_filter1d(bins, 1.1, mode='wrap'), float(chroma.mean())


def title_gradient(rgb, weight):
    """two colours (dark, bright) for a headline, taken from the animal's own fur or skin;
    None when the animal is grey, black or white (the habitat's accent is used instead)"""
    bins, share = _hue_hist(rgb, weight)
    if share < 0.22 or bins.sum() == 0:
        return None
    hue = (int(bins.argmax()) + 0.5) / 36
    if 0.55 <= hue <= 0.74:   # blue sheen on black fur or feathers (siamang, crows): a vivid blue headline looks wrong, the habitat accent is used instead
        return None
    return {'lo': rgb2hex(hls(hue, 0.47, 0.86)), 'hi': rgb2hex(hls(hue, 0.68, 0.96))}


def theme_plant(rgb, weight):
    """dark green glass theme for a plant page; the accent comes from a flower, fruit or bright leaf"""
    bins, share = _hue_hist(rgb, weight)
    green = 0.33
    accent_h = 0.22     # fresh lime by default
    if share >= 0.12 and bins.sum() > 0:
        dom = (int(bins.argmax()) + 0.5) / 36
        if 0.18 <= dom <= 0.50:
            green = 0.33 + (dom - 0.33) * 0.35
        else:
            accent_h = dom
    ground = hls(green, 0.08, 0.40)
    deep = hls(green, 0.05, 0.40)
    glow = hls(green, 0.17, 0.45)
    accent = hls(accent_h, 0.70, 0.85)
    ink = (0.953, 0.969, 0.957)
    while contrast(ink, glow) < 6.0 and sum(glow) > 0.1:
        glow = tuple(c * 0.94 for c in glow)
    return {'ground': rgb2hex(ground), 'deep': rgb2hex(deep), 'glow': rgb2hex(glow), 'accent': rgb2hex(accent)}


def ambient(img, ground_hex, size=960, blur=5, mix=0.42, dark=0.5, quality=62):
    """a darkened, out-of-focus copy of a photo, pulled toward the theme's ground colour: the backdrop behind a glass panel"""
    from PIL import ImageEnhance
    s = img.convert('RGB')
    s.thumbnail((size, size))
    s = s.filter(ImageFilter.GaussianBlur(blur))
    s = ImageEnhance.Brightness(ImageEnhance.Color(s).enhance(1.1)).enhance(dark)
    g = Image.new('RGB', s.size, tuple(round(c * 255) for c in hex2rgb(ground_hex)))
    return Image.blend(s, g, mix)


def detect_cut_sides(alpha, band=3, share=0.04):
    """sides of a tight crop where the subject runs into the edge (the photo frame cut it): [left, right, top, bottom]"""
    h, w = alpha.shape
    solid = alpha > 0.85
    need_v, need_h = max(8, share * h), max(8, share * w)
    return [solid[:, :band].sum() >= need_v, solid[:, -band:].sum() >= need_v, solid[:band, :].sum() >= need_h, solid[-band:, :].sum() >= need_h]


def fade_cut_sides(alpha, sides, frac=0.07):
    """dissolve the subject toward each cut side instead of ending in a straight line"""
    h, w = alpha.shape
    out = alpha.copy()
    def ramp(n, k):
        t = np.clip(np.arange(n) / max(k, 1.0), 0, 1)
        return t * t * (3 - 2 * t)
    left, right, top, bottom = sides
    if left:
        out *= ramp(w, max(12, frac * w))[None, :]
    if right:
        out *= ramp(w, max(12, frac * w))[::-1][None, :]
    if top:
        out *= ramp(h, max(12, frac * h))[:, None]
    if bottom:
        out *= ramp(h, max(12, frac * h))[::-1][:, None]
    return out


def looks_like_page(img, margin=0.03, lum_min=0.86, spread_max=0.10):
    """True for a scan or drawing on a pale page (border strip is near white and even): an illustration, not a photograph"""
    a = np.asarray(img.convert('L').resize((240, 240)), dtype=np.float64) / 255
    m = max(2, round(240 * margin))
    strip = np.concatenate([a[:m].ravel(), a[-m:].ravel(), a[:, :m].ravel(), a[:, -m:].ravel()])
    return bool(strip.mean() > lum_min and strip.std() < spread_max)
