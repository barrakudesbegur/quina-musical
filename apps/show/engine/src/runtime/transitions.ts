// The Spin, the Suspense and their cancel, as the machine's effects carry them out: B scheduled sample-exactly so its
// hook downbeat sounds at T, A's exit, the build's bars, and the drum's motion onto the card.
import { Deck } from '../audio/deck.ts';
import { applyPlan } from '../audio/scheduler.ts';
import { SYNTHS } from '../audio/synth/fx.ts';
import type { DecoyEvent } from '../plan/recipes.ts';
import type { EffectOf, ShowPlan } from '../show/show.ts';
import { HOLD, SUSPENSE } from '../config.ts';
import { randomSeed } from '../rng.ts';
import { addTask, cardsFor, stopSets, type EngineCore } from './core.ts';

export function startTransition(core: EngineCore, { plan, fromHoldMusic, drum: wheel }: EffectOf<'startTransition'>): void {
  const { rt, graph, drum } = core;
  finishSpinCut(core); // a Suspense released before its Spin was cut
  const entry = core.loader.get(plan.b.songId);
  if (!entry) throw new Error(`song ${plan.b.songId} is not decoded`);
  // Audio: B is scheduled sample-exactly so its hook downbeat sounds at T (with a tape start, its rate climbs to
  // the pickup and it still lands there: P5).
  const deck = new Deck(graph, { songId: plan.b.songId, buffer: entry.buffer, analysis: entry.analysis, trimDb: plan.b.trimDb });
  deck.fader.gain.value = 0;
  deck.start(plan.b.startCtx, plan.b.offset, plan.b.rate, plan.b.powerUp ?? null);
  deck.hookId = plan.hook.id;
  deck.stems = core.stems.forHook(plan.b.songId, plan.hook.id);
  deck.signatures = core.signatures.buffersFor(plan.b.songId);
  deck.blend = plan.blend && plan.a ? core.blends.forPair(plan.a.songId, plan.hook.id) : null;
  deck.preverbs = core.preverbs.buffersFor(plan.b.songId);
  // A released Suspense: A is already finishing (or has finished) the exit it started when the Suspense opened.
  const outgoing = wheel.brake ? rt.outgoing : plan.a ? rt.current : null;
  if (!plan.a && !wheel.brake && rt.current) rt.current.fadeOut(0.8); // ran out: whatever is left goes under the build
  applyPlan(plan, { graph, decks: { A: outgoing, B: deck }, decoy: (event) => playDecoy(core, event) });
  if (outgoing && plan.a) outgoing.stop(plan.a.stopAt);
  if (fromHoldMusic) {
    core.holdMusic.stop({ at: plan.spinStart + 0.2, fadeSec: 1.6 });
    core.winningLoop.stop({ at: plan.spinStart + 0.2, fadeSec: 1.6 });
    stopSets(core, { at: plan.spinStart + 0.2, fadeSec: 1.6 });
  }
  rt.incoming = deck;
  rt.outgoing = outgoing;
  rt.current = outgoing;

  if (wheel.brake) {
    // The drum has been coasting since the Suspense opened: it brakes onto the card exactly at T.
    drum.brakeTo({ audible: core.host.clock.audible(), targetId: wheel.targetId, landAt: plan.T });
    core.drumChanged();
    return;
  }
  // Drum: the last counted card leaves, then a solved Spin lands on the target at T.
  drum.settle();
  if (wheel.removeId != null) drum.removeCard(wheel.removeId);
  const t0 = performance.now();
  // The public spinSeed (D237): a phone's solver replays this very Spin.
  const solution = drum.startSpin({ targetId: wheel.targetId, startCtx: plan.spinStart, landAt: plan.T, durationSec: plan.D, minLaps: wheel.minLaps, seed: wheel.seed });
  const cards = drum.cards.length;
  core.spinStats.set(plan, { method: solution.method, scale: solution.scale, laps: Math.abs(solution.traveled) / cards, solveMs: performance.now() - t0, cards });
  core.drumChanged();
}

// A Decoy (a Suspense tease of a song the drum hovers over): low-passed, cut off by a tape stop. It plays through the fx
// bus, so a cancelled Spin (graph.resetTransient) silences it too.
function playDecoy(core: EngineCore, { songId, at, offset, cutAt, cutSec, gainDb, lpfHz }: DecoyEvent): void {
  const { ctx } = core;
  const buffer = core.loader.get(songId)?.buffer;
  const now = ctx.currentTime;
  if (!buffer || cutAt <= now) return;
  const start = Math.max(at, now + 0.01);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const lpf = ctx.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.value = lpfHz;
  const gain = ctx.createGain();
  const level = 10 ** (gainDb / 20);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + 0.03);
  gain.gain.setValueAtTime(level, cutAt);
  gain.gain.linearRampToValueAtTime(0, cutAt + cutSec);
  source.playbackRate.setValueAtTime(1, cutAt);
  source.playbackRate.linearRampToValueAtTime(0.12, cutAt + cutSec);
  source.connect(lpf).connect(gain).connect(core.graph.fxBus);
  source.start(start, offset + (start - at));
  source.stop(cutAt + cutSec + 0.05);
}

// Suspense opens: A ducks and exits on its downbeat, the loop's bars follow (suspenseBar effects), the drum coasts.
// Over A's loop a bar also thins A out and may tease a hovered song.
export function suspenseBar(core: EngineCore, effect: EffectOf<'suspenseBar'>): void {
  applyPlan({ events: effect.events }, { graph: core.graph, decks: { A: core.rt.outgoing }, decoy: (event) => playDecoy(core, event) });
}

/**
 * The running Spin becomes a Suspense (D177). While A is still itself, the Spin's build and B's part stop now and A comes
 * back up (its phrase then loops). After A's exit started, the exit plays out: the rest of the Spin (B, the build, the
 * landing's impact) is cut where it ends, and the Suspense's bars start there, on fresh buses.
 */
function spinIntoSuspense(core: EngineCore, { keepA, cutAt }: NonNullable<EffectOf<'startSuspense'>['fromSpin']>): void {
  const { rt } = core;
  const incoming = rt.incoming;
  rt.incoming = null;
  if (keepA) {
    core.graph.resetTransient(0.3);
    incoming?.fadeOut(0.3);
    if (rt.outgoing) {
      rt.outgoing.restore(0.3);
      rt.current = rt.outgoing;
    }
    rt.outgoing = null;
    return;
  }
  rt.current = rt.outgoing;
  rt.outgoing = null;
  const cut = { bars: [] as EffectOf<'suspenseBar'>[], incoming };
  core.spinCut = cut;
  addTask(core, cutAt - 0.06, () => core.spinCut === cut && finishSpinCut(core));
  if (incoming) addTask(core, cutAt + 3, () => incoming.dispose());
}

/** The pending cut of a Spin turned Suspense, now: before its time when the Suspense is released, cancelled or stopped. */
export function finishSpinCut(core: EngineCore): void {
  const cut = core.spinCut;
  if (!cut) return;
  core.spinCut = null;
  core.graph.resetTransient(0.05);
  cut.incoming?.fadeOut(0.05);
  for (const bar of cut.bars) suspenseBar(core, bar);
}

export function startSuspense(core: EngineCore, { open, fromHoldMusic, drum: wheel, fromSpin }: EffectOf<'startSuspense'>): void {
  const { rt, drum } = core;
  if (fromSpin) spinIntoSuspense(core, fromSpin);
  // Over A's loop A keeps playing (its phrase repeats by `cue` effects); otherwise it exits, or fades if it can't.
  const keepsA = open.loop != null && rt.current?.songId === open.loop.songId;
  const outgoing = open.a || keepsA ? rt.current : null;
  if (!open.a && !keepsA && rt.current) rt.current.fadeOut(0.8);
  applyPlan({ events: open.events }, { graph: core.graph, decks: { A: outgoing } });
  if (outgoing && open.a) outgoing.stop(open.a.stopAt);
  if (fromHoldMusic) {
    core.holdMusic.stop({ at: open.spinStart + 0.2, fadeSec: 1.6 });
    core.winningLoop.stop({ at: open.spinStart + 0.2, fadeSec: 1.6 });
    stopSets(core, { at: open.spinStart + 0.2, fadeSec: 1.6 });
  }
  rt.incoming = null;
  rt.outgoing = outgoing;
  rt.current = outgoing;
  drum.settle();
  if (wheel.removeId != null) drum.removeCard(wheel.removeId);
  drum.coast({
    startCtx: open.spinStart,
    durationSec: SUSPENSE.autoReleaseSec + 15,
    spinUpSec: SUSPENSE.coastSpinUpSec,
    amp1: SUSPENSE.wanderCards[0],
    period1: SUSPENSE.wanderBars[0] * open.bar,
    amp2: SUSPENSE.wanderCards[1],
    period2: SUSPENSE.wanderBars[1] * open.bar,
    seed: randomSeed(), // secure: where it waits gives nothing away; a page re-solves the coast from it
  });
  core.drumChanged();
}

/** Over a Suspense's loop the drum swings to the song being teased. */
export function suspenseHover(core: EngineCore, { cardId, at, until }: EffectOf<'suspenseHover'>): void {
  core.drum.hoverTo({ audible: core.host.clock.audible(), targetId: cardId, arriveAt: at, until });
  core.drumChanged();
}

export function landed(core: EngineCore, plan: ShowPlan): void {
  const { rt } = core;
  const outgoing = rt.outgoing;
  rt.current = rt.incoming;
  rt.incoming = null;
  rt.outgoing = null;
  // The landed song's stem lanes (P1), for its own exit next time.
  const deck = rt.current;
  if (deck?.hookId) void core.stems.ensureLanes(deck.songId, deck.hookId, deck.analysis).then((lanes) => (deck.lanes = lanes));
  if (outgoing) addTask(core, Math.max(plan.a?.stopAt ?? plan.T, plan.T) + 3, () => outgoing.dispose());
}

// A cancelled Spin: the build stops at once. A cancelled Suspense (`backOut`, D144) backs out instead: the build's
// layers, echoes and high-pass fade away over SUSPENSE.backOutSec while the song comes back up, under a long fall.
export function cancelTransition(core: EngineCore, { keepOutgoing, drum: wheel, backOut = false, recueA }: EffectOf<'cancelTransition'>): void {
  const { rt, ctx, graph } = core;
  finishSpinCut(core);
  const now = ctx.currentTime;
  const fade = backOut ? SUSPENSE.backOutSec : 0.08;
  graph.resetTransient(fade);
  rt.incoming?.fadeOut(backOut ? fade : 0.06);
  rt.incoming = null;
  if (keepOutgoing && rt.outgoing) {
    rt.outgoing.restore(backOut ? fade : 0.3);
    // Cancelled after its exit started (D239, U205): its exit undone, a fresh source on its own clock (whatever the exit did
    // to its rate or stop), crossfading from what the exit left.
    if (recueA) rt.outgoing.cue(recueA.at, recueA.offset, HOLD.recueFadeSec);
    rt.current = rt.outgoing;
  } else {
    rt.outgoing?.fadeOut(0.25);
    rt.current = null;
  }
  rt.outgoing = null;
  SYNTHS.downlifter(ctx, graph.synthBus, { t0: now, t1: now + (backOut ? fade + 0.8 : 0.9), peakDb: backOut ? -18 : -14 });
  core.drum.cancelSpin({ audible: core.host.clock.audible(), cards: cardsFor(core, wheel.ids), targetId: wheel.insertId, select: wheel.selectId != null });
  core.drumChanged();
}

/**
 * A song comes back without a Spin (D345, D347): the previous song after Back, or an outgoing song back from its
 * exit after a cancelled Suspense. A fresh deck on the machine's clock, fading in; the music playing gives way.
 */
export function replaySong(core: EngineCore, { songId, hookId, at, offset, rate, trimDb, fadeSec, fromMusic }: EffectOf<'replaySong'>): void {
  const { rt, ctx } = core;
  const entry = core.loader.get(songId);
  if (!entry) return core.host.log.warn('replay: not decoded', songId); // the machine only asks for a decoded song
  const start = Math.max(at, ctx.currentTime + 0.01);
  if (fromMusic) {
    core.holdMusic.stop({ at: start, fadeSec: Math.max(1, fadeSec) });
    void core.holdMusic.starting?.then(() => core.holdMusic.stop({ fadeSec: 1 }));
    core.winningLoop.stop({ at: start, fadeSec: Math.max(1, fadeSec) });
    stopSets(core, { at: start, fadeSec: Math.max(1, fadeSec) });
  }
  if (rt.current && rt.current.songId !== songId) rt.current.fadeOut(0.3, start);
  else if (rt.current) rt.current.fadeOut(Math.max(0.05, fadeSec), start);
  const deck = new Deck(core.graph, { songId, buffer: entry.buffer, analysis: entry.analysis, trimDb });
  deck.hookId = hookId;
  deck.signatures = core.signatures.buffersFor(songId);
  deck.fader.gain.setValueAtTime(0, start);
  deck.fader.gain.linearRampToValueAtTime(1, start + Math.max(0.01, fadeSec));
  deck.start(start, offset + (start - at) * rate, rate);
  rt.current = deck;
  void core.stems.ensureLanes(songId, hookId, entry.analysis).then((lanes) => (deck.lanes = lanes));
}
