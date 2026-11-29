// The show process's host pieces (engine/src/hosts/node/): the file store the journal lives in, the engine's fetch on
// the relay's own route table, the output that follows a device that goes and comes back (E7), and the health it reports
// (the render peak, the underruns, the memory warnings).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FileStore, fileNameOf } from '../../engine/src/hosts/node/file-store.ts';
import { mediaFetch } from '../../engine/src/hosts/node/media-fetch.ts';
import { Output, createShowContext, startSink, type NodeAudioContext, type OutputDevice } from '../../engine/src/hosts/node/audio.ts';
import { LocalJournal } from '../../engine/src/journal-store.ts';
import { memoryHealth } from '../../engine/src/runtime/engine.ts';
import { ENGINE } from '../../engine/src/config.ts';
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

test("the output's health: the highest render peak since the last status, and each underrun's count, time and moment", async () => {
  // A fake context: its render thread's updates and playback stats are the test's (no audio at all).
  const stats = { underrunEvents: 0, underrunDuration: 0, totalDuration: 0 };
  const capacity = { start() {}, stop() {}, onupdate: null as ((e: { averageLoad: number; peakLoad: number; underrunRatio: number }) => void) | null };
  const ctx = { currentTime: 0, state: 'running', sinkId: '', setSinkId: async () => {}, playbackStats: stats, renderCapacity: capacity } as unknown as NodeAudioContext;
  const lines: string[] = [];
  const output = new Output(ctx, { kind: 'default' }, { pollMs: 60_000, list: async () => [], log: (line) => lines.push(line) });
  try {
    const update = (peakLoad: number) => capacity.onupdate?.({ averageLoad: 0.05, peakLoad, underrunRatio: 0 });
    update(0.3);
    update(2.16); // one second's spike, then quiet seconds before the next status
    update(0.2);
    update(0.25);
    assert.equal(output.status().renderPeak, 2.16, 'the spike, not the last second');
    assert.equal(output.status().renderPeak, 0.25, 'the next window starts from the latest second');
    update(0.4);
    assert.equal(output.status().renderPeak, 0.4);
    assert.equal(output.status().lastUnderrunAtMs, null);
    const before = Date.now();
    stats.underrunEvents = 2;
    stats.underrunDuration = 0.0053;
    // The watchdog's sample (once a second) sees the new underruns.
    await new Promise((r) => setTimeout(r, 1100));
    const s = output.status();
    assert.equal(s.underrunEvents, 2);
    assert.equal(s.underrunSec, 0.0053);
    assert.ok(s.lastUnderrunAtMs != null && s.lastUnderrunAtMs >= before && s.lastUnderrunAtMs <= Date.now());
    assert.deepEqual(lines.filter((l) => l.includes('underrun')).length, 1);
    assert.match(lines.find((l) => l.includes('underrun')) ?? '', /2 new underrun\(s\), 2 in all \(5\.3 ms\)/);
  } finally {
    output.stop();
  }
});

test("engine.health's memory warnings: over the budget, and the decoded audio paged out (resident below its size)", () => {
  assert.deepEqual(memoryHealth(500, 380), { rssMB: 500, memoryOver: false, pagedOut: false });
  // The soak's reading (29 Nov): 139 MB resident with 380 MB of decoded audio.
  assert.deepEqual(memoryHealth(139, 380), { rssMB: 139, memoryOver: false, pagedOut: true });
  assert.equal(memoryHealth(ENGINE.rssBudgetMB + 1, 380).memoryOver, true);
  assert.equal(memoryHealth(120, 0).pagedOut, false, 'nothing decoded yet');
});
