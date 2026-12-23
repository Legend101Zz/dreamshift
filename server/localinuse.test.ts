// Existing local installs (chats, Inbox data or a connected messenger, no server) must not be trapped in S1 (#7567).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-localinuse-'));
const data = path.join(dir, 'data');
fs.mkdirSync(path.join(data, 'events'), { recursive: true });
process.env.TASKDESK_DATA = data;
process.env.HOME = dir;
process.env.TASKDESK_MOBILE = '0';
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));

const { callApi } = await import('./tools.ts');
const { LOCAL_CTX } = await import('./ctx.ts');
const { createTask, deleteTask } = await import('./store.ts');
const { isServer } = await import('./mode.ts');
const { resetInboxCache } = await import('./inbox.ts');

const readSettings = async () => (await callApi(LOCAL_CTX, 'GET', '/api/settings')).body as { onboardedAt: number | null; localInUse?: boolean };

test('GET /api/settings reports localInUse=false on a fresh install', async () => {
  const s = await readSettings();
  assert.equal(s.onboardedAt, null);
  assert.equal(s.localInUse, false);
});

test('a quiet background task alone does not count as active local usage', async () => {
  const quiet = createTask({ prompt: 'nightly check', cwd: dir, model: '', quiet: true });
  try {
    assert.equal((await readSettings()).localInUse, false);
  } finally {
    deleteTask(quiet.id);
  }
});

test('an existing local chat marks localInUse=true outside server mode', async () => {
  const t = createTask({ prompt: 'check repo status', cwd: dir, model: '' });
  try {
    const s = await readSettings();
    assert.equal(s.onboardedAt, null);
    assert.equal(s.localInUse, !isServer());
  } finally {
    deleteTask(t.id);
  }
});

test('a connected messenger channel marks localInUse=true outside server mode', async () => {
  const secDir = path.join(data, 'channels', 'telegram', 'local');
  const secFile = path.join(secDir, 'secret.json');
  fs.mkdirSync(secDir, { recursive: true });
  fs.writeFileSync(secFile, JSON.stringify({ configured: true }));
  try {
    assert.equal((await readSettings()).localInUse, !isServer());
  } finally {
    fs.rmSync(secFile, { force: true });
  }
  assert.equal((await readSettings()).localInUse, false);
});

test('existing Inbox state marks localInUse=true outside server mode', async () => {
  const inboxFile = path.join(data, 'inbox.json');
  fs.writeFileSync(inboxFile, JSON.stringify({ sources: [{ id: 'src-1', kind: 'email', label: 'Mail' }], threads: [] }));
  resetInboxCache();
  try {
    assert.equal((await readSettings()).localInUse, !isServer());
  } finally {
    fs.rmSync(inboxFile, { force: true });
    resetInboxCache();
  }
  assert.equal((await readSettings()).localInUse, false);
});
