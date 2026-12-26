// A Trio (D683) as the whole engine plays it (support/engine-offline.ts): its songs are ready by themselves while a song
// plays, sound never drops from the press to the landing, the breath before it included (D686), the song lands on its hook,
// and a cancel brings back the song that stopped.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SKIP_WITHOUT_NIGHT } from '../support/node-audio.ts';
import { renderEngine, type EngineRun } from '../support/engine-offline.ts';
import type { ShowPlan } from '../../engine/src/show/show.ts';

const SR = 48000;
const QUEUE = [135, 133, 122, 6, 51, 59, 26, 34, 75, 50, 88, 16, 4];
const db = (x: Float32Array, from: number, to: number) => {
  let sum = 0;
  const [a, b] = [Math.round(from * SR), Math.round(to * SR)];
  for (let i = a; i < b; i++) sum += x[i] ** 2;
  return 10 * Math.log10(sum / (b - a) + 1e-12);
};
const errors = (run: EngineRun) => run.log.filter((l) => /^\S+ (warn|error)/.test(l) && !/blend/i.test(l));

/** The first song, a Suspense `after` seconds into it, and `out` once it has been held `hold` seconds. */
async function suspense(hold: number, out: (run: EngineRun) => void, seconds: number, ask = true) {
  let landed = 0;
  let press = 0;
  let done = false;
  const { channels, run } = await renderEngine({
    seconds, queue: QUEUE, seed: 1, phase: 'mid',
    script: (r, now) => {
      const { show } = r;
      if (!landed && show.position < 0 && !show.transition && !show.pending) r.send('next');
      if (!landed && show.position === 0 && show.status === 'playing') landed = now;
      if (landed && !press && now > landed + 7) {
        press = now;
        if (ask) r.send('suspense', { on: true });
      }
      if (press && !done && now > press + hold) {
        done = true;
        out(r);
      }
    },
  });
  return { x: channels[0], run, press };
}

test('held and let go: three songs heard with no hole, a breath that is never dead air, and the next song on its hook', { skip: SKIP_WITHOUT_NIGHT }, async () => {
  const { x, run, press } = await suspense(6, (r) => r.send('suspense', { on: false }), 42);
  const opened = run.effects.flatMap(({ effect: e }) => (e.type === 'startSuspense' ? [e.open] : []))[0];
  assert.ok(opened.trio, 'its songs were ready by themselves');
  const plan = run.effects.flatMap(({ effect: e }) => (e.type === 'startTransition' ? [e.plan] : [])).at(-1) as ShowPlan;
  const gap = plan.trio!.gapAt;
  assert.ok(gap > press + 6 && plan.T - press < 18);
  const before = db(x, press - 4, press);
  // Half a second at a time: a record may have a rest of its own.
  for (let t = press; t < gap - 0.5; t += 0.25) assert.ok(db(x, t, t + 0.5) > before - 12, `${(t - press).toFixed(2)} s after the press: ${db(x, t, t + 0.5).toFixed(1)} dB against ${before.toFixed(1)}`);
  // The breath: quieter than the race, so the song lands as a surprise, and never dead air (it was 1.3 s at -100 dB: "it
  // feels broken", D686).
  const race = db(x, gap - 3, gap);
  assert.ok(plan.T - gap < 1.05, `${(plan.T - gap).toFixed(2)} s`);
  assert.ok(db(x, gap, plan.T) < race - 1, `${db(x, gap, plan.T).toFixed(1)} dB against ${race.toFixed(1)}`);
  for (let t = gap; t < plan.T - 0.15; t += 0.02) assert.ok(db(x, t, t + 0.15) > race - 32, `${(t - gap).toFixed(2)} s into the breath: ${(db(x, t, t + 0.15) - race).toFixed(1)} dB`);
  assert.ok(db(x, plan.T, plan.T + 2) > before - 3, 'it lands at least as loud as the song before');
  assert.equal(run.show.position, 1);
  assert.equal(run.core.graph.looks, null, 'nothing of it is left behind');
  assert.deepEqual(errors(run), []);
});

for (const [what, out] of [['a cancel', (r: EngineRun) => r.send('suspense', { on: false, cancel: true })], ['Aguanta', (r: EngineRun) => r.send('hold', { on: true, duck: false })]] as const) {
  test(`${what} while it is held: the song that stopped is back, as loud as it was`, { skip: SKIP_WITHOUT_NIGHT }, async () => {
    const { x, run, press } = await suspense(3, out, 26);
    assert.equal(run.show.position, 0);
    assert.equal(run.show.suspense, null);
    const at = press + 3;
    // From a moment after, only that song: the looks are another key and tempo, and go at once.
    const alone = await suspense(1e9, () => {}, 26, false);
    assert.ok(Math.abs(alone.press - press) < 1e-6);
    const over = x.map((v, i) => v - alone.x[i]);
    assert.ok(db(over, at + 0.25, at + 1) < db(alone.x, at + 0.25, at + 1) - 6, `${db(over, at + 0.25, at + 1).toFixed(1)} dB of something else over ${db(alone.x, at + 0.25, at + 1).toFixed(1)}`);
    assert.ok(Math.abs(db(x, at + 2.5, at + 5) - db(x, press - 4, press)) < 5, `${db(x, at + 2.5, at + 5).toFixed(1)} against ${db(x, press - 4, press).toFixed(1)} dB`);
    assert.equal(run.core.graph.looks, null);
    assert.deepEqual(errors(run), []);
  });
}
