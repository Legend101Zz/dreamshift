// Regression tests for skipping remote overwrites on active to-do Title/Notes edits (web/issuedraft.ts, #7592).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyRemoteField, initFieldSync, markFieldSynced, shouldSyncField } from './issuedraft.ts';

test('an idle clean field adopts remote updates', () => {
  const s = initFieldSync('agreed baseline');
  assert.equal(shouldSyncField(s, false), true);
  assert.deepEqual(applyRemoteField(s, 'saved by B', false), { value: 'saved by B', lastSynced: 'saved by B' });
});

test('a focused field keeps its text when a remote update arrives (#7592)', () => {
  const cleanFocused = initFieldSync('agreed baseline');
  assert.equal(shouldSyncField(cleanFocused, true), false);
  assert.deepEqual(applyRemoteField(cleanFocused, 'saved by B', true), cleanFocused);

  const dirtyFocused = { ...cleanFocused, value: 'agreed baseline NEW DRAFT' };
  assert.deepEqual(applyRemoteField(dirtyFocused, 'saved by B', true), dirtyFocused);
});

test('an unfocused field with unsaved text is not overwritten by a remote update', () => {
  const dirty = { value: 'agreed baseline NEW DRAFT', lastSynced: 'agreed baseline' };
  assert.equal(shouldSyncField(dirty, false), false);
  assert.deepEqual(applyRemoteField(dirty, 'saved by B', false), dirty);

  // Once saved on blur, normal live sync resumes.
  const synced = markFieldSynced('agreed baseline NEW DRAFT');
  assert.equal(shouldSyncField(synced, false), true);
  assert.deepEqual(applyRemoteField(synced, 'later update', false), { value: 'later update', lastSynced: 'later update' });
});

test('editing Title while Notes updates remotely keeps Title and syncs Notes', () => {
  const title = { value: 'QA Cedar 2 local', lastSynced: 'QA Cedar 2' };
  const notes = initFieldSync('agreed baseline');
  assert.deepEqual(applyRemoteField(title, 'QA Cedar 2', true), title);
  assert.deepEqual(applyRemoteField(notes, 'revision from desktop', false), { value: 'revision from desktop', lastSynced: 'revision from desktop' });

  const issuesSrc = readFileSync(new URL('./Issues.tsx', import.meta.url), 'utf8');
  assert.match(issuesSrc, /applyRemoteField\(cur,\s*i\.text,\s*titleFocused\.current\)/);
  assert.match(issuesSrc, /applyRemoteField\(cur,\s*i\.notes \?\? "",\s*notesFocused\.current\)/);
});
