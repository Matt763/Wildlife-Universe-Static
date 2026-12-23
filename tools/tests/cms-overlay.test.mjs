// node --test tools/tests/cms-overlay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cmsEntries, withCms } from '../../src/lib/cms-overlay.mjs';

const P = (slug, more = {}) => ({ slug, title: slug, category: 'animals', published: '2026-01-01T00:00:00.000Z', ...more });

test('no facts files: the list is the one given', () => {
  const posts = [P('a'), P('b')];
  assert.equal(withCms(posts, []), posts);
  assert.deepEqual(cmsEntries(join(tmpdir(), 'no-such-folder-cms')), []);
});

test('a post that is in posts.json is replaced where it stands; what the CMS does not write is kept', () => {
  const posts = [P('a'), P('b', { title: 'Old', iucn: 'VU', homeSlot: 3 }), P('c')];
  const out = withCms(posts, [P('b', { title: 'New' })]);
  assert.deepEqual(out.map((p) => p.slug), ['a', 'b', 'c']);
  assert.equal(out[1].title, 'New');
  assert.equal(out[1].homeSlot, 3, 'a key the CMS does not know stays');
  assert.equal('iucn' in out[1], false, 'a fact the CMS took away is gone');
  assert.equal(posts[1].title, 'Old', 'the list given is not changed');
});

test('new posts go to the front, the newest first', () => {
  const out = withCms([P('a')], [P('n1', { published: '2026-12-01T00:00:00.000Z' }), P('n2', { published: '2026-12-20T00:00:00.000Z' })]);
  assert.deepEqual(out.map((p) => p.slug), ['n2', 'n1', 'a']);
});

test('reading the folder: files in name order; a file that is not a post stops the build', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cms-'));
  try {
    writeFileSync(join(dir, 'b.json'), JSON.stringify(P('b')));
    writeFileSync(join(dir, 'a.json'), JSON.stringify(P('a')));
    writeFileSync(join(dir, 'notes.txt'), 'x');
    assert.deepEqual(cmsEntries(dir).map((e) => e.slug), ['a', 'b']);
    writeFileSync(join(dir, 'c.json'), JSON.stringify(P('other')));
    assert.throws(() => cmsEntries(dir), /c\.json is not a post's facts/);
    writeFileSync(join(dir, 'c.json'), '{');
    assert.throws(() => cmsEntries(dir), /c\.json is not JSON/);
    writeFileSync(join(dir, 'c.json'), JSON.stringify({ ...P('c'), published: 'soon' }));
    assert.throws(() => cmsEntries(dir), /not a post's facts/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
