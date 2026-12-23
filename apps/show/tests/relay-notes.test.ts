// POST and GET /api/transition-notes (relay/review.ts): verdicts on transitions, one JSON line each. No page writes them
// since the hook editor; the ones there are stay readable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { noteErrors } from '@quina/protocol';
import { startRelay } from './support/relay.ts';

const song = (id: number, beat: number) => ({ id, title: `Song ${id}`, artist: 'Someone', hook: { sec: 61.25, beat, pickupBeats: 0.5, is: 'candidate 2' } });
const input = (over: Record<string, unknown> = {}) => ({
  verdict: 'bad', comment: 'B lands a beat late', a: song(4, 120), b: song(7, 88), askedType: 'D11', askedName: 'Vocal-chop build', playedType: 'R7', playedName: 'Build & land',
  whyNotAsked: null, plan: [{ label: 'The Spin', value: '7.0 s' }], phase: 'late', paceSec: 22, heard: 'whole', ticks: false, seed: 4_000_000_000, history: [], ...over,
});

test('the relay appends a note as one line, and refuses a bad one', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-notes-'));
  const file = path.join(root, 'data/repertoires/default/transition-notes.jsonl');
  const relay = await startRelay([], { QUINA_ROOT: root });
  const url = `${relay.ws.replace('ws:', 'http:').replace(/\/ws$/, '')}/api/transition-notes`;
  const post = (body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  try {
    assert.deepEqual(await (await fetch(url)).json(), [], 'no file: no notes');
    const saved = await post(input());
    assert.equal(saved.status, 200);
    const { note } = (await saved.json()) as { note: { at: string; repertoire: string; seed: number } };
    assert.equal(note.repertoire, 'default');
    assert.ok(!Number.isNaN(Date.parse(note.at)));
    await post(input({ verdict: 'good', comment: '' }));
    const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
    assert.equal(lines.length, 2);
    assert.deepEqual(noteErrors(JSON.parse(lines[0])), []);
    const listed = (await (await fetch(url)).json()) as { verdict: string }[];
    assert.deepEqual(listed.map((n) => n.verdict), ['good', 'bad'], 'newest first');
    for (const bad of ['{ not json', { ...input(), verdict: 'meh' }, { ...input(), seed: -1 }, { ...input(), a: { id: 4 } }, { ...input(), comment: 'x'.repeat(5000) }, [], null]) {
      const refused = await post(bad);
      assert.equal(refused.status, 400, JSON.stringify(bad).slice(0, 40));
      assert.ok(((await refused.json()) as { errors: string[] }).errors.length > 0);
    }
    assert.equal(fs.readFileSync(file, 'utf8').trimEnd().split('\n').length, 2, 'nothing refused was written');
  } finally {
    await relay.stop();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
