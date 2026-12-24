// A minimal AudioBuffer and decoding context for tests that run engine audio code without Web Audio: planar float32
// channels, and a "decoder" for planar 16-bit PCM bodies (tests serve those instead of FLAC files).
export class FakeAudioBuffer implements AudioBuffer {
  readonly sampleRate: number;
  readonly length: number;
  private readonly channels: Float32Array<ArrayBuffer>[];

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.sampleRate = sampleRate;
    this.length = length;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  get duration(): number {
    return this.length / this.sampleRate;
  }

  get numberOfChannels(): number {
    return this.channels.length;
  }

  getChannelData(channel: number): Float32Array<ArrayBuffer> {
    return this.channels[channel];
  }

  copyFromChannel(destination: Float32Array<ArrayBuffer>, channel: number, offset = 0): void {
    destination.set(this.channels[channel].subarray(offset, offset + destination.length));
  }

  copyToChannel(source: Float32Array<ArrayBuffer>, channel: number, offset = 0): void {
    this.channels[channel].set(source, offset);
  }
}

/** Planar 16-bit PCM: the channel count in the first int16, then each channel in turn. */
export function pcmBody(channels: readonly Int16Array[]): ArrayBuffer {
  const out = new Int16Array(1 + channels.length * channels[0].length);
  out[0] = channels.length;
  channels.forEach((ch, c) => out.set(ch, 1 + c * ch.length));
  return out.buffer;
}

/** decodeAudioData for pcmBody's bodies (sample / 32768, as the real decoders give 16-bit FLAC), at 48 kHz. */
export const fakeDecodingContext = {
  createBuffer: (channels: number, length: number, sampleRate: number): AudioBuffer => new FakeAudioBuffer(channels, length, sampleRate),
  decodeAudioData: async (data: ArrayBuffer): Promise<AudioBuffer> => {
    const all = new Int16Array(data);
    const channels = all[0];
    const length = (all.length - 1) / channels;
    const buffer = new FakeAudioBuffer(channels, length, 48000);
    for (let c = 0; c < channels; c++) buffer.copyToChannel(Float32Array.from(all.subarray(1 + c * length, 1 + (c + 1) * length), (v) => v / 32768), c);
    return buffer;
  },
};

/** An AudioParam that keeps only its last value (automation lands at once: no test here listens). */
class FakeParam {
  value: number;
  constructor(value: number) {
    this.value = value;
  }
  setValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  linearRampToValueAtTime(value: number): this {
    return this.setValueAtTime(value);
  }
  exponentialRampToValueAtTime(value: number): this {
    return this.setValueAtTime(value);
  }
  cancelScheduledValues(): this {
    return this;
  }
  cancelAndHoldAtTime(): this {
    return this;
  }
}

class FakeNode {
  connect<T>(destination: T): T {
    return destination;
  }
  disconnect(): void {}
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
}

class FakeBiquad extends FakeNode {
  type = 'lowpass';
  readonly frequency = new FakeParam(350);
  readonly context: FakeAudioContext;
  constructor(context: FakeAudioContext) {
    super();
    this.context = context;
  }
}

class FakeDelay extends FakeNode {
  readonly delayTime = new FakeParam(0);
}

class FakeBufferSource extends FakeNode {
  buffer: AudioBuffer | null = null;
  start(): void {}
  stop(): void {}
}

/**
 * A silent Web Audio context for the engine's players in tests: nodes that connect and params that keep their last
 * value, a clock the test moves (`currentTime`), and decodeAudioData for `silentBody`'s bodies: a silent buffer that long.
 */
export class FakeAudioContext {
  currentTime = 0;
  readonly sampleRate: number;
  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }
  createGain(): FakeGain {
    return new FakeGain();
  }
  createBiquadFilter(): FakeBiquad {
    return new FakeBiquad(this);
  }
  createDelay(): FakeDelay {
    return new FakeDelay();
  }
  createBufferSource(): FakeBufferSource {
    return new FakeBufferSource();
  }
  async decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer> {
    const [seconds] = new Float64Array(data);
    return new FakeAudioBuffer(1, Math.round(seconds * this.sampleRate), this.sampleRate);
  }
}

/** A "file" FakeAudioContext decodes to `seconds` of silence. */
export const silentBody = (seconds: number): ArrayBuffer => Float64Array.of(seconds).buffer;
