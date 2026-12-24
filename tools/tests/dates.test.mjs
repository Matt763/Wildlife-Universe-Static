// The day a reader sees: Dar es Salaam from the day the admin app publishes here, the UTC day for what was there before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayOf, fmtDate } from '../../src/lib/data.mjs';

test('a post published after midnight in Dar es Salaam is that day\'s post', () => {
  assert.equal(dayOf('2026-12-24T22:30:00.000Z'), '2026-12-25');
  assert.equal(fmtDate(new Date('2026-12-24T22:30:00.000Z')), '25 Dec 2026');
  assert.equal(dayOf('2026-12-24T20:59:00.000Z'), '2026-12-24');
});

test('pages from before the admin app keep the day they have always shown', () => {
  assert.equal(dayOf('2026-05-30T22:30:00.000Z'), '2026-05-30');
  assert.equal(fmtDate(new Date('2026-05-30T22:30:00.000Z')), '30 May 2026');
});
