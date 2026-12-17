// A show page booting with the cloud link's copy (relay /cloud/): which Game it resumes, and that a cloud
// journal becomes its own, so it numbers on. Admin's manual resume wins when newer than the local journal.
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { replayJournal, type JournalEntry } from '@quina/protocol';
import { LocalJournal, chooseResume, parseJournalLines, type CloudCopy, type KeyValueStorage } from '../engine/src/journal-store.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { setup, type Harness } from './support/harness.ts';

const HOUR = 3_600_000;
const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));

function storage() {
  const data = new Map<string, string>();
  const kv: KeyValueStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  return { data, kv };
}
/** A Game that landed `songs` songs. */
function game(songs: number, seed: number, epochMs = 1_700_000_000_000): Harness {
  const h = setup({ seed, epochMs, settings: { autoAdvance: false } });
  h.send('unlock');
  for (let i = 0; i < songs; i++) {
    const p = h.show.position;
    h.send('next');
    h.until(() => h.show.position === p + 1 && h.show.status === 'playing');
  }
  return h;
}
function cloudOf(journals: Record<string, JournalEntry[]>, extra: { resume?: { gameId: string; seq: number; atMs: number }; current?: string } = {}): CloudCopy {
  return {
    resume: async () => extra.resume ?? null,
    current: async () => extra.current ?? null,
    journal: async (gameId) => journals[gameId] ?? null,
  };
}

test('the cloud copy is read as the link writes it: JSON lines in any order, sorted by seq; a bad line is refused', () => {
  const entries = journalOf(game(2, 3).log);
  const text = [...entries].reverse().map((e) => JSON.stringify(e)).join('\n') + '\n';
  assert.deepEqual(parseJournalLines(text), entries);
  assert.throws(() => parseJournalLines(text + '{oops\n'), /line/);
  assert.throws(() => parseJournalLines('{"hello": 1}\n'), /not an entry/);
});

test('Admin\'s manual resume wins over an older local journal, up to its entry; the local one is archived, never lost', async () => {
  const cloudGame = game(5, 7);
  const cloudEntries = journalOf(cloudGame.log);
  const mine = game(2, 9);
  const { data, kv } = storage();
  const local = new LocalJournal(kv);
  for (const e of journalOf(mine.log)) local.append(e);
  const localLast = journalOf(mine.log).at(-1)!.atMs;
  const upTo = cloudEntries.findLast((e) => e.kind === 'song.landed' && e.position === 2)!.seq;
  const choice = await chooseResume({
    local, nowMs: localLast + 60_000, maxAgeMs: 12 * HOUR,
    cloud: cloudOf({ [cloudGame.show.gameId]: cloudEntries }, { resume: { gameId: cloudGame.show.gameId, seq: upTo, atMs: localLast + 30_000 } }),
  });
  assert.ok(choice.source === 'cloud', choice.source);
  assert.equal(choice.record.round?.position, 2, 'resumed at the chosen entry');
  assert.deepEqual(choice.record, replayJournal(cloudEntries.filter((e) => e.seq <= upTo)));
  // It is this page's journal now: a reload resumes it locally, and new entries number on from upTo.
  assert.equal(data.get('mixer.journal.current'), cloudGame.show.gameId);
  const again = new LocalJournal(kv).resume(localLast + 90_000, 12 * HOUR);
  assert.ok(again.ok && again.record.seq === upTo);
  assert.ok(data.has(`mixer.journal.${mine.show.gameId}`), 'the other Game is still stored');
});

test('a manual resume older than the local journal is not applied again; the local journal wins', async () => {
  const mine = game(3, 4);
  const { kv } = storage();
  const local = new LocalJournal(kv);
  for (const e of journalOf(mine.log)) local.append(e);
  const last = journalOf(mine.log).at(-1)!.atMs;
  const other = game(4, 8);
  const choice = await chooseResume({
    local, nowMs: last + 1000, maxAgeMs: 12 * HOUR,
    cloud: cloudOf({ [other.show.gameId]: journalOf(other.log) }, { resume: { gameId: other.show.gameId, seq: 3, atMs: last - 1000 } }),
  });
  assert.ok(choice.source === 'local', choice.source);
  assert.equal(choice.record.gameId, mine.show.gameId);
});

test('a new laptop with nothing local resumes the cloud copy\'s current Game, if it is recent', async () => {
  const g = game(4, 11);
  const entries = journalOf(g.log);
  const last = entries.at(-1)!.atMs;
  const fresh = () => new LocalJournal(storage().kv);
  const recent = await chooseResume({ local: fresh(), nowMs: last + HOUR, maxAgeMs: 12 * HOUR, cloud: cloudOf({ [g.show.gameId]: entries }, { current: g.show.gameId }) });
  assert.ok(recent.source === 'cloud', recent.source);
  assert.equal(recent.record.round?.position, 3);
  const stale = await chooseResume({ local: fresh(), nowMs: last + 13 * HOUR, maxAgeMs: 12 * HOUR, cloud: cloudOf({ [g.show.gameId]: entries }, { current: g.show.gameId }) });
  assert.equal(stale.source, 'none');
  const offline = await chooseResume({ local: fresh(), nowMs: last, maxAgeMs: 12 * HOUR, cloud: null });
  assert.equal(offline.source, 'none');
});

test('a Game at the doors or in round 1\'s intro (no round yet: its Queue comes at the Shuffle) resumes too, from the cloud or the page', async () => {
  const g = setup({ seed: 5, settings: { autoAdvance: false }, cardsInPlay: '1-40', shuffled: false });
  g.send('unlock');
  g.send('roundIntro');
  const entries = journalOf(g.log);
  assert.deepEqual(entries.map((e) => e.kind), ['cards.set', 'scene.changed', 'prizes.revealed']);
  const last = entries.at(-1)!.atMs;
  const choice = await chooseResume({ local: new LocalJournal(storage().kv), nowMs: last + HOUR, maxAgeMs: 12 * HOUR, cloud: cloudOf({ [g.show.gameId]: entries }, { current: g.show.gameId }) });
  assert.ok(choice.source === 'cloud', choice.source);
  assert.equal(choice.record.round, null);
  // The page comes back in round 1's intro with its cards; its Shuffle then draws the Queue.
  const r = setup({ seed: 6, restore: choice.record, startSec: 0.5 });
  assert.equal(r.show.scene, 'roundStart');
  assert.equal(r.show.intro?.round, 1);
  assert.equal(r.show.cardsInPlayText, '1-40');
  assert.deepEqual(r.show.queue, []);
  r.send('unlock');
  r.send('newRound');
  assert.equal(r.show.round.number, 1);
  assert.ok(r.show.queue.length > 0);
  assert.deepEqual(replayJournal([...entries, ...journalOf(r.log)]), r.show.record(), 'the journal numbers on');
});

test('a broken cloud journal is never resumed from: the page says why and tries the next source', async () => {
  const g = game(3, 5);
  const entries = journalOf(g.log);
  const gap = entries.filter((e) => e.seq !== 2);
  const mine = game(2, 6);
  const { kv } = storage();
  const local = new LocalJournal(kv);
  for (const e of journalOf(mine.log)) local.append(e);
  const last = journalOf(mine.log).at(-1)!.atMs;
  const choice = await chooseResume({
    local, nowMs: last + 1000, maxAgeMs: 12 * HOUR,
    cloud: cloudOf({ [g.show.gameId]: gap }, { resume: { gameId: g.show.gameId, seq: 99, atMs: last + 500 } }),
  });
  assert.equal(choice.source, 'local', 'fell back to the local journal');
  assert.ok(choice.warnings.some((w) => /cloud resume not used/.test(w)), choice.warnings.join('; '));
});

/** «Continua la partida» (the Mac app, with a Game in the cloud): `continueLatest`. */
const continued = (local: LocalJournal, cloud: CloudCopy, nowMs: number) => chooseResume({ local, cloud, nowMs, maxAgeMs: 12 * HOUR, continueLatest: true });
const stored = (entries: readonly JournalEntry[]) => {
  const { data, kv } = storage();
  const local = new LocalJournal(kv);
  for (const e of entries) local.append(e);
  return { data, local };
};

test("continuing on a spare laptop that has the morning's test: the night's Game, the later one, is resumed", async () => {
  const morning = journalOf(game(2, 21, 1_700_000_000_000).log);
  const night = game(4, 22, 1_700_000_000_000 + 9 * HOUR);
  const entries = journalOf(night.log);
  const { data, local } = stored(morning);
  const cloud = cloudOf({ [night.show.gameId]: entries }, { current: night.show.gameId });
  const choice = await continued(local, cloud, entries.at(-1)!.atMs + 60_000);
  assert.ok(choice.source === 'cloud', choice.source);
  assert.equal(choice.record.gameId, night.show.gameId);
  assert.equal(choice.record.round?.position, 3);
  assert.equal(data.get('mixer.journal.current'), night.show.gameId, "it is this laptop's Game now");
  assert.ok(data.has(`mixer.journal.${morning[0]!.gameId}`), "the morning's is still stored");
});

test("continuing where this laptop's own Game is the later one (played offline): its own, not the cloud's older one", async () => {
  const older = game(4, 23, 1_700_000_000_000);
  const mine = journalOf(game(2, 24, 1_700_000_000_000 + 3 * HOUR).log);
  const choice = await continued(stored(mine).local, cloudOf({ [older.show.gameId]: journalOf(older.log) }, { current: older.show.gameId }), mine.at(-1)!.atMs + 1000);
  assert.ok(choice.source === 'local', choice.source);
  assert.equal(choice.record.gameId, mine[0]!.gameId);
});

test('continuing the same Game after a crash: the entries not uploaded yet stay, whatever the clocks say; only a longer copy is taken', async () => {
  const g = game(4, 25);
  const all = journalOf(g.log);
  const now = all.at(-1)!.atMs + 1000;
  const shorter = all.slice(0, -2);
  // The laptop's clock stepped back during the Game: the cloud's shorter copy ends "later" than this one's last entry.
  const ahead = shorter.map((e, i) => (i === shorter.length - 1 ? { ...e, atMs: now + 5000 } : e));
  for (const copy of [shorter, all, ahead]) {
    const choice = await continued(stored(all).local, cloudOf({ [g.show.gameId]: copy }, { current: g.show.gameId }), now);
    assert.ok(choice.source === 'local', choice.source);
    assert.equal(choice.record.seq, all.length);
  }
  // Another laptop went on with it (a swap and back): its longer copy is the Game.
  const choice = await continued(stored(shorter).local, cloudOf({ [g.show.gameId]: all }, { current: g.show.gameId }), now);
  assert.ok(choice.source === 'cloud', choice.source);
  assert.equal(choice.record.seq, all.length);
});

test("continuing: Admin's manual resume still goes first, and a broken cloud copy leaves this laptop's Game", async () => {
  const mine = journalOf(game(2, 26).log);
  const picked = game(3, 27);
  const later = game(5, 28, 1_700_000_000_000 + 5 * HOUR);
  const entries = { [picked.show.gameId]: journalOf(picked.log), [later.show.gameId]: journalOf(later.log) };
  const now = journalOf(later.log).at(-1)!.atMs + 1000;
  const manual = await continued(stored(mine).local, cloudOf(entries, { current: later.show.gameId, resume: { gameId: picked.show.gameId, seq: entries[picked.show.gameId]!.length, atMs: now } }), now);
  assert.ok(manual.source === 'cloud' && manual.record.gameId === picked.show.gameId);
  const broken = await continued(stored(mine).local, cloudOf({ [later.show.gameId]: journalOf(later.log).filter((e) => e.seq !== 2) }, { current: later.show.gameId }), now);
  assert.equal(broken.source, 'local');
  assert.ok(broken.warnings.some((w) => /cloud journal not used/.test(w)), broken.warnings.join('; '));
});
