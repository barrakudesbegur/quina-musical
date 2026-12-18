// The hooks' review store (D630) in workerd: append-only rows, each song's newest decision, its history, a restore, and
// the writes it refuses (a blank or malformed decision, a bad note), through the Worker's routes.
import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ReviewHookRow, ReviewState } from '@quina/protocol';
import { BASE } from './clients.ts';

const REP = 'rtest';
const source = { device: 'device-test-1', version: 'test 1' };

async function post(path: string, body: unknown): Promise<{ status: number; body: { ok: boolean; duplicate?: boolean; error?: string } }> {
  const res = await SELF.fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: (res.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(text) : { ok: false, error: text }) as { ok: boolean; duplicate?: boolean; error?: string } };
}
const state = async (rep = REP): Promise<ReviewState> => (await SELF.fetch(`${BASE}/api/review/${rep}`)).json();
const history = async (song: number, rep = REP): Promise<ReviewHookRow[]> => ((await (await SELF.fetch(`${BASE}/api/review/${rep}/hooks/${song}`)).json()) as { history: ReviewHookRow[] }).history;

// A best hook, an alternate and a reserve one (D643; apps/show/engine/src/plan/hook-tags.ts: `main`, `secondary`), a pickup.
const approved = {
  autoHooks: { c1: { tag: 'best', downbeatSec: 31.5 }, c2: { tag: 'main', downbeatSec: 61.5 }, c3: { tag: 'secondary', downbeatSec: 91.5 } },
  hookPickupBeats: { '7-main-0': 1 },
};
const later = { reviewLater: true };

const note = {
  at: '2026-12-18T17:00:00.000Z', repertoire: REP, code: 'abc12345', verdict: 'bad', comment: 'too long',
  a: { id: 1, title: 'A', artist: 'X', hook: { sec: 30, beat: 60, pickupBeats: 0, is: 'approved' } },
  b: { id: 2, title: 'B', artist: 'Y', hook: { sec: 40, beat: 80, pickupBeats: 1, is: 'candidate 2' } },
  askedType: null, askedName: null, playedType: 'S2', playedName: 'Spin', whyNotAsked: null, plan: [{ label: 'Spin', value: '8 bars' }],
  phase: 'early', paceSec: 22, heard: 'short', ticks: false, seed: 7, history: [],
};

describe('the review store', () => {
  it('keeps every decision as a row: the newest is the song’s, and its history lists them all', async () => {
    expect((await post(`/api/review/${REP}/hooks/7`, { id: 'row-a-0001', atMs: 1000, override: later, ...source })).body).toMatchObject({ ok: true, duplicate: false });
    expect((await post(`/api/review/${REP}/hooks/7`, { id: 'row-a-0002', atMs: 2000, override: approved, ...source })).body.ok).toBe(true);
    // An older decision sent late (a queue): kept in the history, but not the song's now.
    expect((await post(`/api/review/${REP}/hooks/7`, { id: 'row-a-0003', atMs: 1500, override: { note: 'late' }, ...source })).body.ok).toBe(true);
    const s = await state();
    expect(s.hooks['7']?.override).toEqual(approved);
    expect(s.hooks['7']).toMatchObject({ id: 'row-a-0002', by: 'dev', device: 'device-test-1', version: 'test 1' });
    expect((await history(7)).map((r) => r.id)).toEqual(['row-a-0002', 'row-a-0003', 'row-a-0001']);
    // A resend is the same row, not a new one.
    expect((await post(`/api/review/${REP}/hooks/7`, { id: 'row-a-0002', atMs: 2000, override: approved, ...source })).body).toMatchObject({ ok: true, duplicate: true });
    expect(await history(7)).toHaveLength(3);
  });

  it('restores an earlier row as a new one, and undoes a first decision with an explicit clear', async () => {
    await post(`/api/review/${REP}/hooks/8`, { id: 'row-b-0001', atMs: 1000, override: later, ...source });
    await post(`/api/review/${REP}/hooks/8`, { id: 'row-b-0002', atMs: 2000, override: approved, ...source });
    expect((await post(`/api/review/${REP}/hooks/8`, { id: 'row-b-0003', atMs: 3000, restore: 'row-b-0001', ...source })).body.ok).toBe(true);
    const now = (await state()).hooks['8'];
    expect(now?.override).toEqual(later);
    expect(now?.restoredFrom).toBe('row-b-0001');
    expect(await history(8)).toHaveLength(3);
    // Another song's row can't be restored here.
    expect((await post(`/api/review/${REP}/hooks/9`, { id: 'row-b-0004', atMs: 3000, restore: 'row-b-0001', ...source })).status).toBe(404);
    expect((await post(`/api/review/${REP}/hooks/8`, { id: 'row-b-0005', atMs: 4000, override: {}, clear: true, ...source })).body.ok).toBe(true);
    expect((await state()).hooks['8']?.override).toEqual({});
  });

  it('refuses a write that would blank a song, or isn’t one song’s decision', async () => {
    await post(`/api/review/${REP}/hooks/10`, { id: 'row-c-0001', atMs: 1000, override: approved, ...source });
    const refusals = [
      { id: 'row-c-0002', atMs: 2000, override: {}, ...source }, // empty, without clear
      { id: 'row-c-0003', atMs: 2000, ...source }, // no override
      { id: 'row-c-0004', atMs: 2000, override: null, ...source },
      { id: 'row-c-0005', atMs: 2000, override: { autoHooks: 'all' }, ...source }, // not an override's shape
      { id: 'row-c-0006', atMs: 2000, override: approved }, // no device or version
      { id: 'x', atMs: 2000, override: approved, ...source }, // no row id
    ];
    for (const write of refusals) expect((await post(`/api/review/${REP}/hooks/10`, write)).status).toBe(400);
    // No route takes a whole state.
    expect((await post(`/api/review/${REP}`, { hooks: {} })).status).toBe(405);
    expect((await state()).hooks['10']?.override).toEqual(approved);
    expect(await history(10)).toHaveLength(1);
  });

  it('keeps notes once each, and refuses one that isn’t a note of this repertoire', async () => {
    expect((await post(`/api/review/${REP}/notes`, { id: 'note-0001', note, ...source })).body).toMatchObject({ ok: true, duplicate: false });
    expect((await post(`/api/review/${REP}/notes`, { id: 'note-0001', note, ...source })).body).toMatchObject({ ok: true, duplicate: true });
    expect((await post(`/api/review/${REP}/notes`, { id: 'note-0002', note: { ...note, verdict: 'meh' }, ...source })).status).toBe(400);
    expect((await post(`/api/review/other/notes`, { id: 'note-0003', note, ...source })).status).toBe(400);
    const s = await state();
    expect(s.notes.map((n) => n.note)).toEqual([note]);
    expect(s.rows).toBeGreaterThan(0);
    expect((await state('other')).notes).toEqual([]);
  });
});
