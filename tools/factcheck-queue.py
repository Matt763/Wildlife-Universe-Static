#!/usr/bin/env python3
"""Rewritten articles still waiting for an online fact check (notes/factcheck-agent-prompt.md).

    python3 tools/factcheck-queue.py          # count and list
    python3 tools/factcheck-queue.py next 6   # the next 6 slugs to hand to the fact checker

An article is queued when its log (notes/rewrite-log/<slug>.md) has a "## To check" section, says that checks
could not run, or the slug is in notes/rewrite-recheck.txt, and the log has no "FACTCHECKED:" line yet.
Writers stopped searching on 2026-12-08 because web searches are capped per session (200, refilling ~100 an hour).
"""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOGS = ROOT / 'notes' / 'rewrite-log'
RECHECK = ROOT / 'notes' / 'rewrite-recheck.txt'
CLAIMS = ROOT / 'notes' / 'factcheck-claims.txt'


def queue():
    recheck = set(RECHECK.read_text().split()) if RECHECK.exists() else set()
    out = []
    for f in sorted(LOGS.glob('*.md')):
        t = f.read_text(encoding='utf8')
        if re.search(r'^FACTCHECKED:', t, re.M) or not re.search(r'^\s*[-*]?\s*META excerpt:', t, re.M):
            continue  # already checked, or the writer has not finished
        missed = re.search(r"could not run|search (budget|limit)|budget (ran|was) (out|used)|was refused|ran out", t, re.I)
        if f.stem in recheck or missed or re.search(r'^##\s*To check', t, re.M | re.I):
            out.append((0 if (f.stem in recheck or missed) else 1, f.stem))
    return [s for _, s in sorted(out)]


def main():
    q = queue()
    taken = set(CLAIMS.read_text().split()) if CLAIMS.exists() else set()
    if len(sys.argv) > 1 and sys.argv[1] == 'next':
        n = int(sys.argv[2]) if len(sys.argv) > 2 else 6
        pick = [s for s in q if s not in taken][:n]
        with CLAIMS.open('a') as fh:
            fh.write(''.join(s + '\n' for s in pick))
        print(' '.join(pick))
        return
    print(f'{len(q)} waiting ({len([s for s in q if s in taken])} handed out)')
    print(' '.join(q))


if __name__ == '__main__':
    main()
