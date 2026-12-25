// The only sounds that aren't the songs': a cymbal, the hit of a landing and the wheel's peg. No notes. Each is synthesized once and played as a one-shot.
import * as synth from './synth.ts';

export type Sound = 'crash' | 'impact' | 'tick';

const MAKE: Record<Sound, () => synth.Stereo> = { crash: synth.crash, impact: synth.impact, tick: synth.tick };

export class Kit {
  private readonly made = new Map<Sound, AudioBuffer>();
  private readonly ctx: BaseAudioContext;
  private readonly out: AudioNode;
  constructor(ctx: BaseAudioContext, out: AudioNode) { this.ctx = ctx; this.out = out; }

  play(sound: Sound, at: number, gain: number): void {
    let buffer = this.made.get(sound);
    if (!buffer) {
      const [l, r] = MAKE[sound]();
      buffer = this.ctx.createBuffer(2, l.length, synth.SR);
      buffer.copyToChannel(l, 0);
      buffer.copyToChannel(r, 1);
      this.made.set(sound, buffer);
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const level = this.ctx.createGain();
    level.gain.value = gain;
    source.connect(level).connect(this.out);
    source.start(at);
  }
}
