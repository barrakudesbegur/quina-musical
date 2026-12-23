// The agents' review pull (review.ts, D630): the cloud's newest decisions written as the relay writes them, a clear
// removing its file, the notes appended without rewriting a line, and only those files committed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ReviewHookRow, ReviewState } from '@quina/protocol';
import { currentHooks } from '@quina/protocol';
import { applyReview, commitFiles, decidedElsewhere, filesJournal, replayJournal } from './review.ts';
import { ALTERNATE_TAG, BEST_TAG, RESERVE_TAG } from '../../apps/show/engine/src/plan/hook-tags.ts';

const row = (songId: number, override: Record<string, unknown>): ReviewHookRow => ({
  id: `row-${songId}-00000`, songId, atMs: 1, savedAtMs: 2, override, restoredFrom: null, by: 'dev', device: 'd-0000000', version: 'v',
});
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test('pull writes the decisions and the new notes, then commits only those files', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-pull-'));
  try {
    git(repo, 'init', '-q');
    git(repo, 'config', 'user.email', 't@example.invalid');
    git(repo, 'config', 'user.name', 'test');
    const overridesDir = path.join(repo, 'overrides');
    const notesFile = path.join(repo, 'transition-notes.jsonl');
    fs.mkdirSync(overridesDir);
    fs.writeFileSync(path.join(overridesDir, '3.json'), '{ "reviewLater": true }\n');
    fs.writeFileSync(path.join(overridesDir, '4.json'), `${JSON.stringify({ note: 'same' }, null, 2)}\n`);
    const old = { at: '2026-12-01T00:00:00.000Z', comment: 'old' };
    fs.writeFileSync(notesFile, `${JSON.stringify(old)}\n`);
    fs.writeFileSync(path.join(repo, 'other.txt'), 'an unrelated change\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'start');
    fs.writeFileSync(path.join(repo, 'other.txt'), 'changed by someone else\n');

    const fresh = { at: '2026-12-18T00:00:00.000Z', comment: 'new' };
    const state: ReviewState = {
      repertoire: '2026', rows: 5, lastSavedAtMs: 2,
      hooks: { 3: row(3, {}), 4: row(4, { note: 'same' }), 7: row(7, { autoHooks: { c1: { tag: BEST_TAG, downbeatSec: 1 }, c2: { tag: ALTERNATE_TAG, downbeatSec: 31 }, c3: { tag: RESERVE_TAG, downbeatSec: 61 } }, hookPickupBeats: { '7-main-0': 1 } }) },
      notes: [old, fresh].map((note, i) => ({ id: `note-${i}-0000`, savedAtMs: 1, note, by: 'dev', device: 'd-0000000', version: 'v' })),
    };
    const r = applyReview(state, { repertoire: '2026', overridesDir, notesFile });
    assert.deepEqual({ written: r.written, removed: r.removed, unchanged: r.unchanged, notesAdded: r.notesAdded }, { written: 1, removed: 1, unchanged: 1, notesAdded: 1 });
    assert.equal(fs.readFileSync(path.join(overridesDir, '7.json'), 'utf8'), `${JSON.stringify(state.hooks[7]!.override, null, 2)}\n`);
    assert.ok(!fs.existsSync(path.join(overridesDir, '3.json')), 'a clear removes the file');
    assert.equal(fs.readFileSync(notesFile, 'utf8'), `${JSON.stringify(old)}\n${JSON.stringify(fresh)}\n`, 'appended, the old line as it was');
    assert.deepEqual(applyReview(state, { repertoire: '2026', overridesDir, notesFile }).changed, [], 'a second pull changes nothing');

    assert.ok(commitFiles(repo, r.changed, 'Review pull'));
    assert.deepEqual(git(repo, 'show', '--name-status', '--format=', 'HEAD').split('\n').sort(), ['A\toverrides/7.json', 'D\toverrides/3.json', 'M\ttransition-notes.jsonl']);
    assert.match(git(repo, 'status', '--porcelain'), /^M other\.txt$/, "another file's change is left alone");
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('files, replay and pull: every song goes back to exactly its file, over an older row in the cloud', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-files-'));
  try {
    const overridesDir = path.join(dir, 'overrides');
    fs.mkdirSync(path.join(overridesDir, '_retired'), { recursive: true });
    const files: Record<string, object> = {
      3: { fixedGrid: { bpm: 120, downbeatSec: 1 }, autoHooks: { '3-best': { tag: BEST_TAG, downbeatSec: 31.25, placed: true, leadInSec: 0, avoid: ['D7'], confirmedByUser: true } }, marks: [{ sec: 4.5 }] },
      12: { autoHooks: { '12-best': { tag: BEST_TAG, downbeatSec: 60, provisional: true, what: 'l’estribillo' } } },
    };
    for (const [id, x] of Object.entries(files)) fs.writeFileSync(path.join(overridesDir, `${id}.json`), `${JSON.stringify(x, null, 2)}\n`);
    const before = Object.fromEntries(Object.keys(files).map((id) => [id, fs.readFileSync(path.join(overridesDir, `${id}.json`), 'utf8')]));
    const journal = path.join(dir, 'journal.jsonl');
    const lines = filesJournal(overridesDir, { device: 'repo-files', version: 'test' }, 5000);
    fs.writeFileSync(journal, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));

    const rows: ReviewHookRow[] = [{ ...row(3, { note: 'an old test' }), atMs: 4000 }];
    const cloud = (async (url: string, init: RequestInit) => {
      const { id, atMs, override, device, version } = JSON.parse(String(init.body)) as ReviewHookRow;
      rows.push({ id, atMs, override, device, version, songId: Number(url.split('/').at(-1)), savedAtMs: 6000, restoredFrom: null, by: 'dev' });
      return Response.json({ ok: true, duplicate: false, savedAtMs: 6000 });
    }) as unknown as typeof fetch;
    assert.deepEqual(await replayJournal(journal, 'https://cloud.test', {}, '2026', cloud), { sent: 2, duplicates: 0, refused: [] });
    assert.equal(rows.length, 3, 'the old row stays');

    const state: ReviewState = { repertoire: '2026', rows: rows.length, lastSavedAtMs: 6000, hooks: currentHooks(rows), notes: [] };
    assert.deepEqual(applyReview(state, { repertoire: '2026', overridesDir, notesFile: path.join(dir, 'n') }), { changed: [], written: 0, removed: 0, unchanged: 2, notesAdded: 0 });
    for (const id of Object.keys(files)) fs.rmSync(path.join(overridesDir, `${id}.json`));
    applyReview(state, { repertoire: '2026', overridesDir, notesFile: path.join(dir, 'n') });
    for (const [id, text] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(overridesDir, `${id}.json`), 'utf8'), text);

    const chosen = (songId: number, downbeatSec: number, provisional = false) => ({ [songId]: row(songId, { autoHooks: { x: { tag: BEST_TAG, downbeatSec, ...(provisional ? { provisional } : {}) } } }) });
    const elsewhere = (hooks: ReviewState['hooks']) => decidedElsewhere({ ...state, hooks }, overridesDir).map((x) => x.songId);
    assert.deepEqual(elsewhere({ ...chosen(3, 31.25), ...chosen(12, 61, true) }), [], 'the same choice, and a pick nobody made');
    assert.deepEqual(elsewhere({ ...chosen(3, 40), ...chosen(12, 60) }), [3, 12], 'a choice the file has elsewhere, or only as a draft');

    fs.writeFileSync(path.join(overridesDir, '4.json'), '{"autoHooks":{"4-best":{"tag":"best"}}}');
    assert.throws(() => filesJournal(overridesDir, { device: 'repo-files', version: 'test' }, 5000), /song 4: override/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
