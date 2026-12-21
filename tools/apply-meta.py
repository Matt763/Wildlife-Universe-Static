#!/usr/bin/env python3
"""Copy the card and search text written during the article rewrite into content/posts.json.

    python3 tools/apply-meta.py            # dry run: show what would change
    python3 tools/apply-meta.py --write    # write content/posts.json

Each writer puts these lines in notes/rewrite-log/<slug>.md (writers never edit posts.json, so parallel writers cannot clash):
    META description: one or two whole sentences, 155 characters or fewer (search results and link previews)
    META excerpt: one or two whole sentences, 170 characters or fewer (cards and the article hero)
    META title: ...   (only when the old title is broken)
    META iucn: XX     (only when the current IUCN Red List category differs from the old one)
posts.json stays in its compact format (no spaces, UTF-8, no trailing newline).
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POSTS = ROOT / 'content' / 'posts.json'
LOGS = ROOT / 'notes' / 'rewrite-log'
CODES = {'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'EX', 'EW', 'NE'}
LIMITS = {'description': 155, 'excerpt': 170, 'title': 90}


def read_meta(slug):
    f = LOGS / f'{slug}.md'
    if not f.exists():
        return {}
    out = {}
    for m in re.finditer(r'^\s*[-*]?\s*META (description|excerpt|title|iucn):\s*(.+?)\s*$', f.read_text(encoding='utf8'), re.M):
        out[m.group(1)] = m.group(2).strip().strip('"')
    return out


def problems(meta):
    """Rule breaks in a META block; an empty list means it can be applied."""
    out = []
    for k in ('description', 'excerpt'):
        if k not in meta:
            out.append(f'no META {k} line')
    for k, v in meta.items():
        if k == 'iucn':
            if v not in CODES:
                out.append(f'iucn "{v}" is not a Red List code')
            continue
        if len(v) > LIMITS[k]:
            out.append(f'{k} is {len(v)} characters, limit {LIMITS[k]}')
        if re.search(r'[—–]', v):
            out.append(f'{k} has a dash')
        if k != 'title' and not re.search(r'[.!?]$', v):
            out.append(f'{k} does not end a sentence')
    return out


def main():
    write = '--write' in sys.argv
    raw = POSTS.read_text(encoding='utf8')
    posts = json.loads(raw)
    changed, bad = 0, 0
    for p in posts:
        meta = read_meta(p['slug'])
        if not meta:
            continue
        errs = problems(meta)
        if errs:
            bad += 1
            print(f'SKIP {p["slug"]}: {"; ".join(errs)}')
            continue
        diff = {k: v for k, v in meta.items() if p.get(k) != v}
        if diff:
            changed += 1
            p.update(diff)
            print(f'{p["slug"]}: {", ".join(sorted(diff))}')
    print(f'{changed} articles to update, {bad} skipped')
    if write and changed:
        POSTS.write_text(json.dumps(posts, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
        print('wrote', POSTS.relative_to(ROOT))


if __name__ == '__main__':
    main()
