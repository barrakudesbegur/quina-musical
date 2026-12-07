// «Anunci»'s chime, way louder (the user, 7 Dec 2026, after a test game: "the chime is too low, should play way louder"):
// the decoded chime is raised by CHIME.gainDb and its strikes held under CHIME.peakDb by a look-ahead limiter, once, as it
// loads (chime.ts). A bell's strikes peak far above the ring that carries it, so a plain gain would hit the master
// limiter long before the chime is loud; flattening only the strikes' first milliseconds raises the whole ring. The
// peak is the ceiling's at «Campaneta»'s highest (configs: see CHIME). Pure: frames in, frames changed in place.

export interface ChimeLevel {
  /** The gain on the prepared file (tools/prep/voices.py normalizes its peak to −6 dBFS). */
  gainDb: number;
  /** No sample passes this after the gain. */
  peakDb: number;
  /** The gain is down this long before a strike that needs it… */
  attackSec: number;
  /** …and comes back up over about this long (a one-pole release's time constant). */
  releaseSec: number;
}

const gainOf = (db: number) => 10 ** (db / 20);

/**
 * Raise `channels` (one buffer's, the same length each) by `level.gainDb`, every sample held at or under `level.peakDb`:
 * the gain each frame needs is taken `attackSec` early (a sliding minimum), recovers over `releaseSec`, and is smoothed
 * by a moving average as long as the attack, which never rises above what any frame inside its window needs.
 */
export function raiseChime(channels: readonly Float32Array[], sampleRate: number, level: ChimeLevel): void {
  const frames = channels[0]?.length ?? 0;
  if (frames === 0) return;
  const gain = gainOf(level.gainDb);
  const peak = gainOf(level.peakDb);
  const attack = Math.max(1, Math.round(level.attackSec * sampleRate));
  // What each frame needs: 1, or less where a channel's sample would pass the peak.
  const need = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let m = 0;
    for (const c of channels) m = Math.max(m, Math.abs(c[i] ?? 0));
    need[i] = m * gain > peak ? peak / (m * gain) : 1;
  }
  // Look ahead: the least any frame in [i, i + attack] needs (a monotonic deque, O(frames)), with the release.
  const ahead = new Float32Array(frames);
  const deque = new Int32Array(frames + attack + 1);
  let head = 0;
  let tail = 0;
  let next = 0;
  const recover = Math.exp(-1 / Math.max(1, level.releaseSec * sampleRate));
  let held = 1;
  for (let i = 0; i < frames; i++) {
    for (; next <= Math.min(frames - 1, i + attack); next++) {
      while (tail > head && (need[deque[tail - 1] ?? 0] ?? 1) >= (need[next] ?? 1)) tail--;
      deque[tail++] = next;
    }
    while ((deque[head] ?? 0) < i) head++;
    const least = need[deque[head] ?? i] ?? 1;
    held = Math.min(least, 1 - (1 - held) * recover);
    ahead[i] = held;
  }
  // Smooth: the mean of the last attack + 1 frames' look-ahead gains. Each of them looked at frame i, so none is above
  // what frame i needs, nor is their mean (float rounding aside: the clamp).
  // Before the first frame the gain is 1: the clamp to each frame's own need below keeps the first ones under the peak.
  let sum = attack + 1;
  for (let i = 0; i < frames; i++) {
    const from = i - attack - 1;
    sum += (ahead[i] ?? 1) - (from >= 0 ? (ahead[from] ?? 1) : 1);
    const g = Math.min(sum / (attack + 1), need[i] ?? 1) * gain;
    for (const c of channels) c[i] = (c[i] ?? 0) * g;
  }
}
