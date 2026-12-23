// The transitions that wait to be heard (engine/src/transitions/queue.ts): what gets rendered, in which order, what a
// change to the hook throws away, and what a key pressed too early does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PHASE_MIX, QUEUE_SIZE, TransitionQueue, type Entry, type Goal, type Rendered, type Source } from '../engine/src/transitions/queue.ts';
import type { PlanSummary } from '../engine/src/plan/planner.ts';
import type { RecipeId } from '../engine/src/plan/recipes.ts';
import { seededRandom } from '../engine/src/rng.ts';

interface Job { goal: Goal; source: Source; quick: boolean; done: (type?: RecipeId) => Promise<void>; fail: () => Promise<void> }
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 3));
const goal = (over: Partial<Goal> = {}): Goal => ({ songId: 1, sec: 60, leadInSec: 1, avoid: [], ...over });

/** A queue whose renders finish when the test says so. */
function setup() {
  const jobs: Job[] = [];
  const played: Entry<Rendered>[] = [];
  const queue = new TransitionQueue<Rendered>({
    settleMs: 0, random: seededRandom(1), songsBefore: () => Array.from({ length: 30 }, (_, i) => i + 1), play: (e) => played.push(e), changed: () => {},
    render: (g, source, { quick }) => new Promise((resolve, reject) => {
      jobs.push({
        goal: g, source, quick,
        done: async (type = source.type ?? 'R1') => {
          resolve({ plan: { recipe: type }, summary: { recipe: type } as PlanSummary });
          await tick();
        },
        fail: async () => {
          reject(new Error('no audio'));
          await tick();
        },
      });
    }),
  });
  const fill = async (types: RecipeId[] = ['R1', 'R2', 'R7']) => {
    for (const type of types) await jobs.at(-1)?.done(type);
  };
  return { queue, jobs, played, fill };
}

test('three get ready, one at a time, each from another song and none from itself', async () => {
  const { queue, jobs, fill } = setup();
  queue.aim(goal());
  assert.equal(jobs.length, 1);
  assert.ok(jobs[0].quick, 'the first one doesn’t wait for what takes seconds');
  await fill();
  assert.equal(queue.ready.length, QUEUE_SIZE);
  assert.equal(jobs.length, QUEUE_SIZE, 'then nothing more is rendered');
  assert.equal(new Set(jobs.map((j) => j.source.aId)).size, 3);
  assert.ok(jobs.every((j) => j.source.aId !== 1));
  assert.deepEqual(jobs.map((j) => j.source.phase), PHASE_MIX.slice(0, 3));
  assert.deepEqual(jobs[2].source.history.map((h) => h.recipe), ['R1', 'R2'], 'the draw knows the ones before it, so it’s another kind');
});

test('T takes the first ready and another gets ready; pressed too early, it plays by itself when it can', async () => {
  const { queue, jobs, played, fill } = setup();
  queue.aim(goal());
  assert.equal(queue.next(), null);
  assert.equal(queue.waiting, 'next');
  await fill();
  assert.equal(played.length, 1);
  assert.equal(queue.waiting, null);
  const heard = queue.next();
  assert.equal(heard, queue.heard);
  assert.equal(heard?.take.plan.recipe, 'R2');
  await tick();
  assert.equal(jobs.length, 4);
});

test('a changed hook renders the last one heard first, the same draw, then the queue with the songs it had', async () => {
  const { queue, jobs, fill } = setup();
  queue.aim(goal());
  await fill(['R1', 'R2', 'R7']);
  const heard = queue.next();
  await fill(['R4']);
  assert.equal(queue.ready.length, 3);
  const before = queue.ready.map((e) => e.source.aId);
  const count = jobs.length;
  queue.aim(goal({ leadInSec: 2 }));
  assert.equal(queue.ready.length, 0);
  assert.ok(queue.heardIsOld);
  await tick();
  const again = jobs[count];
  assert.deepEqual([again.source.aId, again.source.seed, again.source.phase, again.source.type, again.goal.leadInSec], [heard?.source.aId, heard?.source.seed, heard?.source.phase, 'R1', 2]);
  assert.equal(queue.again(), null, 'R before it’s ready waits for it');
  await again.done();
  assert.equal(queue.heard?.goal.leadInSec, 2);
  assert.ok(!queue.heardIsOld);
  assert.equal(queue.again(), queue.heard, 'and R again is the same one, at once');
  await fill();
  assert.deepEqual(queue.ready.map((e) => e.source.aId), before);
});

test('a type turned down leaves the queue, and the others stay', async () => {
  const { queue, jobs, fill } = setup();
  queue.aim(goal());
  await fill(['R1', 'R2', 'R7']);
  queue.aim(goal({ avoid: ['R2'] }));
  assert.deepEqual(queue.ready.map((e) => e.take.plan.recipe), ['R1', 'R7']);
  await tick();
  assert.deepEqual(jobs.at(-1)?.goal.avoid, ['R2']);
  await jobs.at(-1)?.done('R4');
  assert.equal(queue.ready.length, 3);
  queue.aim(goal());
  assert.equal(queue.ready.length, 3, 'allowed again, nothing is thrown away');
});

test('a render of a hook that moved meanwhile is dropped', async () => {
  const { queue, jobs } = setup();
  queue.aim(goal());
  queue.aim(goal({ sec: 70 }));
  await jobs[0].done('R1');
  assert.equal(queue.ready.length, 0);
  assert.equal(jobs[1].goal.sec, 70);
  assert.equal(jobs[1].source.aId, jobs[0].source.aId, 'its song is in memory already');
});

test('the next song’s first one gets ready last, and is there when the song opens', async () => {
  const { queue, jobs, fill } = setup();
  queue.aim(goal());
  queue.lookAhead(goal({ songId: 2, sec: 30 }));
  await fill(['R1', 'R2', 'R7', 'R4']);
  assert.equal(jobs[3].goal.songId, 2);
  assert.equal(queue.ready.length, 3);
  queue.next();
  queue.aim(goal({ songId: 2, sec: 30 }));
  assert.deepEqual(queue.ready.map((e) => e.take.plan.recipe), ['R4']);
  assert.equal(queue.heard, null, 'the last song’s transition isn’t this one’s');
  assert.equal(queue.again()?.take.plan.recipe, 'R4', 'with nothing heard yet, R is T');
});

test('a song that can’t play is skipped, and three in a row say why; the next key tries again', async () => {
  const { queue, jobs } = setup();
  const { warn } = console;
  console.warn = () => {};
  try {
    queue.aim(goal());
    await jobs[0].fail();
    await jobs[1].done();
    assert.equal(queue.ready.length, 1);
    for (const k of [2, 3, 4]) await jobs[k].fail();
    assert.equal(queue.problem, 'no audio');
    assert.equal(jobs.length, 5);
    queue.next();
    await tick();
    assert.equal(queue.next(), null);
    assert.equal(queue.problem, null);
  } finally {
    console.warn = warn;
  }
});
