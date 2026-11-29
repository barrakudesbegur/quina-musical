// B11's landing tests in Node (engine/src/landing-renders.ts, the Chrome page's test.ts runs the same renders): with
// node-web-audio-api's limiter, whose look-ahead is 8 ms (Chrome's 6), B's click sounds at T + 8 ms, A leaves nothing,
// a mix never clips and A's own path is silent after its exit. One case per recipe, landing and layer, in every mode;
// the Chrome page keeps the whole set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NODE_GRAPH } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { judge, measureLimiterLatency, laneRateCheck, preverbCheck, renderSet, runCase, type Mode, type RenderCase } from '../../engine/src/landing-renders.ts';

/** The first case of each label, at its first tempo pair (renderSet repeats labels across tempos and pickups). */
function oneOfEach(): RenderCase[] {
  const seen = new Set<string>();
  return renderSet().filter((c) => (seen.has(c.label) ? false : (seen.add(c.label), true)));
}

test("the limiter's look-ahead is the host's: 8 ms in Node", async () => {
  const ms = await measureLimiterLatency(NODE_GRAPH);
  assert.equal(Math.round(ms * 1000) / 1000, NODE_GRAPH.processingLatencySec * 1000);
});

const MODES: Mode[] = ['landing', 'mix', 'silence'];
const cases = process.env.QUINA_LANDING_ALL ? renderSet() : oneOfEach();
for (const c of cases) {
  test(`B11 in Node: ${c.label} (${c.bpmA}→${c.bpmB}, pickup ${c.pickupBeats})`, async () => {
    const latencyMs = NODE_GRAPH.processingLatencySec * 1000;
    for (const mode of MODES) {
      const { result: r } = await renderWithSuspends(() => runCase(c, mode, NODE_GRAPH));
      const why = mode === 'landing' ? `click at T + ${r.clickErrorMs.toFixed(2)} ms, residual ${r.residual.toFixed(5)}`
        : mode === 'mix' ? `peak ${r.peakDb.toFixed(2)} dBFS` : `residual ${r.residual.toFixed(5)}`;
      assert.ok(judge(r, latencyMs), `${mode}: ${why}${r.asForced ? '' : ' (fell back from the forced recipe)'}`);
    }
  });
}

test('P1 lane rate and P3 pre-verb, in Node', async () => {
  const { result: lane } = await renderWithSuspends(() => laneRateCheck(NODE_GRAPH));
  assert.ok(lane.pass, lane.detail);
  const preverb = await preverbCheck();
  assert.ok(preverb.pass, preverb.detail);
});
