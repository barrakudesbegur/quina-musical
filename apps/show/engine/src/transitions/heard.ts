// What a rendered transition sounds like, measured: the engine's graph with each song and the effects tapped on their
// way out, so the editor draws every fade, cut and gap as heard instead of guessing it from the automation.
import type { Deck } from '../audio/deck.ts';
import type { AudioGraph } from '../audio/graph.ts';

/** What is measured apart. `aTail`: the echo and reverb ringing on (almost always A's). `bLayers`: what plays of B past
 * its own fader (its stretched parts, a teaser, a chopped word, a Signature). */
export const TAPS = ['a', 'aTail', 'b', 'bLayers', 'fx'] as const;
export type Tap = (typeof TAPS)[number];
/** The mix in the first two channels, then each tap in one. */
export const CHANNELS = 2 + TAPS.length;

/** Levels (RMS) of each tap, `perSec` a second. */
export type Heard = Readonly<Record<Tap, Float32Array>> & { readonly perSec: number };
const PER_SEC = 50;

/** Route a graph's mix and its taps into the `CHANNELS` channels of its offline context. */
export function tapGraph(graph: AudioGraph, a: Deck | null, b: Deck | null): void {
  const { ctx } = graph;
  const merger = ctx.createChannelMerger(CHANNELS);
  const stereo = ctx.createGain();
  stereo.channelCount = 2;
  stereo.channelCountMode = 'explicit';
  const sides = ctx.createChannelSplitter(2);
  graph.output.disconnect();
  graph.output.connect(stereo).connect(sides);
  sides.connect(merger, 0, 0);
  sides.connect(merger, 1, 1);
  const sources: Record<Tap, readonly (AudioNode | undefined)[]> = {
    a: [a?.fader, a?.stemOut, a?.signatureOut],
    aTail: [graph.echo.ret, graph.reverb.ret],
    b: [b?.fader],
    bLayers: [b?.stemOut, b?.signatureOut],
    fx: [graph.synthBus, graph.fxBus],
  };
  TAPS.forEach((tap, k) => {
    const mono = ctx.createGain();
    mono.channelCount = 1;
    mono.channelCountMode = 'explicit';
    for (const source of sources[tap]) source?.connect(mono);
    mono.connect(merger, 0, 2 + k);
  });
  ctx.destination.channelInterpretation = 'discrete';
  merger.connect(ctx.destination);
}

/** The taps' levels in a render, from its second `from` on. */
export function measure(render: AudioBuffer, from: number): Heard {
  const bin = Math.round(render.sampleRate / PER_SEC);
  const first = Math.round(from * render.sampleRate);
  const count = Math.max(0, Math.ceil((render.length - first) / bin));
  const levels = TAPS.map((_, k) => {
    const data = render.getChannelData(2 + k);
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const start = first + i * bin;
      const end = Math.min(data.length, start + bin);
      let sum = 0;
      for (let s = start; s < end; s += 2) sum += data[s] * data[s];
      out[i] = Math.sqrt((2 * sum) / Math.max(1, end - start));
    }
    return out;
  });
  const [a, aTail, b, bLayers, fx] = levels;
  return { a, aTail, b, bLayers, fx, perSec: PER_SEC };
}
