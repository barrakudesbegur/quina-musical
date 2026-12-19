import { noiseHit, tone } from './clicks.ts';

/** A short ascending bell stamp, with two cadences. Tension uses only low
 * pulses: no fail buzzer, no broken tape, and no competing major chord. */
export function checkAccent(ctx: BaseAudioContext, out: AudioNode, voice: 'rise' | 'double' | 'suspense', at: number): void {
  if (voice === 'suspense') {
    for (const offset of [0, 0.17]) {
      tone(ctx, out, { time: at + offset, type: 'sine', frequency: 165, endFrequency: 65, peak: 0.34, decay: 0.24 });
    }
    return;
  }
  const notes = voice === 'rise' ? [784, 988, 1175] : [880, 1319];
  noiseHit(ctx, out, { time: at, frequency: 3400, q: 1, peak: 0.09, decay: 0.035 });
  notes.forEach((frequency, index) => {
    const time = at + index * (voice === 'rise' ? 0.047 : 0.075);
    tone(ctx, out, { time, type: 'sine', frequency, peak: 0.24, decay: index === notes.length - 1 ? 0.32 : 0.13 });
    tone(ctx, out, { time, type: 'sine', frequency: frequency * 2, peak: 0.055, decay: 0.08 });
  });
}
