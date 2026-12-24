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

// ---------- a post taken off the site in the admin app (Unpublish, Delete) ----------
// The app never rewrites posts.json: it leaves content/cms/<slug>.json = {slug, removed: true, title, removedAt, ...} and
// takes the text file away in the same commit. The build must leave that post out, or it would look for a text that is gone.
const GONE = (slug, more = {}) => ({ slug, removed: true, title: slug, removedAt: '2026-12-23T00:00:00.000Z', ...more });

test('a post taken off the site is left out, wherever it stood; the list given is not changed', () => {
  const posts = [P('a'), P('b'), P('c')];
  assert.deepEqual(withCms(posts, [GONE('b')]).map((p) => p.slug), ['a', 'c']);
  assert.deepEqual(withCms(posts, [GONE('a')]).map((p) => p.slug), ['b', 'c']);
  assert.deepEqual(withCms(posts, [GONE('c')]).map((p) => p.slug), ['a', 'b']);
  assert.deepEqual(posts.map((p) => p.slug), ['a', 'b', 'c']);
  // every post taken off: an empty list, not an error
  assert.deepEqual(withCms([P('a')], [GONE('a')]), []);
});

test('a post the app made and then took off is not added; the other files of the folder still count', () => {
  const posts = [P('a'), P('b', { title: 'Old' }), P('c')];
  assert.deepEqual(withCms(posts, [GONE('n')]).map((p) => p.slug), ['a', 'b', 'c']);
  const out = withCms(posts, [GONE('a'), P('b', { title: 'New' }), P('n', { published: '2026-12-01T00:00:00.000Z' })]);
  assert.deepEqual(out.map((p) => p.slug), ['n', 'b', 'c']);
  assert.equal(out[1].title, 'New');
  // nothing of a "taken off" file reaches the site's list
  assert.equal(out.some((p) => 'removed' in p || 'removedAt' in p), false);
});

test('reading the folder: a "taken off" file needs its slug and removed: true, nothing more; anything unclear stops the build', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cms-'));
  try {
    writeFileSync(join(dir, 'a.json'), JSON.stringify(P('a')));
    // as the app writes it for Unpublish (the first date and the FAQ flag are kept for a later publish) and for Delete
    writeFileSync(join(dir, 'b.json'), JSON.stringify(GONE('b', { published: '2026-05-30T14:09:19.752Z', faqOk: true })));
    writeFileSync(join(dir, 'c.json'), JSON.stringify({ slug: 'c', removed: true }));
    const got = cmsEntries(dir);
    assert.deepEqual(got.map((e) => [e.slug, e.removed === true]), [['a', false], ['b', true], ['c', true]]);
    assert.deepEqual(withCms([P('a'), P('b'), P('c'), P('d')], got).map((p) => p.slug), ['a', 'd']);
    // the slug is still the file's name
    writeFileSync(join(dir, 'c.json'), JSON.stringify(GONE('other')));
    assert.throws(() => cmsEntries(dir), /c\.json is not a post's facts/);
    // "removed" is true or it is not there: any other value is not understood, and the build stops rather than guess
    for (const v of [false, 'yes', 1, null]) {
      writeFileSync(join(dir, 'c.json'), JSON.stringify({ ...P('c'), removed: v }));
      assert.throws(() => cmsEntries(dir), /c\.json is not a post's facts/, String(v));
    }
    writeFileSync(join(dir, 'c.json'), JSON.stringify({ slug: 'c', removed: 'true' }));
    assert.throws(() => cmsEntries(dir), /c\.json is not a post's facts/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
