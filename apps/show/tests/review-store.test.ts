// The review's saves (relay/review.ts, D630) against a cloud in memory that keeps rows as the GameRoom does
// (apps/cloud/src/domain/review.ts): the files and the local journal first, the queue while offline («Pendent de
// desar»), the flush when the cloud is back, the cloud's newer decisions read back, and a replay of the whole journal to
// a cloud that lost its rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { reviewHookWrite, reviewNoteWrite, reviewStateOf } from '../../cloud/src/domain/review.ts';
import { ReviewStore, type ReviewCloud } from '../relay/review.ts';
import { ALTERNATE_TAG, BEST_TAG, RESERVE_TAG } from '../engine/src/plan/hook-tags.ts';

const ORIGIN = 'http://cloud.test';

/** The cloud's store in memory: its rows, as SQL rows. Offline when `down`. */
function fakeCloud() {
  const cloud = { down: false, hooks: [] as Record<string, unknown>[], notes: [] as Record<string, unknown>[], posts: 0 };
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (cloud.down) throw new TypeError('fetch failed');
    const url = new URL(String(input));
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    const m = url.pathname.match(/^\/api\/review\/([a-z0-9_-]+)(?:\/hooks\/(\d+)|\/(notes))?$/);
    if (!m) return json(404, { ok: false, error: 'no route' });
    const [, rep = '', song, notes] = m;
    if ((init?.method ?? 'GET') === 'GET') return json(200, reviewStateOf(rep, cloud.hooks.filter((h) => h.repertoire === rep), cloud.notes.filter((n) => n.repertoire === rep)));
    cloud.posts++;
    const body: unknown = JSON.parse(String(init?.body));
    const now = Date.now();
    if (song) {
      const r = reviewHookWrite(body, { repertoire: rep, songId: Number(song), by: 'service:test', nowMs: now, row: (id) => cloud.hooks.find((h) => h.repertoire === rep && h.id === id) ?? null });
      if (r.insert) cloud.hooks.push({ repertoire: rep, id: r.insert.id, song_id: Number(song), at_ms: r.insert.atMs, saved_ms: now, body: JSON.stringify(r.insert.override), restored_from: r.insert.restoredFrom, saved_by: 'service:test', device: r.insert.device, version: r.insert.version });
      return json(r.answer.status, r.answer.body);
    }
    assert.ok(notes);
    const r = reviewNoteWrite(body, { repertoire: rep, nowMs: now, has: (id) => cloud.notes.some((n) => n.repertoire === rep && n.id === id) });
    if (r.insert) cloud.notes.push({ repertoire: rep, id: r.insert.id, saved_ms: now, body: JSON.stringify(r.insert.note), saved_by: 'service:test', device: r.insert.device, version: r.insert.version });
    return json(r.answer.status, r.answer.body);
  }) as typeof fetch;
  return { cloud, fetchImpl };
}

const noteInput = {
  verdict: 'good', comment: 'nice', askedType: null, askedName: null, playedType: 'S2', playedName: 'Spin', whyNotAsked: null,
  a: { id: 1, title: 'A', artist: 'X', hook: { sec: 30, beat: 60, pickupBeats: 0, is: 'approved' } },
  b: { id: 2, title: 'B', artist: 'Y', hook: { sec: 40, beat: 80, pickupBeats: 0, is: 'approved' } },
  plan: [], phase: 'mid', paceSec: 22, heard: 'short', ticks: false, seed: 1, history: [],
};

function store(root: string, fetchImpl: typeof fetch, withCloud: () => ReviewCloud | null = () => ({ origin: ORIGIN, headers: {} })) {
  return new ReviewStore({
    repertoire: { name: '2026', overridesDir: path.join(root, 'overrides') },
    notesFile: path.join(root, 'transition-notes.jsonl'),
    dir: path.join(root, 'review'),
    cloud: withCloud,
    forCloud: true,
    version: () => 'test',
    code: async () => null,
    fetch: fetchImpl,
    timeoutMs: 500,
  });
}

/** A best hook, an alternate and a reserve one (D643), with a pickup. */
const MARKED = {
  autoHooks: { c1: { tag: BEST_TAG, downbeatSec: 12.5 }, c2: { tag: ALTERNATE_TAG, downbeatSec: 42.5 }, c3: { tag: RESERVE_TAG, downbeatSec: 72.5 } },
  hookPickupBeats: { '4-main-0': 1 },
};

test('offline saves wait in the journal, show as pending, and go when the cloud is back', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-review-'));
  try {
    const { cloud, fetchImpl } = fakeCloud();
    const s = store(root, fetchImpl);
    cloud.down = true;
    await s.saveOverride(4, { reviewLater: true });
    await s.saveOverride(4, MARKED);
    const added = await s.addNote(noteInput);
    assert.equal(added.ok, true);
    assert.equal(s.pending(), 3, '«Pendent de desar»: three saves');
    assert.ok(fs.existsSync(path.join(root, 'overrides/4.json')), 'the file is written first');
    assert.equal(s.readJournal().length, 3, 'and the journal');
    assert.deepEqual(await s.overrides(), { 4: MARKED }, 'offline, read from the files and the journal, its marks too');

    cloud.down = false;
    await s.flush();
    assert.equal(s.pending(), 0);
    assert.equal(cloud.hooks.length, 2, 'both decisions are rows: the history');
    assert.equal(cloud.notes.length, 1);
    const status = s.status();
    assert.equal(status.sent, 3);
    assert.ok(status.lastSentAtMs !== null);
    await s.flush();
    assert.equal(cloud.posts, 3, 'nothing is sent twice');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the cloud’s newer decisions are read over the files, and an empty override clears a song', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-review-'));
  try {
    const { fetchImpl } = fakeCloud();
    const here = store(root, fetchImpl);
    fs.mkdirSync(path.join(root, 'overrides'), { recursive: true });
    fs.writeFileSync(path.join(root, 'overrides/9.json'), JSON.stringify({ note: 'from the media pull' }));
    // Another Mac saves song 9, then clears song 4.
    const other = store(fs.mkdtempSync(path.join(os.tmpdir(), 'quina-review-other-')), fetchImpl);
    await other.saveOverride(9, { reviewLater: true });
    await here.saveOverride(4, { reviewLater: true });
    await other.saveOverride(4, {});
    assert.deepEqual(await here.overrides(), { 9: { reviewLater: true } });
    assert.equal(here.pending(), 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a cloud that lost its rows gets them back from the Mac’s journal', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-review-'));
  try {
    const { cloud, fetchImpl } = fakeCloud();
    const s = store(root, fetchImpl);
    await s.saveOverride(3, { reviewLater: true });
    await s.saveOverride(5, { autoHooks: { c2: { tag: 'best', downbeatSec: 8 } } });
    await s.addNote(noteInput);
    assert.equal(cloud.hooks.length + cloud.notes.length, 3);
    cloud.hooks = [];
    cloud.notes = [];
    const replay = await s.replay();
    assert.deepEqual(replay, { sent: 3, duplicates: 0, refused: 0, left: 0 });
    assert.equal(cloud.hooks.length + cloud.notes.length, 3);
    assert.deepEqual((await s.replay()).duplicates, 3, 'a second replay is harmless');
    assert.equal(cloud.hooks.length + cloud.notes.length, 3);
    // A new store on the same folder (the app started again) reads the same journal.
    const again = store(root, fetchImpl);
    assert.equal(again.readJournal().length, 3);
    assert.equal(again.pending(), 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('without the cloud the saves stay in the journal, and a write the cloud refuses is never sent again', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-review-'));
  try {
    const { cloud, fetchImpl } = fakeCloud();
    let linked = false;
    const s = store(root, fetchImpl, () => (linked ? { origin: ORIGIN, headers: {} } : null));
    await s.saveOverride(2, { reviewLater: true });
    assert.equal(s.pending(), 1);
    await assert.rejects(s.saveOverride(2, null), /not an override/);
    // A journal line a bug made (no device): the cloud refuses it, and it stays in the journal, aside.
    fs.appendFileSync(path.join(root, 'review/2026/journal.jsonl'), `${JSON.stringify({ kind: 'hook', songId: 2, write: { id: 'broken-0001', atMs: 1, override: {}, version: 'x' } })}\n`);
    linked = true;
    await s.flush();
    assert.equal(cloud.hooks.length, 1);
    assert.equal(s.pending(), 0);
    assert.equal(s.status().refused, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
