// A filter whose sound is over must fall silent, or the show pays for it for the rest of the night. In
// node-web-audio-api 2.3.0 a biquad is worked out for as long as anything is left in its memory, and with many settings
// (20 Hz at Q 0.707, every deck's; 160, 180, 350, 400, 1000 Hz…) something always is: its ringing fades to the smallest
// numbers there are, the render thread rounds those to zero, and the rounding rings it again, for ever at about 1e-306.
// Left connected it never goes, whatever the garbage collector does; disconnected, it goes only with the collector. In the
// whole-night run of 24 Dec 2026 the render load at rest climbed from 0.05 in round 1 to 0.43 in round 9, and with it the
// sound's breaks: none in round 1, one a landing from round 7. At half the sample rate the library makes every type a plain
// wire or nothing at all, with no memory: it is silent within a sample, and freed.

/** The filter's sound is over by `at` (context time): from then on it holds nothing. */
export function quietFilter(filter: BiquadFilterNode, at: number): void {
  const { frequency, context } = filter;
  frequency.cancelScheduledValues(at);
  frequency.setValueAtTime(context.sampleRate / 2, at);
}

/** After a one-shot's source has stopped, with room for what its filter still rings audibly (seconds). */
export const FILTER_RING_SEC = 0.1;
