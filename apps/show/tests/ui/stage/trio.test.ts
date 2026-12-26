// The Trio's picture (apps/stage/model/trio.ts, D683), at the times of the engine's own looks: the window on the song that
// is heard at every moment, nothing moving in the breath before the landing, only the song that lands left once it has, and the drum closed
// round it; and the same picture from a `drum` snapshot that went through JSON.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DrumSnapshot } from '@quina/protocol';
import { DrumMotion, type Trio } from '../../../../../packages/rules/drum-motion.ts';
import { TRIO_LOOK, trioLeaving, trioPose } from '../../../../stage/model/trio.ts';
import { breathBeats, holdLooks, raceLooks, type Place } from '../../../engine/src/plan/trio.ts';

const songIds: Trio['songIds'] = [59, 26, 98];
/** Within half a board px (or `within`). */
const near = (a: number, b: number, within = 0.5): void => assert.ok(Math.abs(a - b) <= within, `${a} is not ${b}`);
function trio(lands: Place, bpm = 128): { held: Trio; let_: Trio; winner: number } {
  const looks = holdLooks(bpm, [2, 0, 1], 100.4, 130);
  const heard = looks.slice(0, 5);
  const race = raceLooks(bpm, lands, heard.at(-1)!.end, heard.at(-1)!);
  const jumps = (list: typeof looks) => list.map((l) => ({ to: l.who, at: l.at }));
  const endAt = race.at(-1)!.end;
  return { held: { songIds, openAt: 100, jumps: jumps(looks), endAt: null, landAt: null }, let_: { songIds, openAt: 100, jumps: jumps([...heard, ...race]), endAt, landAt: endAt + (breathBeats(bpm, 0) * 60) / bpm }, winner: songIds[lands] };
}

describe('a Suspense between three songs', () => {
  it('the window is on the song heard, right from its first beat, and only that one is lit', () => {
    for (const lands of [0, 1, 2] as Place[]) {
      const { let_, winner } = trio(lands);
      for (const [i, jump] of let_.jumps.entries()) {
        const until = let_.jumps[i + 1]?.at ?? let_.endAt!;
        for (const at of [jump.at + 0.001, jump.at + 0.4 * (until - jump.at)]) {
          const pose = trioPose(let_, winner, at)!;
          near(pose.window.x, (jump.to - 1) * TRIO_LOOK.spread);
          assert.deepEqual(pose.covers.filter((c) => c.shade === 0).map((c) => c.songId), [songIds[jump.to]]);
        }
      }
    }
  });

  it('nothing moves in the breath, and nothing says which one it will be until just before it lands, at any tempo', () => {
    for (const bpm of [84, 100, 119, 120, 128, 171]) {
      const { let_, winner } = trio(2, bpm);
      const early = trioPose(let_, winner, let_.endAt! + TRIO_LOOK.hushSec)!;
      const late = trioPose(let_, winner, let_.landAt! - TRIO_LOOK.jumpSec[1] - 0.01)!;
      assert.ok(let_.landAt! - let_.endAt! > TRIO_LOOK.hushSec + TRIO_LOOK.jumpSec[1] + 0.1, 'the lights are down before the window goes');
      assert.deepEqual(late, early);
      assert.equal(new Set(early.covers.map((c) => c.shade)).size, 1);
    }
  });

  it('the song that lands goes to the middle, the others fall out of the band, and the drum closes', () => {
    for (const lands of [0, 1, 2] as Place[]) {
      const { let_, winner } = trio(lands);
      const T = let_.landAt!;
      near(trioPose(let_, winner, T)!.window.x, (lands - 1) * TRIO_LOOK.spread);
      const fallen = trioPose(let_, winner, T + TRIO_LOOK.fallSec + 0.01)!;
      for (const c of fallen.covers) near(c.songId === winner ? c.x : c.y, c.songId === winner ? 0 : TRIO_LOOK.fallPx);
      const closing = trioPose(let_, winner, T + TRIO_LOOK.closeAfterSec + 0.1)!;
      assert.deepEqual(closing.covers.map((c) => c.songId), [winner]);
      near(closing.window.x, 0, 0);
      near(closing.window.y, 0, 0);
      assert.equal(trioPose(let_, winner, T + TRIO_LOOK.closeAfterSec + TRIO_LOOK.closeSec + 1e-6), null);
    }
  });

  it('every frame is in place: no jump in any cover but the window\'s own', () => {
    const { let_, winner } = trio(0, 174);
    let last = trioPose(let_, winner, 100)!;
    for (let t = 100; t < let_.landAt! + TRIO_LOOK.closeAfterSec - 0.02; t += 1 / 60) {
      const pose = trioPose(let_, winner, t)!;
      for (const [i, c] of pose.covers.entries()) for (const k of ['x', 'y'] as const) assert.ok(Math.abs(c[k] - last.covers[i]![k]) < 130, `${k} at ${t}`);
      last = pose;
    }
  });

  it('with reduced motion nothing arcs, tilts or falls', () => {
    const { let_, winner } = trio(1);
    for (let t = 100; t < let_.landAt! + 1; t += 0.03) {
      const pose = trioPose(let_, winner, t, true)!;
      near(pose.window.y, 0, 0);
      for (const c of pose.covers) assert.ok(c.y === 0 && c.tilt === 0);
    }
  });

  it('a cancel closes it from wherever it was', () => {
    const { held } = trio(1);
    const pose = trioPose(held, null, 104)!;
    assert.deepEqual(trioLeaving(pose, 0), pose);
    assert.ok(trioLeaving(pose, 0.5)!.open < 1);
    assert.equal(trioLeaving(pose, 1), null);
  });

  it('a projector page has it from the snapshot, a later joiner too, and an older engine\'s has none', () => {
    const { let_, winner } = trio(2);
    const ms = (t: number) => 1_800_000_000_000 + t * 1000;
    const snapshot = JSON.parse(JSON.stringify({
      cards: [1, 2, 59, 26, 98], rest: 0, selectedId: null,
      motion: { solve: { solver: 'still', cardCount: 5, index: 4 }, kind: 'spin', targetId: winner, startMs: ms(110), landMs: ms(let_.landAt!) },
      trio: { songIds, openMs: ms(100), jumps: let_.jumps.map((j) => ({ to: j.to, atMs: ms(j.at) })), endMs: ms(let_.endAt!), landMs: ms(let_.landAt!) },
    })) as Pick<DrumSnapshot, 'cards' | 'rest' | 'selectedId' | 'motion' | 'trio'>;
    const page = new DrumMotion({ reducedMotion: false });
    page.load(snapshot, (id) => ({ id }), (epoch) => (epoch - 1_800_000_000_000) / 1000);
    const pose = trioPose(page.trio!, page.spin!.targetId, 103)!;
    const own = trioPose(let_, winner, 103)!;
    near(pose.window.x, own.window.x);
    assert.deepEqual(pose.covers.map((c) => c.songId), own.covers.map((c) => c.songId));
    assert.deepEqual(page.ticksDue(112), []);
    page.load({ cards: [1, 2, 59, 26, 98], rest: 4, selectedId: winner, motion: null }, (id) => ({ id }), (epoch) => epoch / 1000);
    assert.equal(page.trio, null);
  });
});
