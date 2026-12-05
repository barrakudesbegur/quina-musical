// The balanced draw of one group of sides: the sides that meet in a round (one card type's side, printed from one pool).
// The user (5 Dec): no duplicates, the same chance of winning for every card, and as few Line ties as possible, above
// all on the cards sold first. Cards are sold in number order, so the draw is greedy in that order: each card is the
// best one given the cards before it, and the first cards sold are the cleanest.
//
// Per card, in this order of importance:
// - **hard rules:** 12 different songs; no line shares 3 or more songs with another line of the group (so no line repeats
//   either); no two sides share more than `maxShared` songs; `fits` (the run's no-repeat record across every type);
// - **song balance:** every song is on as many cards as every other, at every number: after any card, a song's count is
//   at most 2 above the least-used song's (`balanceWeight` keeps it to 1 wherever it can). A song on more cards would
//   make those cards' lines land together more often;
// - **Line ties:** two lines on different cards can only finish on the same landing through a song they share, and
//   lines that share 2 songs tie several times more often than lines that share 1. So a pair of songs that is already
//   together in a line is avoided (`linePairWeight`): the first ~100 cards have no pair of songs twice in a line, and
//   after that each pair is in as few lines as the numbers allow;
// - **Quina ties and fairness:** a pair of songs already together on a card is avoided too (`cardPairWeight`), which
//   keeps how many songs two cards share low and even.
//
// Each card is built from several seeded starts (least-used songs first, lines grown to avoid used pairs), each
// improved by swaps until none helps; the cheapest that keeps the hard rules wins. Deterministic: the same songs,
// amount and seed always give the same cards. Self-contained (no imports), so the tests run it as it is.

export interface BalanceOptions {
  /** The pool's song ids. */
  songs: readonly number[];
  /** How many sides to draw, in number order. */
  amount: number;
  /** The draw's seed. */
  seed: string;
  /** The run's no-repeat record (uniqueness.ts) across every type: false refuses a side. Default: anything fits. */
  fits?: (lines: number[][]) => boolean;
  /** Called with each side as it's taken, so the record can add it. */
  taken?: (lines: number[][], index: number) => void;
  lines?: number;
  perLine?: number;
  /** The most songs two sides of the group may share. */
  maxShared?: number;
  /** Seeded starts per card. */
  starts?: number;
  balanceWeight?: number;
  linePairWeight?: number;
  cardPairWeight?: number;
}

export const BALANCE_DEFAULTS = {
  lines: 3,
  perLine: 4,
  maxShared: 5,
  starts: 12,
  balanceWeight: 400,
  linePairWeight: 60,
  cardPairWeight: 1,
} as const;

/** What a line pays for 3 songs already together in a line: never worth it (the hard rule refuses it anyway). */
const TRIPLE_PENALTY = 1e9;

/** A string's 32-bit hash (FNV-1a, then mixed), the seed of the random generator. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/** Mulberry32: a small seeded random generator in [0, 1). */
export function seededRandomFrom(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Why a group can't be drawn: too few songs, or a card no start can draw within the hard rules. */
export class BalanceError extends Error {}

/**
 * `amount` sides of one group, each `lines` lines of `perLine` song ids, in number order (index 0 = the group's first
 * card). Throws a BalanceError when the pool is too small or a card can't keep the hard rules.
 */
export function balancedSides(options: BalanceOptions): number[][][] {
  const o = { ...BALANCE_DEFAULTS, fits: () => true, taken: () => {}, ...options };
  const n = o.songs.length;
  const perCard = o.lines * o.perLine;
  if (new Set(o.songs).size !== n) throw new BalanceError('a song is listed twice in the pool');
  if (n < perCard) throw new BalanceError(`the pool has ${n} songs; a side needs ${perCard}`);
  const random = seededRandomFrom(o.seed);

  // Songs by index 0..n−1; everything below works on indexes.
  const count = new Int32Array(n);
  const linePair = new Int32Array(n * n);
  const cardPair = new Int32Array(n * n);
  /** Every triple of songs in a line so far (a, b, c sorted), as a·n² + b·n + c. */
  const triples = new Uint8Array(n * n * n);
  /** Each side so far, as a bit set of its songs (for the overlap cap). */
  const sides: Uint32Array[] = [];
  /** For each song, the sides so far that hold it (by index into `sides`). */
  const songSides: number[][] = Array.from({ length: n }, () => []);
  const words = Math.ceil(n / 32);
  const out: number[][][] = [];

  const tripleKey = (a: number, b: number, c: number): number => {
    if (a > b) [a, b] = [b, a];
    if (b > c) [b, c] = [c, b];
    if (a > b) [a, b] = [b, a];
    return (a * n + b) * n + c;
  };
  /** Whether `s` can join `line` (the other songs of its line) without a triple already used. */
  const tripleFree = (s: number, line: readonly number[]): boolean => {
    for (let i = 0; i < line.length; i++)
      for (let j = i + 1; j < line.length; j++) if (triples[tripleKey(s, line[i], line[j])]) return false;
    return true;
  };

  for (let index = 0; index < o.amount; index++) {
    let min = Infinity;
    for (let s = 0; s < n; s++) if (count[s] < min) min = count[s];
    // A song may be taken while it is at most 1 above the least used: after the card, none is more than 2 above.
    const allowed: number[] = [];
    for (let s = 0; s < n; s++) if (count[s] <= min + 1) allowed.push(s);
    const songCost = (s: number): number => o.balanceWeight * (count[s] - min);
    /** A line's own cost: its pairs already together in a line, and a heavy price for a triple already in one. */
    const lineCost = (line: readonly number[]): number => {
      let c = 0;
      for (let i = 0; i < line.length; i++)
        for (let j = i + 1; j < line.length; j++) {
          c += o.linePairWeight * linePair[line[i] * n + line[j]];
          for (let k = j + 1; k < line.length; k++) if (triples[tripleKey(line[i], line[j], line[k])]) c += TRIPLE_PENALTY;
        }
      return c;
    };
    /** What `s` costs in `line` (its other songs) on `card` (its other songs). */
    const placeCost = (s: number, line: readonly number[], card: readonly number[]): number => {
      let c = songCost(s);
      for (const t of line) c += o.linePairWeight * linePair[s * n + t];
      for (const t of card) c += o.cardPairWeight * cardPair[s * n + t];
      return c;
    };
    const cardCost = (lines: readonly number[][]): number => {
      let c = 0;
      const all = lines.flat();
      for (const s of all) c += songCost(s);
      for (const line of lines) c += lineCost(line);
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) c += o.cardPairWeight * cardPair[all[i] * n + all[j]];
      return c;
    };
    const legal = (lines: readonly number[][]): boolean => {
      for (const line of lines)
        for (let i = 0; i < line.length; i++)
          for (let j = i + 1; j < line.length; j++) for (let k = j + 1; k < line.length; k++) if (triples[tripleKey(line[i], line[j], line[k])]) return false;
      const bits = new Uint32Array(words);
      for (const s of lines.flat()) bits[s >>> 5] |= 1 << (s & 31);
      for (const side of sides) {
        let shared = 0;
        for (let w = 0; w < words; w++) shared += popcount(side[w] & bits[w]);
        if (shared > o.maxShared) return false;
      }
      return true;
    };

    /** One seeded start: lines grown song by song from the cheapest allowed songs, random among equals. */
    const start = (): number[][] | null => {
      const lines: number[][] = Array.from({ length: o.lines }, () => []);
      const on = new Set<number>();
      for (let slot = 0; slot < perCard; slot++) {
        const line = lines[slot % o.lines];
        let best = -1;
        let bestCost = Infinity;
        for (const s of allowed) {
          if (on.has(s) || !tripleFree(s, line)) continue;
          const c = placeCost(s, line, [...on]) + random() * 0.5;
          if (c < bestCost) [best, bestCost] = [s, c];
        }
        if (best < 0) return null;
        line.push(best);
        on.add(best);
      }
      return lines;
    };

    /** Swaps until none lowers the cost: a song for one not on the card, or two songs of different lines. */
    const improve = (lines: number[][]): number[][] => {
      for (let pass = 0; pass < 10; pass++) {
        let better = false;
        const on = new Set(lines.flat());
        for (let l = 0; l < o.lines; l++)
          for (let p = 0; p < o.perLine; p++) {
            const was = lines[l][p];
            const line = lines[l].filter((_, i) => i !== p);
            const card = lines.flat().filter((s) => s !== was);
            const tripleCost = (s: number): number => (tripleFree(s, line) ? 0 : TRIPLE_PENALTY);
            const now = placeCost(was, line, card) + tripleCost(was);
            let best = was;
            let bestCost = now;
            for (const s of allowed) {
              if (on.has(s)) continue;
              const c = placeCost(s, line, card) + tripleCost(s);
              if (c < bestCost - 1e-9) [best, bestCost] = [s, c];
            }
            if (best !== was) {
              lines[l][p] = best;
              on.delete(was);
              on.add(best);
              better = true;
            }
          }
        for (let a = 0; a < o.lines; a++)
          for (let b = a + 1; b < o.lines; b++)
            for (let p = 0; p < o.perLine; p++)
              for (let q = 0; q < o.perLine; q++) {
                const before = lineCost(lines[a]) + lineCost(lines[b]);
                [lines[a][p], lines[b][q]] = [lines[b][q], lines[a][p]];
                if (lineCost(lines[a]) + lineCost(lines[b]) < before - 1e-9) better = true;
                else [lines[a][p], lines[b][q]] = [lines[b][q], lines[a][p]];
              }
        if (!better) break;
      }
      return lines;
    };

    const has = (j: number, s: number): boolean => (sides[j][s >>> 5] & (1 << (s & 31))) !== 0;
    /** When the card shares more than `maxShared` songs with an earlier side: swaps that bring every overlap within
     * the cap, the cheapest first. Leaves the card as it is when no swap helps (legal() then refuses it). */
    const repair = (lines: number[][]): number[][] => {
      for (let step = 0; step < 40; step++) {
        const shared = new Int32Array(sides.length);
        for (const s of lines.flat()) for (const j of songSides[s]) shared[j]++;
        let excess = 0;
        for (let j = 0; j < sides.length; j++) if (shared[j] > o.maxShared) excess += shared[j] - o.maxShared;
        if (!excess) return lines;
        const on = new Set(lines.flat());
        let best: [number, number, number] | null = null;
        let bestScore = Infinity;
        for (let l = 0; l < o.lines; l++)
          for (let p = 0; p < o.perLine; p++) {
            const was = lines[l][p];
            const line = lines[l].filter((_, i) => i !== p);
            const card = lines.flat().filter((x) => x !== was);
            const now = placeCost(was, line, card);
            let freed = 0;
            for (const j of songSides[was]) if (shared[j] > o.maxShared) freed++;
            if (!freed) continue;
            for (const s of allowed) {
              if (on.has(s) || !tripleFree(s, line)) continue;
              let added = 0;
              for (const j of songSides[s]) if (shared[j] - (has(j, was) ? 1 : 0) >= o.maxShared) added++;
              const change = added - freed;
              if (change >= 0) continue;
              const score = change * 1e6 + placeCost(s, line, card) - now;
              if (score < bestScore) [best, bestScore] = [[l, p, s], score];
            }
          }
        if (!best) return lines;
        lines[best[0]][best[1]] = best[2];
      }
      return lines;
    };

    let chosen: number[][] | null = null;
    let chosenCost = Infinity;
    for (let attempt = 0; attempt < o.starts * 20 && (chosen === null || attempt < o.starts); attempt++) {
      const first = start();
      if (!first) continue;
      const lines = repair(improve(first));
      if (!legal(lines)) continue;
      const ids = lines.map((line) => line.map((s) => o.songs[s]));
      if (!o.fits(ids)) continue;
      const c = cardCost(lines);
      if (c < chosenCost) [chosen, chosenCost] = [lines.map((line) => [...line]), c];
    }
    if (!chosen) throw new BalanceError(`card ${index + 1} of ${o.amount}: no draw keeps the rules (no repeated line or side, at most ${o.maxShared} songs shared). Use more songs or fewer cards.`);

    const all = chosen.flat();
    for (const s of all) count[s]++;
    for (const line of chosen) {
      for (let i = 0; i < line.length; i++)
        for (let j = i + 1; j < line.length; j++) {
          linePair[line[i] * n + line[j]]++;
          linePair[line[j] * n + line[i]]++;
          for (let k = j + 1; k < line.length; k++) triples[tripleKey(line[i], line[j], line[k])] = 1;
        }
    }
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        cardPair[all[i] * n + all[j]]++;
        cardPair[all[j] * n + all[i]]++;
      }
    const bits = new Uint32Array(words);
    for (const s of all) bits[s >>> 5] |= 1 << (s & 31);
    for (const s of all) songSides[s].push(sides.length);
    sides.push(bits);
    const ids = chosen.map((line) => line.map((s) => o.songs[s]));
    o.taken(ids, index);
    out.push(ids);
  }
  return out;
}

function popcount(x: number): number {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
