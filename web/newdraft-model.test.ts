// Explicit model/options chosen on a New task draft survive reopening and failed starts, and clear on submit (#7594).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_PICK, isModelOffered } from './defaultModel.ts';
import { interruptedStart, openDraft, readWaiting, rescueStart, saveDraft, saveWaiting, write, type DraftModel } from './newdraft.ts';

test('reopening a saved draft restores its explicit model, traits, and autoMode, and clears them when discarded (#7594)', () => {
  saveDraft();
  saveWaiting([]);

  const model: DraftModel = {
    pick: { provider: 'claude', model: 'haiku-5-5' },
    traits: { effort: 'low', fastMode: true },
  };
  saveDraft('QA model draft', 'Docs', '~/outputs', undefined, undefined, model);
  assert.deepEqual(openDraft([]), {
    text: 'QA model draft',
    project: 'Docs',
    folder: '~/outputs',
    model,
  });

  // Clearing / submitting the draft resets to default (no lingering model override for the next new task).
  saveDraft();
  assert.deepEqual(openDraft([]), { text: '', project: null });

  // Automatic route mode override also round-trips on a draft.
  saveDraft('Budget run', null, undefined, undefined, undefined, { autoMode: 'economy' });
  assert.deepEqual(openDraft([]), { text: 'Budget run', project: null, model: { autoMode: 'economy' } });
  saveDraft();
});

test('waiting and interrupted drafts preserve dynamic trait keys while still dropping errors', () => {
  saveDraft();
  const model: DraftModel = {
    pick: { provider: 'claude', model: 'haiku-5-5' },
    traits: { effort: 'low', ultracode: false },
  };
  const d = interruptedStart('abcd1234', 'Retry with Haiku', { project: 'Core', folder: '~/repo', model });
  saveWaiting(rescueStart([], { ...d, error: 'Offline' }));

  const restored = openDraft(readWaiting());
  assert.deepEqual(restored, {
    id: 'abcd1234',
    text: 'Retry with Haiku',
    project: 'Core',
    folder: '~/repo',
    model,
  });
  assert.equal('error' in restored, false);
  saveWaiting([]);
});

test('corrupt or malformed stored model data does not break draft recovery', () => {
  saveDraft('Keep my prompt', null, '~/outputs');
  write('new-draft:model', '{not json');
  assert.deepEqual(openDraft([]), { text: 'Keep my prompt', project: null, folder: '~/outputs' });

  write('new-draft:model', JSON.stringify({ pick: { provider: '', model: 42 }, traits: { bad: [1] }, autoMode: 'turbo' }));
  assert.deepEqual(openDraft([]), { text: 'Keep my prompt', project: null, folder: '~/outputs' });
  saveDraft();
});

test('isModelOffered restores a saved draft pick only while that model is still offered', () => {
  const providers = [
    { id: 'claude', ready: true },
    { id: 'codex', ready: false },
  ];
  const models = [
    { provider: 'claude', id: 'haiku-5-5' },
    { provider: 'claude', id: 'sonnet-5-6' },
  ];
  assert.equal(isModelOffered(AUTO_PICK, models, providers), true);
  assert.equal(isModelOffered({ provider: 'claude', model: 'haiku-5-5' }, models, providers), true);
  assert.equal(isModelOffered({ provider: 'claude', model: 'removed-model' }, models, providers), false);
  assert.equal(isModelOffered({ provider: 'codex', model: 'gpt-5' }, models, providers), false);
  assert.equal(isModelOffered({ provider: 'gone', model: 'x' }, models, providers), false);
});
