// The automatic voice cues (D198, D202–D204) and the drum roll held on the D-pad (D203). A presenter's press plays its
// cue at once, over the music it leads into, dipped until it ends: «Començar la nit» (round 1's intro from the doors)
// the night's opening voice, `start`, with no lead, and endGame the chime and the goodbye. A round's «Introducció» plays
// its intro music alone: no fanfare and no voice (the user, 4 Dec 2026). The timed cues (the doors' countdown) wait for a
// quiet moment and are dropped after VOICE.maxWaitSec; the Descans has none. The voices can be switched off and skipped.
import { dataTest as test } from './support/data.ts';
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { VOICE_CUES, VOICE_LEADS, checkGamePlan, replayJournal, type GamePlan, type JournalEntry } from '@quina/protocol';
import { DRUMROLL, FLOW, VOICE } from '../engine/src/config.ts';
import type { Effect, EffectOf } from '../engine/src/show/show.ts';
import { cueTiming } from '../engine/src/audio/voice.ts';
import { setup, type Harness } from './support/harness.ts';

const voices = (out: readonly Effect[]) => out.filter((e): e is EffectOf<'voice'> => e.type === 'voice');
/** What each `voice` effect plays: [lead (null: none), cue]. */
const played = (out: readonly Effect[]) => voices(out).flatMap((v) => (v.action === 'play' ? [[v.lead, v.cue]] : []));
const journalOf = (log: readonly Effect[]): JournalEntry[] => log.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const rejected = (out: readonly Effect[]) => out.flatMap((e) => (e.type === 'reject' ? [e.reason] : []));

function plan(over: Partial<GamePlan['schedule']> = {}, kinds = ['normal', 'normal', 'normal', 'normal', 'normal', 'desgraciat', 'normal', 'special']): GamePlan {
  const checked = checkGamePlan({
    v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [],
    rounds: kinds.map((kind, i) => ({ number: i + 1, kind, line: [], bingo: [] })),
    schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3, ...over }, cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(checked.ok, checked.ok ? '' : checked.errors.join('; '));
  return checked.plan;
}

/** Round 1 in play, or at the doors (`doors`: before round 1's intro, no Queue yet). */
function show({ doors = false }: { doors?: boolean } = {}): Harness {
  const h = setup({ seed: 2, settings: { autoAdvance: false }, shuffled: !doors });
  h.send('unlock');
  return h;
}

/** Round 1 played, the Break after it on (the presenters' «Introducció» comes from here). */
function inBreak(): Harness {
  const h = show();
  h.show.setPlan(plan());
  h.show.startInterval();
  h.advance(0.05);
  assert.equal(h.show.scene, 'interval');
  return h;
}

test("a round's «Introducció» plays its intro music alone: no fanfare, no voice, whatever the round", () => {
  const h = inBreak();
  const out = h.send('roundIntro', { number: 2, kind: 'normal' });
  assert.deepEqual(rejected(out), []);
  assert.ok(out.some((e) => e.type === 'introMusic'), 'its intro music, whose own start leads in');
  assert.deepEqual(voices(out), [], 'the presenters name the round');
  assert.equal(h.show.snapshot().voice, null);
  for (const [number, kind] of [[6, 'desgraciat'], [8, 'special']] as const) {
    const g = inBreak();
    const intro = g.send('roundIntro', { number, kind });
    assert.ok(intro.some((e) => e.type === 'introMusic'), kind);
    assert.deepEqual(voices(intro), [], kind);
  }
  // An `endGame` by mistake, undone by the next round's intro: its goodbye gives way to the intro music.
  const g = show();
  g.send('endGame');
  assert.equal(g.show.snapshot().voice?.cue, 'goodbye');
  const undone = g.send('roundIntro', { number: 2, kind: 'normal' });
  assert.deepEqual(voices(undone).map((v) => v.action), ['stop']);
  assert.ok(undone.some((e) => e.type === 'introMusic'));
  assert.equal(g.show.snapshot().voice, null);
});

test("«Començar la nit» (round 1's intro from the doors): the night's opening voice over round 1's intro music, with no lead; once a night", () => {
  const h = show({ doors: true });
  h.show.setPlan(plan());
  const out = h.send('roundIntro', { number: 1, kind: 'normal' });
  assert.deepEqual(played(out), [[null, 'start']], 'no fanfare, no chime');
  assert.ok(out.some((e) => e.type === 'introMusic'), "round 1's intro music under it (the runtime dips it until the voice ends)");
  assert.deepEqual(h.show.snapshot().voice && [h.show.snapshot().voice?.cue, h.show.snapshot().voice?.durationMs], ['start', null]);
  // The runtime tells how long it lasts, as it starts it, and when it has played out.
  h.show.voiceStarted('start', h.clock.t + 0.25, 14.7);
  assert.equal(h.show.snapshot().voice?.durationMs, 14_700);
  h.show.voiceEnded('goodbye');
  assert.equal(h.show.snapshot().voice?.cue, 'start', "another cue's end leaves it playing");
  h.show.voiceEnded('start');
  assert.equal(h.show.snapshot().voice, null);
  // No Enrere back into it: round 1's intro came out of no Break (the scene rules refuse it).
  assert.deepEqual(rejected(h.send('back')), ['wrongScene']);
  // A restart in round 1's intro brings its music back, never the opening.
  const r = setup({ seed: 2, settings: { autoAdvance: false }, shuffled: false, restore: replayJournal(journalOf(h.log)) });
  assert.equal(r.show.scene, 'roundStart');
  const resumed = r.send('unlock');
  assert.ok(resumed.some((e) => e.type === 'introMusic'), 'its intro music again');
  assert.deepEqual(voices(resumed), [], 'no voice');
  // Round 1 again later (an `endGame` by mistake undone): no opening.
  const again = show();
  again.send('endGame');
  assert.deepEqual(played(again.send('roundIntro', { number: 1, kind: 'normal' })), [], 'not from the doors');
  // From the doors, another round than the first is no opening either.
  assert.deepEqual(voices(show({ doors: true }).send('roundIntro', { number: 2, kind: 'normal' })), []);
  // A doors line still playing gives way to it.
  const late = show({ doors: true });
  const nowMs = late.env.nowMs();
  late.show.setPlan(plan({ startAtMs: nowMs + 3 * 60_000 + 2_000, doorsAtMs: nowMs - 1000 }));
  assert.deepEqual(played(late.advance(3)), [['chime', 'doors-3']]);
  const opening = late.send('roundIntro', { number: 1, kind: 'normal' });
  assert.deepEqual(voices(opening).map((v) => (v.action === 'play' ? v.cue : v.action)), ['stop', 'start']);
  // Skipped: the music comes up at once.
  assert.deepEqual(voices(late.send('voiceSkip')).map((v) => v.action), ['stop']);
  assert.equal(late.show.snapshot().voice, null);
  // Off for the night: journaled, and the music alone.
  const o = show({ doors: true });
  o.send('setAutoSound', { key: 'voices', on: false });
  const off = o.send('roundIntro', { number: 1, kind: 'normal' });
  assert.deepEqual(voices(off), []);
  assert.ok(off.some((e) => e.type === 'introMusic'));
  assert.deepEqual(replayJournal(journalOf(o.log)), o.show.record());
  assert.equal(o.show.record().settings?.autoSounds?.voices, false);
});

nodeTest('the voice comes in VOICE.chimeVoiceAtSec into the chime, never cutting it: its tail rings on, and the cue ends with whichever ends last', () => {
  const at = VOICE.chimeVoiceAtSec;
  // The user's chime of 4 Dec (6.0 s) and doors-60 (12.0 s): the voice outlasts the tail.
  assert.deepEqual(cueTiming(100, 6, 12), { voiceAt: 100 + at, end: 100 + at + 12 });
  // A voice shorter than the tail: the cue (and the dip) lasts until the chime has rung out.
  assert.deepEqual(cueTiming(100, 6, 1), { voiceAt: 100 + at, end: 106 });
  // A chime shorter than that (the placeholder tone, 0.99 s): the voice comes in as it ends.
  assert.deepEqual(cueTiming(100, 0.99, 3), { voiceAt: 100.99, end: 100.99 + 3 });
  // No lead (the night's opening) or a missing chime file: the voice at once; a missing voice file: the chime alone.
  assert.deepEqual(cueTiming(100, null, 14.7), { voiceAt: 100, end: 114.7 });
  assert.deepEqual(cueTiming(100, 6, null), { voiceAt: 100 + at, end: 106 });
  assert.deepEqual(cueTiming(100, null, null), { voiceAt: 100, end: 100 });
});

test('a cue whose end never comes (a missing file) ends by itself; the end of the night: the chime and the goodbye over the end set', () => {
  const h = show({ doors: true });
  h.send('roundIntro', { number: 1, kind: 'normal' });
  h.advance(VOICE.maxCueSec + VOICE.leadSec + 0.1);
  assert.equal(h.show.snapshot().voice, null);
  const out = h.send('endGame');
  assert.deepEqual(played(out), [['chime', 'goodbye']]);
  assert.equal(out.find((e): e is EffectOf<'intervalMusic'> => e.type === 'intervalMusic')?.set, 'end', 'under it, the end set');
});

test("the doors' countdown from the plan's start: each cue once, waiting while the presenters talk, dropped when too late", () => {
  const h = show({ doors: true });
  const nowMs = h.env.nowMs();
  h.show.setPlan(plan({ startAtMs: nowMs + 60 * 60_000 + 5_000, doorsAtMs: nowMs - 1000 }));
  assert.deepEqual(h.show.snapshot().voiceNext, { cue: 'doors-60', atMs: nowMs + 5_000 });
  const first = h.advance(6);
  assert.deepEqual(played(first), [['chime', 'doors-60']]);
  h.show.voiceEnded('doors-60');
  assert.equal(h.show.snapshot().voiceNext?.cue, 'doors-45');
  // At 45 minutes the throw song is on at the doors: the cue waits, and plays once it stops.
  h.advance(15 * 60 - 3);
  h.send('throw');
  const waiting = h.advance(10);
  assert.deepEqual(voices(waiting), [], 'not over the throw song');
  assert.equal(h.show.snapshot().voiceNext?.cue, 'doors-45', 'shown as waiting');
  h.send('throw');
  assert.deepEqual(played(h.advance(1)), [['chime', 'doors-45']]);
  h.show.voiceEnded('doors-45');
  // At 30 minutes, kept waiting past VOICE.maxWaitSec: dropped, never late.
  h.advance(15 * 60 - 12);
  h.send('throw', { restart: true });
  h.advance(VOICE.maxWaitSec + 5);
  h.send('throw');
  assert.deepEqual(voices(h.advance(2)), [], 'too late: dropped');
  assert.equal(h.show.snapshot().voiceNext?.cue, 'doors-15');
  // Once the round's under way, the countdown is over.
  h.send('roundIntro');
  h.send('newRound');
  h.advance(FLOW.shuffleSec + 0.1);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  assert.equal(h.show.snapshot().voiceNext, null);
});

test("the doors' voices by hand (`voicePlay`, the console's «Fes-la sonar ara» and «Repeteix»): the next one early, the last one again", () => {
  const h = show({ doors: true });
  const nowMs = h.env.nowMs();
  // The doors open now, the start 40 minutes away: doors-30 is next (the 60 and the 45 fall before the doors).
  h.show.setPlan(plan({ startAtMs: nowMs + 40 * 60_000, doorsAtMs: nowMs - 1000 }));
  assert.deepEqual(h.show.snapshot().voiceNext, { cue: 'doors-30', atMs: nowMs + 10 * 60_000 });
  assert.equal(h.show.snapshot().voiceLast, null, 'none played yet: no «Repeteix»');
  // The next one, early: with the chime, as its time would play it, and its time won't play it again.
  const early = h.send('voicePlay', { cue: 'doors-30' });
  assert.deepEqual(rejected(early), []);
  assert.deepEqual(played(early), [['chime', 'doors-30']]);
  const voice = h.show.snapshot().voice;
  assert.equal(voice?.cue, 'doors-30');
  assert.deepEqual(h.show.snapshot().voiceLast, { cue: 'doors-30', atMs: voice?.sinceMs });
  assert.deepEqual(h.show.snapshot().voiceNext, { cue: 'doors-15', atMs: nowMs + 25 * 60_000 });
  h.show.voiceEnded('doors-30');
  assert.deepEqual(voices(h.advance(10 * 60 + 5)), [], 'its own time passes in silence');
  // A later one, early: the one before it is dropped, never played after it.
  const later = h.send('voicePlay', { cue: 'doors-5' });
  assert.deepEqual(played(later), [['chime', 'doors-5']]);
  assert.deepEqual(h.show.snapshot().voiceNext?.cue, 'doors-3', 'doors-15 is dropped');
  // Pressed while it plays: it gives way to the one asked for.
  const again = h.send('voicePlay', { cue: 'doors-5' });
  assert.deepEqual(voices(again).map((e) => (e.action === 'play' ? e.cue : e.action)), ['stop', 'doors-5']);
  h.show.voiceEnded('doors-5');
  assert.deepEqual(voices(h.advance(20 * 60)), [], "doors-15's time passes in silence");
  // doors-5's time passes in silence too; doors-3 still plays by itself at its time, and «Repeteix» plays it again.
  assert.deepEqual(played(h.advance(7 * 60)), [['chime', 'doors-3']]);
  h.show.voiceEnded('doors-3');
  const first = h.show.snapshot().voiceLast;
  assert.equal(first?.cue, 'doors-3', 'by itself counts too');
  h.advance(30);
  assert.deepEqual(played(h.send('voicePlay', { cue: 'doors-3' })), [['chime', 'doors-3']]);
  assert.ok((h.show.snapshot().voiceLast?.atMs ?? 0) > (first?.atMs ?? Infinity), 'the repeat is the last one now');
  assert.equal(h.show.snapshot().voiceNext, null, 'none left before the start');
  // Not journaled, as the timed cues and voiceSkip aren't.
  assert.deepEqual(journalOf(h.log), []);
});

test('`voicePlay`: at the doors only, the doors cues only, and refused while the voices are switched off', () => {
  const h = show({ doors: true });
  const nowMs = h.env.nowMs();
  h.show.setPlan(plan({ startAtMs: nowMs + 20 * 60_000, doorsAtMs: nowMs - 1000 }));
  for (const cue of ['start', 'goodbye'] as const) {
    const out = h.send('voicePlay', { cue });
    assert.deepEqual(rejected(out), ['invalid'], cue);
    assert.deepEqual(voices(out), [], cue);
  }
  assert.deepEqual(rejected(h.send('voicePlay', { cue: 'doors-7' } as never)), ['invalid'], 'no such cue');
  assert.deepEqual(rejected(h.send('voicePlay', {} as never)), ['invalid'], 'a cue is needed');
  // Off for the night: refused, with nothing to show next; on again, it plays.
  h.send('setAutoSound', { key: 'voices', on: false });
  const off = h.send('voicePlay', { cue: 'doors-15' });
  assert.deepEqual(rejected(off), ['voicesOff']);
  assert.deepEqual(voices(off), []);
  assert.deepEqual([h.show.snapshot().voice, h.show.snapshot().voiceNext, h.show.snapshot().voiceLast], [null, null, null]);
  h.send('setAutoSound', { key: 'voices', on: true });
  assert.deepEqual(played(h.send('voicePlay', { cue: 'doors-15' })), [['chime', 'doors-15']]);
  // Once the night has started: not at a round's intro, in play, a Break or the end.
  h.send('roundIntro', { number: 1, kind: 'normal' });
  assert.deepEqual(rejected(h.send('voicePlay', { cue: 'doors-5' })), ['wrongScene'], 'at the intro');
  const inPlay = show();
  assert.deepEqual(rejected(inPlay.send('voicePlay', { cue: 'doors-5' })), ['wrongScene'], 'in play');
  assert.deepEqual(rejected(inBreak().send('voicePlay', { cue: 'doors-5' })), ['wrongScene'], 'in a Break');
  const end = show();
  end.send('endGame');
  assert.deepEqual(rejected(end.send('voicePlay', { cue: 'doors-5' })), ['wrongScene'], 'after the night');
});

test('the Descans has no timed cue: the presenters call people back themselves (the user, 4 Dec 2026)', () => {
  const h = show();
  h.show.setPlan(plan({ throws: [{ afterRound: 1, minutes: 10 }] }));
  // The break after round 1: a 10-minute Descans (as the Celebration hands over to the Interval).
  h.show.startInterval();
  const interval = h.show.interval;
  assert.ok(interval);
  assert.equal(interval.guideEndMs - interval.sinceMs, 10 * 60_000);
  assert.equal(h.show.snapshot().voiceNext, null);
  // Through its last minutes to its end: nothing plays by itself.
  const out = h.advance((interval.guideEndMs - h.env.nowMs()) / 1000 + 1);
  assert.deepEqual(voices(out), []);
  assert.equal(h.show.snapshot().voice, null);
});

test('the drum roll (D203): on the playing song\'s beat while held; let go after 2 s it lands on a beat, sooner it fades', () => {
  const h = show();
  h.send('next');
  h.until(() => h.show.status === 'playing');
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
  // Pausa lets it go without the hit, and stops a voice cue.
  h.send('padHold', { effect: 'drumroll', on: true });
  h.advance(3);
  const pause = h.send('pause', { on: true });
  assert.equal(pause.find((e): e is EffectOf<'padHold'> => e.type === 'padHold')?.land, false);
  assert.deepEqual(h.send('padHold', { effect: 'drumroll', on: true }).flatMap((e) => (e.type === 'reject' ? [e.reason] : [])), ['wrongScene'], 'not during Pausa');
});

test("the cue and lead names match tools/prep/voices.py's", async () => {
  const fs = await import('node:fs');
  const py = fs.readFileSync(new URL('../../../tools/prep/voices.py', import.meta.url), 'utf8');
  const names = [...py.matchAll(/^ {4}"([a-z0-9-]+)": "/gm)].map((m) => m[1]);
  assert.deepEqual(names, [...VOICE_CUES], 'LINES, in the same order');
  const leads = py.match(/^LEADS = \(([^)]*)\)/m)?.[1];
  assert.deepEqual([...(leads ?? '').matchAll(/"([a-z-]+)"/g)].map((m) => m[1]), [...VOICE_LEADS], 'LEADS');
});
