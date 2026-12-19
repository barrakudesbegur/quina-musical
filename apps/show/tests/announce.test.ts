// «Anunci», Parlem's chime switch (the user, 5 Dec 2026: "while not in a round, every time we click parlem, we want the
// chime. shange the button icon and label to be anunci while not in a round. and remove the current anunci button. In
// case they dont want the chime, can you add a small switch ... that enables/disables the chime, on the button corner
// itself"): one switch in the engine (`setAnnounce`, the state's `announce`), on by default outside a round and off in
// one, back to that default whenever the scene crosses between the two and at every round's intro. With it on, a `hold`
// that turns Parlem on (from off, or from Aguanta) rings the chime over the ducked music, in every scene where Parlem
// acts; releasing Parlem and holding it for Pausa never do. Parlem's tap off while the chime rings lets Parlem go and
// fades the chime out, from every input (the user, 7 Dec 2026: "tap anuci, i should be able to toggle off at any point,
// even before the chime finihes. it should simply fade the chime").
// The recorded voices are gone (earlier on 5 Dec): «Començar la nit», a round's «Introducció» and the end of the night
// play their music alone. Also the drum roll held on the D-pad (D203).
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCommand, replayJournal, type CommandArgs, type CommandName, type JournalEntry } from '@quina/protocol';
import { CHIME, DRUMROLL, HOLD } from '../engine/src/config.ts';
import { modeCommand } from '../../console/logic/hold-modes.ts';
import { talkTap } from '../../console/wii/mapping.ts';
import type { Effect, EffectOf, EffectType } from '../engine/src/show/show.ts';
import { setup, allCards, type Harness } from './support/harness.ts';

const find = <T extends EffectType>(effects: readonly Effect[], type: T) => effects.find((e): e is EffectOf<T> => e.type === type);
const chimes = (out: readonly Effect[]) => out.filter((e): e is EffectOf<'chime'> => e.type === 'chime');
const rings = (out: readonly Effect[]) => chimes(out).filter((e) => e.action === 'ring');
const journalOf = (log: readonly Effect[]): JournalEntry[] => log.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const rejected = (out: readonly Effect[]) => out.flatMap((e) => (e.type === 'reject' ? [e.reason] : []));
/** A command from a console, as the relay forwards it (its `from`). */
const from = <C extends CommandName>(h: Harness, sender: string, cmd: C, ...args: CommandArgs<C>) => h.dispatch({ ...makeCommand(cmd, ...args), from: sender });
/** Parlem's tap that turns it on (logic/hold-modes.ts holdPress), and the one that lets it go. */
const parlemOn = (h: Harness) => h.send('hold', { on: true, duck: true });
const parlemOff = (h: Harness) => h.send('hold', { on: false });
const announce = (h: Harness) => h.show.snapshot().announce;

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

/** A Claim on card 1 (`kind`), put under review and won by hand (D121): a Celebration whatever the card says. */
function win(h: Harness, kind: 'line' | 'bingo') {
  h.send('claim', { cardId: 1, kind });
  const claimId = h.show.claims.at(-1)?.claimId ?? '';
  h.send('checkReview', { claimId });
  h.send('reviewEnd', { claimId, outcome: 'win' });
  assert.equal(h.show.scene, 'celebration');
}

/** The chime the engine rings now: one `ring` effect, CHIME.leadSec from now, and the state's `chime` until it ends. */
function assertRings(h: Harness, out: readonly Effect[], where: string) {
  const ring = rings(out);
  assert.equal(ring.length, 1, `${where}: one ring`);
  assert.ok(Math.abs((ring[0]?.at ?? 0) - (h.clock.t + CHIME.leadSec)) < 1e-9, `${where}: ${CHIME.leadSec} s after the press, under Parlem's duck`);
  assert.deepEqual(h.show.snapshot().chime, { sinceMs: h.env.toEpochMs(h.clock.t + CHIME.leadSec), durationMs: null }, where);
}

/** Parlem's tap off while the chime rings: Parlem goes, and the chime fades out over CHIME.fadeSec from now. */
function assertFades(h: Harness, out: readonly Effect[], where: string) {
  assert.deepEqual(rejected(out), [], where);
  assert.equal(h.show.parlemOn(), false, `${where}: Parlem off`);
  assert.deepEqual(chimes(out), [{ type: 'chime', action: 'stop', at: h.clock.t, fadeSec: CHIME.fadeSec }], `${where}: the chime fades`);
  assert.equal(h.show.snapshot().chime, null, where);
}

/** The ringing chime rings out (the runtime's report). */
function ringOut(h: Harness) {
  const ring = h.show.chime;
  assert.ok(ring, 'a chime rings');
  h.show.chimeEnded(ring.id);
  assert.equal(h.show.snapshot().chime, null);
}

test("the switch's default: on at the doors, in the Break and at the end; off in a round, from its intro; back at each crossing", () => {
  const h = show({ doors: true });
  assert.equal(announce(h), true, 'the doors');
  h.send('setAnnounce', { on: false });
  assert.equal(announce(h), false, 'switched off by hand, every console sees it');
  h.send('roundIntro');
  assert.deepEqual([h.show.scene, announce(h)], ['roundStart', false], "a round's intro: off");
  h.send('setAnnounce', { on: true });
  h.send('newRound');
  h.advance(10);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  assert.deepEqual([h.show.scene, announce(h)], ['play', true], 'within a round it stays as set (the intro, its Shuffle, play)');
  win(h, 'line');
  assert.equal(announce(h), true, 'a Celebration is the round\'s');
  h.send('next');
  assert.deepEqual([h.show.scene, announce(h)], ['play', true]);
  win(h, 'bingo');
  h.send('interval');
  assert.deepEqual([h.show.scene, announce(h)], ['interval', true], 'the Break: on');
  h.send('setAnnounce', { on: false });
  h.send('roundIntro');
  assert.deepEqual([h.show.scene, announce(h)], ['roundStart', false], "the next round's intro: off, whatever the Break had");
  h.send('newRound');
  h.advance(10);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.send('setAnnounce', { on: true });
  win(h, 'bingo');
  h.send('roundIntro');
  assert.deepEqual([h.show.scene, announce(h)], ['roundStart', false], "a round's intro straight from a Bingo's Celebration: a new round, off");
  h.send('endGame');
  assert.deepEqual([h.show.scene, announce(h)], ['after', true], 'the end: on');
  assert.deepEqual(journalOf(h.log).filter((e) => JSON.stringify(e).includes('"announce"')), [], 'never journaled');
  // A restarted show starts from its scene's default.
  const record = h.show.record();
  assert.equal(setup({ seed: 2, restore: { ...record, scene: 'interval' } }).show.snapshot().announce, true);
  assert.equal(setup({ seed: 2, restore: record }).show.snapshot().announce, true);
});

test("in play with the switch on: Parlem's tap turns it on and rings the chime once; its tap off while it rings fades it", () => {
  const h = playing({ autoAdvance: true });
  assert.equal(announce(h), false, 'off in a round');
  h.send('setAnnounce', { on: true });
  const out = parlemOn(h);
  assert.deepEqual(rejected(out), []);
  assert.deepEqual([h.show.status, h.show.hold?.reason, h.show.hold?.ducked], ['hold', 'hold', true], 'Parlem, as ever');
  assert.deepEqual(find(out, 'duck'), { type: 'duck', db: h.show.parlemDb(), seconds: HOLD.duckSec }, 'the song ducks on Parlem\'s slider');
  assertRings(h, out, 'play');
  assert.deepEqual(journalOf(out), [], 'not journaled, as Parlem isn\'t');
  // The runtime tells its length as it starts it.
  const ring = rings(out)[0];
  assert.ok(ring?.action === 'ring');
  h.show.chimeStarted(ring.id, h.clock.t + CHIME.leadSec, 6);
  assert.equal(h.show.snapshot().chime?.durationMs, 6000);
  // A console that saw Parlem off still sends it on: nothing changes, it rings on.
  assert.deepEqual([chimes(parlemOn(h)), h.show.status], [[], 'hold']);
  h.show.chimeEnded(ring.id + 1);
  assert.notEqual(h.show.snapshot().chime, null, "another ring's end leaves it ringing");
  // Parlem's tap off while it rings (the user, 7 Dec 2026): Parlem goes and the music comes back, as on any release,
  // and the chime fades out.
  h.advance(1);
  const off = parlemOff(h);
  assertFades(h, off, 'play');
  assert.deepEqual([h.show.status, find(off, 'duck')], ['playing', { type: 'duck', db: 0, seconds: HOLD.releaseSec }]);
  h.show.chimeEnded(ring.id);
  assert.equal(h.show.status, 'playing', 'its runtime report, late, changes nothing');
  // On again: it rings again, a new ring; the remote's toggle (`hold` with no `on`) lets it go the same way.
  const again = parlemOn(h);
  assertRings(h, again, 'on again');
  assert.equal(rings(again)[0]?.id, ring.id + 1);
  h.advance(0.1);
  assertFades(h, h.send('hold'), 'a toggle');
  // Rung out, Parlem's tap off is as ever: no chime effect.
  parlemOn(h);
  ringOut(h);
  assert.equal(find(h.advance(40), 'startTransition'), undefined, 'nothing lands while Parlem is on');
  const quiet = parlemOff(h);
  assert.deepEqual([h.show.status, chimes(quiet)], ['playing', []]);
});

test('the tap off while it rings, from every input: a console\'s button, the remote\'s − / + and the Mac\'s ⏯ (one resolver), any sender', () => {
  const offLevel2 = { on: false, canEnter: true };
  const inputs: { what: string; send: (h: Harness) => readonly Effect[] }[] = [
    { what: "the laptop's own page", send: (h) => h.dispatch(makeCommand('hold', modeCommand('talk', 'tap', 'talk', offLevel2)?.args ?? {})) },
    { what: "the tablet's console", send: (h) => from(h, 'tauleta-a1b2c', 'hold', modeCommand('talk', 'tap', 'talk', offLevel2)?.args ?? {}) },
    {
      what: "the remote's − / + (a console's or the Mac app's), the Mac's ⏯",
      send: (h) => {
        const command = talkTap({ paused: false, holdMode: 'talk' });
        assert.ok(command.cmd === 'hold');
        return from(h, 'Comandament-mac', 'hold', command.args);
      },
    },
  ];
  for (const { what, send } of inputs) {
    const h = playing();
    h.send('setAnnounce', { on: true });
    // The tap that rang it came from another console: Parlem is one state.
    assertRings(h, from(h, 'portatil-x9y8z', 'hold', { on: true, duck: true }), what);
    h.advance(0.3);
    assertFades(h, send(h), what);
  }
});

test('with the switch off Parlem never chimes; from Aguanta with it on, Parlem chimes; Aguanta still switches while it rings', () => {
  const h = playing();
  const quiet = parlemOn(h);
  assert.deepEqual([h.show.hold?.ducked, chimes(quiet)], [true, []], 'off: Parlem alone, as before');
  parlemOff(h);
  h.send('setAnnounce', { on: true });
  h.send('hold', { on: true, duck: false });
  assert.equal(h.show.hold?.ducked, false, 'Aguanta never chimes');
  assert.equal(h.show.snapshot().chime, null);
  const fromStay = parlemOn(h);
  assert.equal(h.show.hold?.ducked, true, 'Parlem now');
  assert.equal(find(fromStay, 'duck')?.db, h.show.parlemDb(), 'the song goes down');
  assertRings(h, fromStay, 'from Aguanta');
  // While it rings, Aguanta (another button) still switches, and the chime rings on; back to Parlem rings nothing more.
  const stay = h.send('hold', { on: true, duck: false });
  assert.deepEqual([h.show.hold?.ducked, chimes(stay)], [false, []]);
  assert.notEqual(h.show.snapshot().chime, null);
  const back = parlemOn(h);
  assert.deepEqual([h.show.hold?.ducked, chimes(back)], [true, []]);
  ringOut(h);
  // Switched off, nothing changes for what is on; the next Parlem is quiet.
  h.send('setAnnounce', { on: false });
  parlemOff(h);
  assert.deepEqual(chimes(parlemOn(h)), []);
});

test('a ring the runtime never reports ended (a missing file) ends by itself; Panic silences it', () => {
  const h = playing();
  h.send('setAnnounce', { on: true });
  parlemOn(h);
  h.advance(CHIME.maxSec + CHIME.leadSec + 0.1);
  assert.equal(h.show.snapshot().chime, null);
  parlemOff(h);
  parlemOn(h);
  const panic = h.send('panic');
  assert.deepEqual(chimes(panic), [{ type: 'chime', action: 'stop', at: h.clock.t, fadeSec: CHIME.cutSec }], 'at once');
  assert.equal(h.show.snapshot().chime, null);
});

test("at the doors, in the Break and on the end screen (on by default): the scene's Parlem (its music ducked) and the chime", () => {
  const doors = show({ doors: true });
  const atDoors = parlemOn(doors);
  assert.deepEqual(rejected(atDoors), []);
  assert.equal(doors.show.snapshot().sceneParlem, true);
  assert.deepEqual(find(atDoors, 'setLevel'), { type: 'setLevel', set: 'breaks', db: doors.show.setLevelDb(), seconds: HOLD.duckSec });
  assertRings(doors, atDoors, 'the doors');
  assert.equal(doors.show.status, 'idle', 'nothing else changes: no round to hold');
  const off = parlemOff(doors);
  assertFades(doors, off, 'the doors');
  assert.deepEqual([doors.show.snapshot().sceneParlem, find(off, 'setLevel')?.db], [false, doors.show.setLevelDb()], "the doors' music comes back");
  parlemOn(doors);
  ringOut(doors);
  assert.deepEqual(chimes(parlemOff(doors)), [], 'rung out: Parlem goes off, quietly');

  const h = playing();
  h.show.startInterval();
  h.advance(0.05);
  assert.equal(h.show.scene, 'interval');
  const inBreak = parlemOn(h);
  assert.equal(h.show.snapshot().sceneParlem, true);
  assert.equal(find(inBreak, 'setLevel')?.db, h.show.setLevelDb());
  assertRings(h, inBreak, 'the Break');
  assertFades(h, parlemOff(h), 'the Break');

  const end = playing();
  end.send('endGame');
  const atEnd = parlemOn(end);
  assert.deepEqual([find(atEnd, 'setLevel')?.set, end.show.snapshot().sceneParlem], ['end', true]);
  assertRings(end, atEnd, 'the end');
  assertFades(end, parlemOff(end), 'the end');
});

test('in a Check and a Celebration, with the switch on: their own Parlem and the chime', () => {
  const h = playing();
  h.send('setAnnounce', { on: true });
  h.send('claim', { cardId: 1, kind: 'line' });
  const claimId = h.show.claims.at(-1)?.claimId ?? '';
  assert.equal(h.show.scene, 'check');
  parlemOff(h);
  const inCheck = parlemOn(h);
  assert.equal(h.show.snapshot().checkParlem, true, "the Check's own Parlem (D368)");
  assert.equal(find(inCheck, 'checkTalk')?.db, h.show.parlemDb());
  assert.equal(h.show.snapshot().chime, null, 'the Check never chimes');
  parlemOff(h);
  assert.equal(h.show.snapshot().checkParlem, false);
  h.send('checkReview', { claimId });
  h.send('reviewEnd', { claimId, outcome: 'win' });
  assert.deepEqual([h.show.scene, announce(h)], ['celebration', true]);
  const inCelebration = parlemOn(h);
  assert.equal(h.show.celebration?.parlem, true);
  assert.equal(find(inCelebration, 'bedDuck')?.db, h.show.parlemDb());
  assertRings(h, inCelebration, 'the Celebration');
  assertFades(h, parlemOff(h), 'the Celebration');
  assert.equal(h.show.celebration?.parlem, false);
});

test('Pausa never chimes: holding Parlem for it, nor its end; the switch still takes a press there', () => {
  const h = playing();
  h.send('setAnnounce', { on: true });
  const pause = h.send('pause', { on: true });
  assert.deepEqual([h.show.pause != null, chimes(pause)], [true, []]);
  assert.deepEqual(rejected(h.send('setAnnounce', { on: false })), [], 'in Pausa too');
  h.send('setAnnounce', { on: true });
  const end = h.send('pause', { on: false });
  assert.deepEqual([h.show.hold?.ducked, chimes(end)], [true, []], "Pausa's end: under Parlem (D128), quietly");
  // A Pausa started while it rings lets it ring.
  const g = playing();
  g.send('setAnnounce', { on: true });
  parlemOn(g);
  assert.deepEqual(chimes(g.send('pause', { on: true })), []);
  assert.notEqual(g.show.snapshot().chime, null);
});

test("D234: while another console holds Parlem's button, its switch and its tap are refused busy from the others", () => {
  const h = playing();
  from(h, 'tauleta-a1b2c', 'twoLevelHold', { button: 'hold', on: true });
  assert.deepEqual(rejected(from(h, 'portatil-x9y8z', 'setAnnounce', { on: true })), ['busy']);
  assert.equal(announce(h), false);
  assert.deepEqual(rejected(from(h, 'tauleta-a1b2c', 'setAnnounce', { on: true })), [], "the holder's goes through");
  assert.equal(announce(h), true);
  const other = from(h, 'portatil-x9y8z', 'hold', { on: true, duck: true });
  assert.deepEqual([rejected(other), chimes(other), h.show.status], [['busy'], [], 'playing']);
  const holder = from(h, 'tauleta-a1b2c', 'hold', { on: true, duck: true });
  assertRings(h, holder, "the holder's");
  const otherOff = from(h, 'portatil-x9y8z', 'hold', { on: false });
  assert.deepEqual([rejected(otherOff), chimes(otherOff), h.show.parlemOn()], [['busy'], [], true], "another's tap off: refused, it rings on");
  assertFades(h, from(h, 'tauleta-a1b2c', 'hold', { on: false }), "the holder's tap off");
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
