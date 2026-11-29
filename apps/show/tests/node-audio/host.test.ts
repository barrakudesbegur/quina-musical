// The show process's host pieces (engine/src/hosts/node/): the file store the journal lives in, the engine's fetch on
// the relay's own route table, and the output that follows a device that goes and comes back (E7).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FileStore, fileNameOf } from '../../engine/src/hosts/node/file-store.ts';
import { mediaFetch } from '../../engine/src/hosts/node/media-fetch.ts';
import { Output, createShowContext, startSink, type OutputDevice } from '../../engine/src/hosts/node/audio.ts';
import { LocalJournal } from '../../engine/src/journal-store.ts';
import { mediaRoutes } from '../../relay/media-routes.ts';
import { loadRepertoire } from '../../relay/repertoire.ts';
import type { JournalEntry } from '@quina/protocol';

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'quina-host-'));

test('the file store: one file per key, written whole (no temporary left), read back after a restart', () => {
  const dir = path.join(scratch(), 'engine', '2026');
  const store = new FileStore(dir);
  assert.equal(store.getItem('mixer.2026.journal.g1'), null);
  store.setItem('mixer.2026.journal.g1', '[1]');
  store.setItem('mixer.2026.journal.g1', '[1,2]');
  store.setItem('a/b c*', 'odd');
  assert.deepEqual(fs.readdirSync(dir).sort(), [fileNameOf('a/b c*'), 'mixer.2026.journal.g1'].sort());
  assert.ok(!fileNameOf('a/b c*').includes('/'), 'a key never leaves the folder');
  const again = new FileStore(dir);
  assert.equal(again.getItem('mixer.2026.journal.g1'), '[1,2]');
  assert.equal(again.getItem('a/b c*'), 'odd');
  again.removeItem('a/b c*');
  assert.equal(again.getItem('a/b c*'), null);
});

test('the Game journal in the file store resumes after a restart', () => {
  const dir = scratch();
  const journal = new LocalJournal(new FileStore(dir), 'mixer.2026.journal');
  const entry = { gameId: 'g-1', seq: 1, atMs: 1, kind: 'cards.set', ranges: '1-300' } as unknown as JournalEntry;
  journal.append(entry);
  const reopened = new LocalJournal(new FileStore(dir), 'mixer.2026.journal');
  assert.equal(reopened.latest()?.gameId, 'g-1');
  assert.deepEqual(reopened.load('g-1'), [entry]);
});

test("the engine's fetch reads what the relay serves, through its route table", async () => {
  const repertoire = loadRepertoire('2026');
  const routes = mediaRoutes(repertoire);
  const fetch = mediaFetch({ routes, repertoire: repertoire.name, fallback: () => Promise.reject(new Error('no network here')) });
  assert.deepEqual(await (await fetch('/api/repertoire')).json(), { name: '2026' });
  assert.equal((await fetch('/audio/999999.flac')).status, 404);
  assert.equal((await fetch('/not-a-route')).status, 404);
  assert.equal((await fetch('/analysis/../../../etc/passwd')).status, 404);
  assert.equal((await fetch('/api/stretch', { method: 'POST', body: '{}' })).status, 405);
  const index = path.join(repertoire.dataDir, 'analysis', 'index.json');
  if (fs.existsSync(index)) {
    const response = await fetch('/analysis/index.json', { cache: 'no-store' });
    assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(await response.text(), fs.readFileSync(index, 'utf8'));
  }
  assert.equal(routes('/audio/12.flac')?.file, path.join(repertoire.cacheDir, '12', 'mix.flac'));
});

test('a device that goes moves the show to no device, the clock running; back on it when it returns (E7)', async () => {
  const ctx = createShowContext({ kind: 'none' });
  const speaker: OutputDevice = { id: 'fake-speaker', label: 'Fake' };
  let listed: OutputDevice[] = [speaker];
  const sinks: string[] = [];
  // The context never really plays on the fake device: setSinkId is watched, not done.
  Object.defineProperty(ctx, 'setSinkId', { value: async (id: string | { type: 'none' }) => void sinks.push(typeof id === 'object' ? 'none' : id) });
  Object.defineProperty(ctx, 'sinkId', { get: () => (sinks.at(-1) === 'none' || !sinks.length ? { type: 'none' } : sinks.at(-1)) });
  const output = new Output(ctx, { kind: 'none' }, { pollMs: 50, list: async () => listed, log: () => {} });
  try {
    await new Promise((r) => setTimeout(r, 120));
    await output.set({ kind: 'device', id: speaker.id });
    assert.deepEqual(sinks, ['fake-speaker']);
    listed = [];
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(output.status().playing.kind, 'none');
    assert.equal(output.status().lost, true);
    const c0 = ctx.currentTime;
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(ctx.currentTime > c0 + 0.2, 'the clock runs on with no device');
    listed = [speaker];
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(sinks, ['fake-speaker', 'none', 'fake-speaker']);
    assert.equal(output.status().lost, false);
    await assert.rejects(output.set({ kind: 'device', id: 'nowhere' }), /NotFoundError/);
  } finally {
    output.stop();
    await ctx.close();
  }
});

test('a chosen device not plugged in at the start: the show starts on no device and moves onto it once listed; «Torna a engegar el so» reopens it (E7, E8)', async () => {
  const speaker: OutputDevice = { id: 'fake-later', label: 'Fake' };
  assert.deepEqual(startSink({ kind: 'device', id: speaker.id }, []), { kind: 'none' });
  assert.deepEqual(startSink({ kind: 'device', id: speaker.id }, [speaker]), { kind: 'device', id: speaker.id });
  assert.deepEqual(startSink({ kind: 'default' }, []), { kind: 'default' });
  const ctx = createShowContext({ kind: 'none' });
  let listed: OutputDevice[] = [];
  const sinks: string[] = [];
  Object.defineProperty(ctx, 'setSinkId', { value: async (id: string | { type: 'none' }) => void sinks.push(typeof id === 'object' ? 'none' : id) });
  Object.defineProperty(ctx, 'sinkId', { get: () => (sinks.at(-1) === 'none' || !sinks.length ? { type: 'none' } : sinks.at(-1)) });
  const output = new Output(ctx, { kind: 'device', id: speaker.id }, { pollMs: 50, list: async () => listed, log: () => {}, playing: { kind: 'none' } });
  try {
    assert.equal(output.status().lost, true, 'wanted, not listed yet');
    listed = [speaker];
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(sinks, ['fake-later']);
    assert.equal(output.status().lost, false);
    await output.restart();
    assert.deepEqual(sinks, ['fake-later', 'none', 'fake-later'], 'closed and opened again on the same device');
  } finally {
    output.stop();
    await ctx.close();
  }
});
