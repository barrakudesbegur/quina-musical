// The stretch pool (engine/src/audio/stretch/pool.ts) on fake workers: jobs queue for the idle workers, results come
// back in the jobs' order, a failed job or a dead worker fails only its own job, and closing fails what is left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { StretchPool, type StretchReply, type StretchRequest, type StretchWorker } from '../engine/src/audio/stretch/pool.ts';
import type { StretchJob } from '../engine/src/audio/stretch/rbcore.ts';

interface FakeWorker extends StretchWorker {
  requests: StretchRequest[];
  answer(reply: (request: StretchRequest) => StretchReply): void;
  die(): void;
}

function fakeWorkers() {
  const workers: FakeWorker[] = [];
  const factory = (): StretchWorker => {
    let onReply: (reply: StretchReply) => void = () => {};
    let onFailure: (error: Error) => void = () => {};
    const worker: FakeWorker = {
      requests: [],
      post: (request) => worker.requests.push(request),
      onReply: (listener) => (onReply = listener),
      onFailure: (listener) => (onFailure = listener),
      terminate: () => {},
      answer: (reply) => {
        const request = worker.requests.shift();
        if (request) onReply(reply(request));
      },
      die: () => onFailure(new Error('worker died')),
    };
    workers.push(worker);
    return worker;
  };
  return { workers, factory };
}

const job = (outLen: number): StretchJob => ({ chans: [new Float32Array(4)], sampleRate: 48000, outLen, keyframes: null, engine: 'r3' });
const echo = ({ id, job: j }: StretchRequest): StretchReply => ({ id, ok: true, chans: [new Float32Array(j.outLen)] });
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('jobs wait for an idle worker and come back in their order', async () => {
  const { workers, factory } = fakeWorkers();
  const pool = new StretchPool(factory, 2);
  const done = pool.run([job(1), job(2), job(3)]);
  assert.deepEqual(workers.map((w) => w.requests.length), [1, 1], 'one job per worker, the third waits');
  workers[1].answer(echo); // the second job finishes first
  assert.equal(workers[1].requests[0].job.outLen, 3, 'the freed worker takes the third');
  workers[1].answer(echo);
  workers[0].answer(echo);
  assert.deepEqual((await done).map((r) => r[0].length), [1, 2, 3]);
});

test('a failed job rejects the run; a dead worker fails its job and leaves the pool', async () => {
  const { workers, factory } = fakeWorkers();
  const pool = new StretchPool(factory, 2);
  const failed = pool.run([job(1)]);
  workers[0].answer(({ id }) => ({ id, ok: false, error: 'boom' }));
  await assert.rejects(failed, /stretch: boom/);
  const dying = pool.run([job(1)]);
  const owner = workers.find((w) => w.requests.length === 1);
  assert.ok(owner);
  owner.die();
  await assert.rejects(dying, /worker died/);
  assert.equal(pool.size, 1);
  const after = pool.run([job(5)]);
  await tick();
  const left = workers.find((w) => w !== owner);
  left?.answer(echo);
  assert.equal((await after)[0][0].length, 5);
});

test('close fails the queued and running jobs, and later runs', async () => {
  const { factory } = fakeWorkers();
  const pool = new StretchPool(factory, 1);
  const running = pool.run([job(1), job(2)]);
  pool.close();
  await assert.rejects(running, /closed/);
  await assert.rejects(pool.run([job(1)]), /closed/);
});
