// A landing's new decodes wait until it is past (ENGINE.decodeAfterLandingSec): the soak's underruns (29 Nov) all came
// between 0.44 s before and 0.12 s after a T, while that tick decoded the song two ahead and the landed song's stem
// lanes. The runtime on a fake core and a fake clock: nothing new decodes in the landing's tick, it all starts at
// T + the delay, and a later prefetch that no longer wants a song cancels its decode. The machine over whole rounds at
// the fastest Pace, with decodes that take time: no Next ever waits for a decode, and every landing is where it is with
// the decodes at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { prefetch } from '../engine/src/runtime/music.ts';
import { apply } from '../engine/src/runtime/effects.ts';
import { landed } from '../engine/src/runtime/transitions.ts';
import type { EngineCore } from '../engine/src/runtime/core.ts';
import type { Deck } from '../engine/src/audio/deck.ts';
import type { Effect, ShowPlan } from '../engine/src/show/show.ts';
import { ENGINE, PACE } from '../engine/src/config.ts';
import { PACE_LIMITS_SEC } from '@quina/protocol';
import { setup } from './support/harness.ts';
import { dataTest } from './support/data.ts';

/** A song's decode in Node (390–565 ms for a 4-minute FLAC, docs/research/reports/node-engine.md), with room. */
const DECODE_SEC = 0.6;
/** The landed song's stem lanes: three stems' windows of about 49 s. */
const LANES_SEC = 0.3;

/** The runtime's stores on a fake clock: who was asked to decode what, and when. */
function fakeCore(startSec: number, lanes: object | null = null) {
  const calls: { what: string; id: number; at: number }[] = [];
  const ctx = { currentTime: startSec };
  const entries = new Map<number, unknown>();
  const song = { analysis: { hooks: [] }, buffer: {} };
  const record = (what: string, id: number) => calls.push({ what, id, at: ctx.currentTime });
  const core = {
    ctx,
    rt: { current: null, incoming: null, outgoing: null, tasks: [], wanted: new Set(), quietUntil: 0, lastState: null, catalog: new Map() },
    loader: {
      entries,
      retain: (ids: readonly (number | null | undefined)[]) => {
        for (const id of [...entries.keys()]) if (!ids.includes(id)) entries.delete(id);
      },
      get: (id: number) => entries.get(id) ?? null,
      ensure: (id: number) => {
        record('song', id);
        entries.set(id, song);
        return Promise.resolve(song);
      },
    },
    stems: { retain() {}, ensure: (id: number) => (record('stems', id), Promise.resolve()), ensureLanes: (id: number) => (record('lanes', id), Promise.resolve(lanes)), letGo: (id: number) => record('letGo', id) },
    signatures: { retain() {}, ensure: (id: number) => (record('signatures', id), Promise.resolve()) },
    preverbs: { retain() {}, ensure: (id: number) => (record('preverbs', id), Promise.resolve()), ensureVocals: () => Promise.resolve() },
    // A Suspense's songs (D683): the ones beside the next, a few seconds of each.
    trio: { over() {}, prepare: (ids: readonly number[]) => (ids.forEach((id) => record('trio', id)), Promise.resolve()) },
    graph: { closeLooks() {} },
    host: { log: { warn() {}, error() {} } },
    show: { decoded: () => [], decodeFailed: () => [], hooksToLoad: () => [] },
    run() {},
  } as unknown as EngineCore;
  /** The engine's 25 ms loop, its due tasks only. */
  const advance = async (seconds: number) => {
    const end = ctx.currentTime + seconds;
    while (ctx.currentTime < end - 1e-9) {
      ctx.currentTime = Math.min(end, ctx.currentTime + 0.025);
      const due = core.rt.tasks.filter((t) => t.at <= ctx.currentTime);
      core.rt.tasks = core.rt.tasks.filter((t) => t.at > ctx.currentTime);
      for (const task of due) task.fn();
      await Promise.resolve();
    }
  };
  return { core, ctx, calls, entries, advance };
}

test("the runtime: a landing's prefetch and lanes decode nothing in the landing's tick, all of it once the landing is past", async () => {
  const T = 100;
  const { core, calls, entries, advance } = fakeCore(T);
  // Songs 1 (just landed) and 2 (the next) were decoded at the landings before; 3 is two ahead.
  entries.set(1, {});
  entries.set(2, {});
  const deck = { songId: 1, hookId: '1-best-0', analysis: { hooks: [] } } as unknown as Deck;
  core.rt.incoming = deck;
  landed(core, { T, a: null } as unknown as ShowPlan);
  prefetch(core, [1, 2, 3], [], T + ENGINE.decodeAfterLandingSec, [7]);
  await Promise.resolve();
  const fresh = (at: number) => calls.filter((c) => c.at <= at && (c.what === 'lanes' || c.what === 'trio' || c.id === 3));
  assert.deepEqual(fresh(T), [], 'nothing new in the landing tick');
  await advance(ENGINE.decodeAfterLandingSec - 0.05);
  assert.deepEqual(fresh(Infinity), [], 'nor before the delay');
  await advance(0.1);
  assert.deepEqual(new Set(fresh(Infinity).map((c) => `${c.what} ${c.id}`)), new Set(['lanes 1', 'signatures 3', 'song 3', 'preverbs 3', 'stems 3', 'trio 7']));
  assert.ok(fresh(Infinity).every((c) => c.at >= T + ENGINE.decodeAfterLandingSec));
});

test("the runtime: the next song's hook, changed by the landing, is got ready once the landing is past, on either way there", async () => {
  const T = 100;
  const { core, calls, entries, advance } = fakeCore(T);
  for (const id of [1, 2]) entries.set(id, { analysis: { hooks: [] }, buffer: {} });
  core.rt.incoming = { songId: 1, hookId: '1-best-0', analysis: { hooks: [] } } as unknown as Deck;
  landed(core, { T, a: null } as unknown as ShowPlan);
  prefetch(core, [1, 2], [], T + ENGINE.decodeAfterLandingSec); // the landing's own: song 2 is decoded, its hook may be another
  apply(core, { type: 'prepareHook', songId: 2 }); // the tick after it, when the plan changed
  await advance(ENGINE.decodeAfterLandingSec - 0.05);
  const parts = () => calls.filter((c) => c.what === 'stems' || c.what === 'preverbs');
  assert.deepEqual(parts(), []);
  await advance(0.1);
  assert.deepEqual(new Set(parts().map((c) => `${c.what} ${c.id}`)), new Set(['stems 2', 'preverbs 2']), 'never the song that landed');
  assert.ok(parts().every((c) => c.at >= T + ENGINE.decodeAfterLandingSec));
  // Any other time (Enrere, the cards in play), at once.
  const before = calls.length;
  apply(core, { type: 'prepareHook', songId: 2 });
  assert.deepEqual(calls.slice(before).map((c) => c.what), ['preverbs', 'stems']);
});

test('the runtime: the parts a song landed with go once its lanes are in; without lanes they stay', async () => {
  for (const lanes of [{ buffers: {} }, null]) {
    const { core, calls, entries, advance } = fakeCore(10, lanes);
    entries.set(1, {});
    const deck = { songId: 1, hookId: '1-best-0', analysis: { hooks: [] }, stems: {}, lanes: null } as unknown as Deck;
    core.rt.incoming = deck;
    landed(core, { T: 10, a: null } as unknown as ShowPlan);
    await advance(ENGINE.decodeAfterLandingSec + 0.1);
    assert.equal(deck.lanes, lanes);
    assert.deepEqual([deck.stems === null, calls.some((c) => c.what === 'letGo' && c.id === 1)], lanes ? [true, true] : [false, false]);
  }
});

test('the runtime: a later prefetch that no longer wants the song drops its delayed decode; one without a delay decodes at once', async () => {
  const T = 50;
  const { core, calls, entries, advance } = fakeCore(T);
  entries.set(1, {});
  entries.set(2, {});
  prefetch(core, [1, 2, 3], [], T + ENGINE.decodeAfterLandingSec);
  // Back, at once (D345): the Queue steps back, song 3 isn't two ahead any more.
  prefetch(core, [0, 1, 2], [], null);
  await advance(ENGINE.decodeAfterLandingSec + 0.5);
  assert.deepEqual(calls.filter((c) => c.what === 'song' && c.id !== 1 && c.id !== 2).map((c) => c.id), [0], 'song 0 at once, never song 3');
  // A prefetch past its decodeAt (a late tick) decodes at once.
  prefetch(core, [1, 2, 4], [], T);
  assert.ok(calls.some((c) => c.what === 'song' && c.id === 4));
});

test("the delay leaves room: the lanes before the earliest automatic Next, the song two ahead before the next landing", () => {
  assert.ok(ENGINE.decodeAfterLandingSec >= 0.5, 'clear of the landing (underruns up to 0.12 s after T)');
  assert.ok(ENGINE.decodeAfterLandingSec + LANES_SEC < PACE.minSoloSec);
  assert.ok(ENGINE.decodeAfterLandingSec + DECODE_SEC < PACE.spinLimits[0]);
});

/**
 * A round played with decodes that take DECODE_SEC, started where the runtime starts them: at once, or (`deferred`) at
 * a landing's decodeAt. `manual`: Next pressed the moment a song lands (a tech skipping), else the automatic Next.
 */
function playRound({ deferred, manual, seed }: { deferred: boolean; manual: boolean; seed: number }) {
  const readyAt = new Map<number, number>();
  let now = 0;
  const h = setup({ seed, decoded: (id) => (readyAt.get(id) ?? Infinity) <= now + 1e-9, settings: { pace: PACE_LIMITS_SEC[0], autoAdvance: !manual } });
  now = h.clock.t;
  const announced = new Set<number>();
  const landings: number[] = [];
  const pressesAfterLanding: number[] = [];
  /** 25 ms ticks with a Next waiting for its song's decode. */
  let pendingTicks = 0;
  const take = (effects: readonly Effect[]) => {
    for (const e of effects) {
      if (e.type === 'prefetch') {
        const start = deferred && e.decodeAt != null ? Math.max(now, e.decodeAt) : now;
        for (const id of e.ids) if (!readyAt.has(id)) readyAt.set(id, start + DECODE_SEC);
      } else if (e.type === 'landed') landings.push(Math.round(e.plan.T * 1000) / 1000);
      else if (e.type === 'startTransition' && landings.length) pressesAfterLanding.push(now - landings.at(-1)!);
    }
  };
  take(h.log);
  take(h.send('unlock'));
  for (let step = 0; step < 20 * 60 * 40 && landings.length < 24; step++) {
    take(h.advance(0.025));
    now = h.clock.t;
    for (const [id, at] of readyAt) {
      if (at <= now + 1e-9 && !announced.has(id)) {
        announced.add(id);
        take(h.show.decoded(id));
      }
    }
    const s = h.show;
    if (s.pending) pendingTicks++;
    if ((manual || landings.length === 0) && s.status !== 'hold' && !s.transition && !s.pending && !s.suspense) take(h.send('next'));
  }
  return { landings, pressesAfterLanding, pendingTicks };
}

dataTest('the machine at the fastest Pace: no Next waits for a delayed decode, and every landing stays where it was', () => {
  for (const manual of [false, true]) {
    for (const seed of [1, 2, 3]) {
      const now = playRound({ deferred: false, manual, seed });
      const later = playRound({ deferred: true, manual, seed });
      assert.ok(later.landings.length >= 20, `${later.landings.length} landings`);
      assert.deepEqual(later.landings, now.landings, `seed ${seed}${manual ? ', Next at each landing' : ''}: the same landings`);
      // Only the round's first Next waits for its song, in both (its prefetch is the Shuffle's, a moment before).
      assert.equal(later.pendingTicks, now.pendingTicks, 'no Next waited longer');
      assert.ok(later.pendingTicks <= Math.ceil(DECODE_SEC / 0.025), 'only the first Next waited');
      if (!manual) assert.ok(Math.min(...later.pressesAfterLanding) >= ENGINE.decodeAfterLandingSec + LANES_SEC, 'the lanes are in before the automatic Next');
    }
  }
});
