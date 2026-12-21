#!/usr/bin/env python3
"""Compare a rewritten article with its original (notes/specs/2026-12-08-article-rewrite-brief.md).

    python3 tools/check-rewrite.py <slug> [<slug> ...]

Original: .cache/posts-original/<slug>.html   Rewrite: content/posts/<slug>.html
Prints words, reading grade, long sentences, headings, numbers that disappeared, and structure checks.
Exit code 1 when a hard rule fails (structure, classification, images, tables, grade over 8.5, sentences over 25 words).
"""
import html, importlib.util, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


# AI tells from the humanizer skill (Wikipedia "Signs of AI writing") and stop-slop: stock words, staged contrasts,
# throat-clearing and sales language. A few can be fine on their own; many in one article read as machine-written.
TELLS = [
    r'delv(e|es|ing)', r'tapestr(y|ies)', r'testament', r'pivotal', r'crucial(ly)?', r'intricat(e|ely|acies)', r'showcas(e|es|ed|ing)',
    r'underscor(e|es|ed|ing)', r'vibrant', r'meticulous(ly)?', r'garner(s|ed)?', r'interplay', r'bolster(s|ed)?', r'enduring',
    r'nestled', r'in the heart of', r'breathtaking', r'stunning(ly)?', r'renowned', r'remarkabl(e|y)', r'extraordinar(y|ily)',
    r'fascinating', r'truly', r'genuinely', r'incredibl(e|y)', r'profound(ly)?', r'symphony', r'realm', r'unveil(s|ed|ing)?',
    r'not (just|merely|only|simply)', r"(isn't|is not|aren't|are not|wasn't|was not) (just|merely|simply)", r'more than (just|merely)',
    r'serves? as', r'stands? as', r'plays? an? (key|vital|crucial|pivotal|important|central) role', r"(it is|it's) worth noting",
    r'it is important to note', r'importantly', r'in conclusion', r"let's", r"here's", r'when it comes to', r'at its core',
    r"in today's", r'a world where', r'the truth is', r'it turns out', r'embark(s|ed)?', r'navigat(e|es|ing) the', r'landscape of',
]
TELL_RE = re.compile(r'(?<![\w-])(' + '|'.join(TELLS) + r')(?![\w-])', re.I)


def text_of(h):
    h = re.sub(r'<(table|figure)[\s\S]*?</\1>', ' ', h)
    h = re.split(r'<h2[^>]*>[^<]*(?:Sources|References)\b', h)[0]
    h = re.sub(r'<h2[^>]*>[^<]*Scientific Classification[^<]*</h2>\s*<ul>[\s\S]*?</ul>', ' ', h, flags=re.I)
    h = re.sub(r'</(p|li|h[1-6]|blockquote)>', '.\n', h)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))).strip()


def sentences(t):
    t = re.sub(r'\b(e\.g|i\.e|etc|approx|ca|cf|vs|Dr|Mr|Mrs|Ms|St|Mt|No|sp|spp|var|subsp)\.', lambda m: m.group(0).replace('.', '§'), t)
    t = re.sub(r'\b([A-Z])\.(?=\s*[a-z])', r'\1§', t)  # "T. g. gelada"
    out = [s.strip() for s in re.split(r'(?<=[.!?])\s+', t) if s.strip()]
    return [s for s in out if re.search(r'[A-Za-z]', s) and s not in ('.',)]


def syllables(w):
    w = w.lower().strip("'")
    n = len(re.findall(r'[aeiouy]+', w))
    if w.endswith('e') and not w.endswith(('le', 'ee')) and n > 1:
        n -= 1
    return max(1, n)


def grade(t):
    ss = sentences(t)
    ws = re.findall(r"[A-Za-z][A-Za-z'-]*", t)
    if not ss or not ws:
        return 0.0, ss, ws
    g = 0.39 * len(ws) / len(ss) + 11.8 * sum(syllables(w) for w in ws) / len(ws) - 15.59
    return g, ss, ws


def numbers(h):
    t = html.unescape(re.sub(r'<[^>]+>', ' ', h))
    return {n.replace(',', '') for n in re.findall(r'(?<![\w.])\d[\d,]*(?:\.\d+)?', t) if len(n.replace(',', '')) >= 2 or n not in '0123456789'}


def h2s(h):
    return [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', x))).strip() for x in re.findall(r'<h2[^>]*>([\s\S]*?)</h2>', h)]


def classification(h):
    m = re.search(r'<h2[^>]*>[^<]*Scientific Classification[^<]*</h2>\s*<ul>([\s\S]*?)</ul>', h, re.I)
    if not m:
        return None
    return re.findall(r'<li>\s*(?:<p>)?\s*<strong>([A-Za-z]+):?</strong>', m.group(1))


def check(slug):
    new = (ROOT / 'content' / 'posts' / f'{slug}.html').read_text(encoding='utf8')
    orig = ROOT / '.cache' / 'posts-original' / f'{slug}.html'
    old = orig.read_text(encoding='utf8') if orig.exists() else new  # a new article (no original) is compared with itself
    fails = []
    go, _, wo = grade(text_of(old))
    gn, sn, wn = grade(text_of(new))
    long = [s for s in sn if len(s.split()) > 25]
    avg = len(wn) / max(1, len(sn))
    print(f'== {slug}')
    print(f'words {len(wo)} -> {len(wn)} ({100 * len(wn) // max(1, len(wo))}%)   grade {go:.1f} -> {gn:.1f}   avg sentence {avg:.1f} words   sentences over 25 words: {len(long)}')
    if gn > 8.5:
        fails.append(f'reading grade {gn:.1f} is over 8.5')
    if long:
        fails.append(f'{len(long)} sentences over 25 words')
        for s in long[:6]:
            print('   long:', s[:160])
    ho, hn = h2s(old), h2s(new)
    if ho != hn:
        print('   headings old:', ' | '.join(ho))
        print('   headings new:', ' | '.join(hn))
    for must in ('Scientific Classification', 'Conclusion'):
        if any(must in x for x in ho) and not any(must in x for x in hn):
            fails.append(f'heading "{must}" missing')
    co, cn = classification(old), classification(new)
    if co is not None and co != cn:
        fails.append(f'classification list changed: {co} -> {cn}')
    for tag in ('img', 'figure', 'table'):
        a, b = len(re.findall(f'<{tag}\\b', old)), len(re.findall(f'<{tag}\\b', new))
        if a != b:
            fails.append(f'{tag} count {a} -> {b}')
    if re.search(r'<a\b', new.split('Sources')[0]):
        fails.append('the rewrite contains its own links (the build adds them)')
    if re.search(r'<(html|body|h1|script|style)\b|style="', new):
        fails.append('page-level tags or inline styles in the fragment')
    prose = text_of(new)
    dashes = len(re.findall(r'[\u2014\u2013]', prose))
    if dashes:
        fails.append(f'{dashes} em/en dashes in the prose')
        for m in list(re.finditer(r'[^.]{0,50}[\u2014\u2013][^.]{0,30}', prose))[:4]:
            print('   dash:', m.group(0).strip())
    tells = [m.group(0) for m in TELL_RE.finditer(prose)]
    limit = max(3, round(len(wn) / 1000 * 1.2))
    print(f'   AI tells: {len(tells)} (limit {limit})' + (f' -> {", ".join(sorted(set(t.lower() for t in tells)))}' if tells else ''))
    if len(tells) > limit:
        fails.append(f'{len(tells)} AI-tell words or phrases, limit {limit}')
    amp = [x for x in hn if '&' in x and 'Sources' not in x]
    if amp:
        fails.append(f'"&" in headings: {amp[:3]}')
    if not (ROOT / 'notes' / 'rewrite-log' / f'{slug}.md').exists():
        fails.append('no log file notes/rewrite-log/<slug>.md')
    else:
        spec = importlib.util.spec_from_file_location('apply_meta', ROOT / 'tools' / 'apply-meta.py')
        am = importlib.util.module_from_spec(spec); spec.loader.exec_module(am)
        meta = am.read_meta(slug)
        for e in am.problems(meta):
            fails.append(f'log META: {e}')
        tm = [m.group(0) for k in ('description', 'excerpt') for m in TELL_RE.finditer(meta.get(k, ''))]
        if tm or re.match(r'(Discover|Explore|Learn|Uncover|Dive)\b', meta.get('description', '')):
            fails.append(f'log META reads like an advert: {tm or meta.get("description", "")[:40]}')
    lost = sorted(numbers(old) - numbers(new), key=lambda x: (len(x), x))
    print(f'   numbers in the old text missing from the new: {len(lost)}' + (f' -> {", ".join(lost[:60])}' if lost else ''))
    bo = {k: len(re.findall(f'<blockquote class="{k}"', old)) for k in ('wu-funfact', 'wu-inspiration', 'wu-story')}
    bn = {k: len(re.findall(f'<blockquote class="{k}"', new)) for k in bo}
    print(f'   boxes old {bo} new {bn}')
    for f in fails:
        print('   FAIL:', f)
    return not fails


if __name__ == '__main__':
    ok = all([check(s) for s in sys.argv[1:]])
    sys.exit(0 if ok else 1)
