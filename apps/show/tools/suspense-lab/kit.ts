// The kit in the Web Audio graph: each sound synthesized once and kept, each hit one AudioBufferSource.
import type { Style } from './styles.ts';
import type { Hit, Sound, Warp } from './remix.ts';
import { rateAt } from './remix.ts';
import * as synth from './synth.ts';

export class Kit {
  private readonly made = new Map<string, AudioBuffer>();
  /** What synthesizing cost, in ms, and how many sources it started. */
  madeMs = 0;
  sources = 0;
  private readonly ctx: BaseAudioContext;
  private readonly kickShape: Style['kick'];
  private readonly cents: number;
  private readonly bpm: number;

  /** `cents`: the song's tuning, with what its final speed adds. */
  constructor(ctx: BaseAudioContext, { kick, cents, bpm }: { kick: Style['kick']; cents: number; bpm: number }) {
    this.ctx = ctx;
    this.kickShape = kick;
    this.cents = cents;
    this.bpm = bpm;
  }

  private make(s: Sound): synth.Stereo {
    const c = this.cents;
    if (s.kind === 'snare') return synth.snare(s.pitch);
    if (s.kind === 'swell') return synth.reversed(s.sec);
    if (s.kind === 'tom') return synth.tom(s.midi, c);
    if (s.kind === 'tick') return synth.tick(s.midi, c);
    if (s.kind === 'pulse') return synth.pulseNote(s.midi, c, s.sec, s.bright);
    if (s.kind === 'bass') return s.voice === 'donk' ? synth.donk(s.midi, c, s.sec) : synth.offBass(s.midi, c, s.sec, s.bright);
    if (s.kind === 'lead') {
      if (s.voice === 'piano') return synth.piano(s.notes, c, s.sec);
      if (s.voice === 'stab') return synth.sawStab(s.notes, c, s.sec, s.shape ?? { bright: s.bright, fall: 0.12, hall: 0.8 });
      return synth.raveLead(s.notes[0], c, s.sec, s.bright, 45 / this.bpm);
    }
    switch (s.voice) {
      case 'kick': return synth.kick(this.kickShape);
      case 'clap': return synth.clap();
      case 'hat': return synth.closedHat();
      case 'open': return synth.openHat(0.3);
      case 'ride': return synth.ride(0.5);
      case 'crash': return synth.crash();
      case 'impact': return synth.impact();
    }
  }

  private buffer(s: Sound): AudioBuffer {
    const key = JSON.stringify(s);
    let b = this.made.get(key);
    if (!b) {
      const began = performance.now();
      const [l, r] = this.make(s);
      this.madeMs += performance.now() - began;
      b = this.ctx.createBuffer(2, l.length, synth.SR);
      b.copyToChannel(l, 0);
      b.copyToChannel(r, 1);
      this.made.set(key, b);
    }
    return b;
  }

  /** `w`: the song's speed, which its notes follow while it climbs. */
  play(hit: Hit, out: AudioNode, w: Warp | null): void {
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer(hit.sound);
    if (w && ['bass', 'lead', 'tom', 'pulse', 'tick'].includes(hit.sound.kind)) source.playbackRate.value = rateAt(w, hit.at) / w.top;
    const gain = this.ctx.createGain();
    gain.gain.value = hit.gain;
    source.connect(gain).connect(out);
    source.start(hit.at);
    if (hit.stop != null) {
      gain.gain.setValueAtTime(hit.gain, hit.stop - 0.012);
      gain.gain.linearRampToValueAtTime(0, hit.stop);
      source.stop(hit.stop);
    }
    this.sources++;
  }

  get sounds(): number {
    return this.made.size;
  }
}
