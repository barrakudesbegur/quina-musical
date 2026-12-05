// «Anunci» (`announce`; the user, 5 Dec 2026: "we wont use the voice off recordings, and our presenters will do it
// themselves. so you can remove them and instead make a anouncement button, that plays the chime and enters parlem
// mode"): Parlem on in the scene, as Parlem's own tap turns it on, and the chime over the ducked music; in Pausa the chime
// alone; nothing while it rings. The recorded voices are gone: «Començar la nit», a round's «Introducció» and the end of
// the night play their music alone. Also the drum roll held on the D-pad (D203).
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCommand, replayJournal, type JournalEntry } from '@quina/protocol';
import { CHIME, DRUMROLL, HOLD } from '../engine/src/config.ts';
import type { Effect, EffectOf, EffectType } from '../engine/src/show/show.ts';
import { setup, allCards, type Harness } from './support/harness.ts';

const find = <T extends EffectType>(effects: readonly Effect[], type: T) => effects.find((e): e is EffectOf<T> => e.type === type);
const chimes = (out: readonly Effect[]) => out.filter((e): e is EffectOf<'chime'> => e.type === 'chime');
const rings = (out: readonly Effect[]) => chimes(out).filter((e) => e.action === 'ring');
const journalOf = (log: readonly Effect[]): JournalEntry[] => log.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const rejected = (out: readonly Effect[]) => out.flatMap((e) => (e.type === 'reject' ? [e.reason] : []));
/** A press of «Anunci» from a console, as the relay forwards it (its `from`). */
const announceFrom = (h: Harness, from: string) => h.dispatch({ ...makeCommand('announce'), from });

/** Round 1 in play, or at the doors (`doors`: before round 1's intro, no Queue yet). */
function show({ doors = false, autoAdvance = false }: { doors?: boolean; autoAdvance?: boolean } = {}): Harness {
  const h = setup({ seed: 2, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance }, shuffled: !doors });
  h.send('unlock');
  return h;
}

/** Round 1 in play with its first song playing. */
function playing(options: { autoAdvance?: boolean } = {}): Harness {
  const h = show(options);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  return h;
}

/** The chime the engine rings now: one `ring` effect, CHIME.leadSec from now, and the state's `chime` until it ends. */
function assertRings(h: Harness, out: readonly Effect[], where: string) {
  const ring = rings(out);
  assert.equal(ring.length, 1, `${where}: one ring`);
  assert.ok(Math.abs((ring[0]?.at ?? 0) - (h.clock.t + CHIME.leadSec)) < 1e-9, `${where}: ${CHIME.leadSec} s after the press, under Parlem's duck`);
  assert.deepEqual(h.show.snapshot().chime, { sinceMs: h.env.toEpochMs(h.clock.t + CHIME.leadSec), durationMs: null }, where);
}

test('«Anunci» in play: Parlem comes on (the song ducked, nothing lands) and the chime rings over it; not journaled', () => {
  const h = playing({ autoAdvance: true });
  const out = h.send('announce');
  assert.deepEqual(rejected(out), []);
  assert.deepEqual([h.show.status, h.show.hold?.reason, h.show.hold?.ducked], ['hold', 'hold', true], 'Parlem, as its own tap');
  assert.deepEqual(find(out, 'duck'), { type: 'duck', db: h.show.parlemDb(), seconds: HOLD.duckSec }, 'the song ducks on Parlem\'s slider');
  assertRings(h, out, 'play');
  assert.deepEqual(journalOf(out), [], 'not journaled, as Parlem isn\'t');
  // Nothing lands while it's on, as in Parlem.
  const later = h.advance(40);
  assert.equal(find(later, 'startTransition'), undefined);
  assert.equal(h.show.status, 'hold');
  // Parlem ends as it always does: «Següent», or its own tap.
  h.send('hold', { on: false });
  assert.equal(h.show.status, 'playing');
});

test('«Anunci» from Aguanta switches to Parlem with the chime; already in Parlem the chime rings again and Parlem stays', () => {
  const h = playing();
  h.send('hold', { on: true, duck: false });
  assert.equal(h.show.hold?.ducked, false, 'Aguanta');
  const fromStay = h.send('announce');
  assert.equal(h.show.hold?.ducked, true, 'Parlem now');
  assert.equal(find(fromStay, 'duck')?.db, h.show.parlemDb(), 'the song goes down');
  assertRings(h, fromStay, 'from Aguanta');
  // The runtime tells its length as it starts it, and when it has rung out.
  const ring = rings(fromStay)[0];
  assert.ok(ring?.action === 'ring');
  h.show.chimeStarted(ring.id, h.clock.t + CHIME.leadSec, 6);
  assert.equal(h.show.snapshot().chime?.durationMs, 6000);
  // A press while it rings does nothing, silently (two consoles pressing at once ring once).
  const again = h.send('announce');
  assert.deepEqual([chimes(again), rejected(again), find(again, 'duck')], [[], [], undefined]);
  h.show.chimeEnded(ring.id + 1);
  assert.notEqual(h.show.snapshot().chime, null, "another ring's end leaves it ringing");
  h.show.chimeEnded(ring.id);
  assert.equal(h.show.snapshot().chime, null);
  // Already in Parlem: only the chime.
  h.advance(1);
  const inParlem = h.send('announce');
  assert.equal(find(inParlem, 'duck'), undefined, 'the song is down already');
  assertRings(h, inParlem, 'in Parlem');
  assert.equal(h.show.hold?.ducked, true);
});

test('a ring the runtime never reports ended (a missing file) ends by itself; Panic silences it', () => {
  const h = playing();
  h.send('announce');
  h.advance(CHIME.maxSec + CHIME.leadSec + 0.1);
  assert.equal(h.show.snapshot().chime, null);
  h.send('announce');
  const panic = h.send('panic');
  assert.deepEqual(chimes(panic).map((c) => c.action), ['stop']);
  assert.equal(h.show.snapshot().chime, null);
});

test("«Anunci» at the doors, in the Break and on the end screen: the scene's Parlem (its music ducked) and the chime", () => {
  const doors = show({ doors: true });
  const atDoors = doors.send('announce');
  assert.deepEqual(rejected(atDoors), []);
  assert.equal(doors.show.snapshot().sceneParlem, true);
  assert.deepEqual(find(atDoors, 'setLevel'), { type: 'setLevel', set: 'breaks', db: doors.show.setLevelDb(), seconds: HOLD.duckSec });
  assertRings(doors, atDoors, 'the doors');
  assert.equal(doors.show.status, 'idle', 'nothing else changes: no round to hold');

  const h = playing();
  h.show.startInterval();
  h.advance(0.05);
  assert.equal(h.show.scene, 'interval');
  const inBreak = h.send('announce');
  assert.equal(h.show.snapshot().sceneParlem, true);
  assert.equal(find(inBreak, 'setLevel')?.db, h.show.setLevelDb());
  assertRings(h, inBreak, 'the Break');

  const end = playing();
  end.send('endGame');
  const atEnd = end.send('announce');
  assert.deepEqual([find(atEnd, 'setLevel')?.set, end.show.snapshot().sceneParlem], ['end', true]);
  assertRings(end, atEnd, 'the end');
});

test("«Anunci» in a Celebration and in a Check: their own Parlem and the chime", () => {
  const h = playing();
  h.send('claim', { cardId: 1, kind: 'line' });
  const claimId = h.show.claims.at(-1)?.claimId ?? '';
  assert.equal(h.show.scene, 'check');
  const inCheck = h.send('announce');
  assert.equal(h.show.snapshot().checkParlem, true, "the Check's own Parlem (D368)");
  assert.equal(find(inCheck, 'checkTalk')?.db, h.show.parlemDb());
  assertRings(h, inCheck, 'the Check');
  h.send('checkReview', { claimId });
  h.send('reviewEnd', { claimId, outcome: 'win' });
  assert.equal(h.show.scene, 'celebration');
  h.advance(CHIME.maxSec + 1);
  const inCelebration = h.send('announce');
  assert.equal(h.show.celebration?.parlem, true);
  assert.equal(find(inCelebration, 'bedDuck')?.db, h.show.parlemDb());
  assertRings(h, inCelebration, 'the Celebration');
});

test('«Anunci» in Pausa: the chime only, Pausa stays (its Parlem is on, D128); a Pausa started meanwhile lets it ring', () => {
  const h = playing();
  h.send('pause', { on: true });
  const hold = structuredClone(h.show.hold);
  const out = h.send('announce');
  assert.deepEqual(rejected(out), []);
  assert.ok(h.show.pause, 'Pausa stays');
  assert.deepEqual(h.show.hold, hold, 'nothing else changes');
  assert.deepEqual([find(out, 'duck'), find(out, 'setLevel')], [undefined, undefined]);
  assertRings(h, out, 'Pausa');
  // Pausa's end: what was playing resumes under Parlem, as ever (D128).
  h.send('pause', { on: false });
  assert.equal(h.show.hold?.ducked, true);
  // Pausa pressed while it rings: the chime rings on.
  const g = playing();
  g.send('announce');
  const pause = g.send('pause', { on: true });
  assert.deepEqual(chimes(pause), []);
  assert.notEqual(g.show.snapshot().chime, null);
});

test("«Anunci» where Parlem doesn't act: a round's intro and its Shuffle refuse it, as Parlem", () => {
  const h = show({ doors: true });
  h.send('roundIntro');
  assert.equal(h.show.scene, 'roundStart');
  assert.deepEqual(rejected(h.send('announce')), ['wrongScene'], "a round's intro has no Parlem");
  h.send('newRound');
  assert.deepEqual(rejected(h.send('announce')), ['wrongScene'], 'nor its Shuffle');
  assert.equal(h.show.snapshot().chime, null);
});

test("D234: while another console holds Parlem's button, «Anunci» is refused busy from the others; the holder's goes through", () => {
  const h = playing();
  h.dispatch({ ...makeCommand('twoLevelHold', { button: 'hold', on: true }), from: 'tauleta-a1b2c' });
  const other = announceFrom(h, 'portatil-x9y8z');
  assert.deepEqual(rejected(other), ['busy']);
  assert.deepEqual([chimes(other), h.show.status], [[], 'playing']);
  const holder = announceFrom(h, 'tauleta-a1b2c');
  assert.deepEqual(rejected(holder), []);
  assertRings(h, holder, "the holder's");
});

test('the night opens, a round is introduced and the night ends with their music alone: no recorded voice, no chime (5 Dec 2026)', () => {
  const doors = show({ doors: true });
  const opening = doors.send('roundIntro', { number: 1, kind: 'normal' });
  assert.ok(find(opening, 'introMusic'), '«Començar la nit»: round 1\'s intro music straight away');
  assert.deepEqual(chimes(opening), []);
  doors.send('newRound');
  doors.advance(10);
  doors.send('next');
  doors.until(() => doors.show.status === 'playing');
  const end = doors.send('endGame');
  assert.equal(find(end, 'intervalMusic')?.set, 'end', 'the end set');
  assert.deepEqual(chimes(end), []);
  assert.equal(doors.show.snapshot().chime, null);
  assert.deepEqual(replayJournal(journalOf(doors.log)), doors.show.record());
  // An old journal's voices switch (`autoSounds.voices`, `voicesOn`) is ignored on a restart, and its «Veus» level
  // (`volumes.voices`) is «Campaneta»'s (`chime`): no stale key reaches the sliders or the journal again.
  const record = doors.show.record();
  const oldVolumes: Record<string, number> = { master: 80, voices: 120 };
  const r = setup({ seed: 2, restore: { ...record, settings: { ...record.settings!, voicesOn: false, volumes: oldVolumes } } });
  assert.equal(Object.hasOwn(r.show.snapshot().game.autoSounds, 'voices'), false);
  assert.deepEqual([r.show.volumes.chime, r.show.volumes.master, Object.hasOwn(r.show.volumes, 'voices')], [120, 80, false]);
  assert.equal(Object.hasOwn(r.show.journalSettings().volumes ?? {}, 'voices'), false);
});

test('the drum roll (D203): on the playing song\'s beat while held; let go after 2 s it lands on a beat, sooner it fades', () => {
  const h = playing();
  const start = h.send('padHold', { effect: 'drumroll', on: true, intensity: 0.2 }).find((e): e is EffectOf<'padHold'> => e.type === 'padHold');
  assert.ok(start?.action === 'start' && start.grid && start.grid.beatSec > 0.2 && start.grid.beatSec < 1.2, `a beat of ${start?.grid?.beatSec}`);
  assert.deepEqual(h.show.snapshot().padHold && [h.show.snapshot().padHold?.effect, h.show.snapshot().padHold?.intensity], ['drumroll', 0.2]);
  assert.equal(h.send('padHold', { effect: 'drumroll', on: true, intensity: 0.8 }).find((e) => e.type === 'padHold')?.action, 'intensity');
  h.advance(DRUMROLL.landAfterSec + 0.1);
  const land = h.send('padHold', { effect: 'drumroll', on: false }).find((e): e is EffectOf<'padHold'> => e.type === 'padHold');
  assert.ok(land?.action === 'release' && land.land === true);
  const beats = (land.at - start.grid!.t0) / start.grid!.beatSec;
  assert.ok(Math.abs(beats - Math.round(beats)) < 1e-6 && land.at >= h.clock.t, 'on a beat, not before now');
  // A short hold fades out at once.
  h.send('padHold', { effect: 'drumroll', on: true });
  h.advance(0.5);
  const short = h.send('padHold', { effect: 'drumroll', on: false }).find((e): e is EffectOf<'padHold'> => e.type === 'padHold');
  assert.deepEqual([short?.land, short?.at], [false, h.clock.t]);
  assert.equal(h.show.snapshot().padHold, null);
  // Pausa lets it go without the hit.
  h.send('padHold', { effect: 'drumroll', on: true });
  h.advance(3);
  const pause = h.send('pause', { on: true });
  assert.equal(pause.find((e): e is EffectOf<'padHold'> => e.type === 'padHold')?.land, false);
  assert.deepEqual(rejected(h.send('padHold', { effect: 'drumroll', on: true })), ['wrongScene'], 'not during Pausa');
});

test("tools/prep/voices.py prepares the chime alone, the one sound the engine fetches from the voice folder", () => {
  const py = fs.readFileSync(new URL('../../../tools/prep/voices.py', import.meta.url), 'utf8');
  assert.deepEqual([...(py.match(/^NAMES = \(([^)]*)\)/m)?.[1] ?? '').matchAll(/"([a-z-]+)"/g)].map((m) => m[1]), ['chime']);
  const player = fs.readFileSync(new URL('../engine/src/audio/chime.ts', import.meta.url), 'utf8');
  assert.match(player, /fetch\('\/voiceaudio\/chime\.flac'\)/);
});
