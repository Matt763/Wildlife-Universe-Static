#!/usr/bin/env python3
"""Where the article rewrite stands (notes/specs/2026-12-08-article-rewrite-brief.md).

    python3 tools/rewrite-status.py            # counts per state and category
    python3 tools/rewrite-status.py next 16    # the next 16 pending slugs, in rollout order
    python3 tools/rewrite-status.py failing    # rewritten articles that fail tools/check-rewrite.py
    python3 tools/rewrite-status.py claim a b  # mark slugs as handed to a writer (notes/rewrite-claims.txt), so `next` skips them

States: pending (identical to the backup in .cache/posts-original), done (changed, passes the checker), failing (changed, fails).
Rollout order: posts, animals, birds, insects, plants; the three broken imports are handled on their own.
"""
import json, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORDER = ['posts', 'animals', 'birds', 'insects', 'invertebrates', 'plants']
BROKEN = {'why-elephants-do-wallowing', 'iberian-lynx', 'narwhal'}
CLAIMS = ROOT / 'notes' / 'rewrite-claims.txt'


def claimed():
    return set(CLAIMS.read_text().split()) if CLAIMS.exists() else set()


def posts():
    p = json.loads((ROOT / 'content' / 'posts.json').read_text(encoding='utf8'))
    return sorted(p, key=lambda x: (ORDER.index(x['category']) if x['category'] in ORDER else 9, x.get('label') or '', x['slug']))


def changed(slug):
    a = (ROOT / '.cache' / 'posts-original' / f'{slug}.html').read_bytes()
    b = (ROOT / 'content' / 'posts' / f'{slug}.html').read_bytes()
    return a != b


def passes(slug):
    r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'check-rewrite.py'), slug], capture_output=True, text=True)
    return r.returncode == 0


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'summary'
    ps = posts()
    if cmd == 'claim':
        with CLAIMS.open('a') as f:
            f.write(''.join(s + '\n' for s in sys.argv[2:]))
        return
    if cmd == 'next':
        n = int(sys.argv[2]) if len(sys.argv) > 2 else 16
        c = claimed()
        print('\n'.join([p['slug'] for p in ps if p['slug'] not in BROKEN and p['slug'] not in c and not changed(p['slug'])][:n]))
        return
    states = {}
    for p in ps:
        s = p['slug']
        states[s] = ('failing' if not passes(s) else 'done') if changed(s) else 'pending'
    if cmd == 'failing':
        print('\n'.join(s for s, v in states.items() if v == 'failing'))
        return
    by = {}
    for p in ps:
        by.setdefault(p['category'], {}).setdefault(states[p['slug']], 0)
        by[p['category']][states[p['slug']]] += 1
    tot = {}
    for v in states.values():
        tot[v] = tot.get(v, 0) + 1
    print('total', tot)
    for c in ORDER:
        print(f'  {c:8}', by.get(c, {}))


if __name__ == '__main__':
    main()
