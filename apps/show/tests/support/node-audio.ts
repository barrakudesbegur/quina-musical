// What the Node audio tests share (tests/node-audio/): node-web-audio-api's globals as the show process has them, the
// relay's routes as the engine's fetch (on the night's repertoire, 2026, when it is prepared here), Math.random seeded
// per scene (the reverb's noise and the synths' noise), and measuring a render.
import fs from 'node:fs';
import path from 'node:path';
import { installWebAudioGlobals } from '../../engine/src/hosts/node/audio.ts';
import { mediaFetch } from '../../engine/src/hosts/node/media-fetch.ts';
import { mediaRoutes } from '../../relay/media-routes.ts';
import { loadRepertoire } from '../../relay/repertoire.ts';

/** The show process's limiter look-ahead (night/main.ts). */
export const NODE_GRAPH = { processingLatencySec: 0.008 };
export const SR = 48000;

installWebAudioGlobals();

/** The night's repertoire, if its analysis and decoded audio are here; the scenes need its songs. */
function night() {
  try {
    const repertoire = loadRepertoire('2026');
    const ready = fs.existsSync(path.join(repertoire.dataDir, 'analysis', 'index.json')) && fs.existsSync(path.join(repertoire.cacheDir, '12', 'mix.flac'));
    return ready ? repertoire : null;
  } catch {
    return null;
  }
}
const NIGHT = night();
export const NIGHT_PREPARED = NIGHT != null;
export const SKIP_WITHOUT_NIGHT = NIGHT_PREPARED ? false : 'the 2026 repertoire is not prepared here (data/out, data/cache)';

/** The engine's fetch on the night's repertoire, read-only, as the show process installs it. */
export function useNightMedia(): void {
  if (!NIGHT) throw new Error('the 2026 repertoire is not prepared here');
  globalThis.fetch = mediaFetch({ routes: mediaRoutes(NIGHT), repertoire: NIGHT.name });
}

/** Math.random as a fixed sequence (the scenes are seeded, as the harness's were). */
export function seedMathRandom(seed: number): () => void {
  const original = Math.random;
  let s = seed >>> 0;
  Math.random = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  return () => (Math.random = original);
}

/** Every channel of a rendered buffer, copied out. */
export function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, c) => {
    const data = new Float32Array(buffer.length);
    buffer.copyFromChannel(data, c);
    return data;
  });
}

/** The loudest sample, dBFS, and how many samples pass `overDb`. */
export function peakOf(channels: readonly Float32Array[], overDb = -1): { peakDb: number; over: number } {
  const limit = 10 ** (overDb / 20);
  let peak = 0;
  let over = 0;
  for (const data of channels) {
    for (const v of data) {
      const a = Math.abs(v);
      if (a > peak) peak = a;
      if (a > limit) over++;
    }
  }
  return { peakDb: 20 * Math.log10(Math.max(peak, 1e-12)), over };
}

/** RMS of frames [from, to) over every channel. */
export function rmsOf(channels: readonly Float32Array[], from: number, to: number): number {
  let sum = 0;
  let n = 0;
  for (const data of channels) {
    for (let i = Math.max(0, from); i < Math.min(to, data.length); i++) {
      sum += data[i] * data[i];
      n++;
    }
  }
  return n ? Math.sqrt(sum / n) : 0;
}
