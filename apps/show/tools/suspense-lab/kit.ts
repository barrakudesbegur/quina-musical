// The only sounds that aren't the songs': a swell into a new section, a cymbal on it, and the hit of the landing. No notes.
import * as synth from './synth.ts';

export type Sound = 'crash' | 'impact' | { swell: number };

export class Kit {
  private readonly made = new Map<string, AudioBuffer>();
  private readonly ctx: BaseAudioContext;
  constructor(ctx: BaseAudioContext) { this.ctx = ctx; }

  play(sound: Sound, at: number, gain: number, out: AudioNode): void {
    const key = JSON.stringify(sound);
    let buffer = this.made.get(key);
    if (!buffer) {
      const [l, r] = sound === 'crash' ? synth.crash() : sound === 'impact' ? synth.impact() : synth.reversed(sound.swell);
      buffer = this.ctx.createBuffer(2, l.length, synth.SR);
      buffer.copyToChannel(l, 0);
      buffer.copyToChannel(r, 1);
      this.made.set(key, buffer);
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const level = this.ctx.createGain();
    level.gain.value = gain;
    source.connect(level).connect(out);
    source.start(at);
  }
}
