// How fair a group of sides is and how often it ties, measured by playing many rounds (the user, 5 Dec: "same chance of
// winning", "minimizes the linea tie chance, at least on the firstly sold cards"). A round's Queue is a uniform random
// order of the pool, as the engine's Shuffle draws it. The rules are the engine's (apps/show/engine/src/game/cards.ts and
// shuffle.ts), mirrored here for speed and checked against them in apps/show/tests/ui/cards-fairness.test.ts:
// - a card's Line is the first of its 3 lines to have all 4 songs landed; its Quina, all 12; the first Line (or Quina) is
//   a Tie when two or more cards get it on the same landing;
// - the tie-free Shuffle redraws the Queue until neither the first Line nor the first Quina is a Tie, so on the night
//   the winners come from the draws without a Tie: `winsTieFree` counts those;
// - the Desgraciat: a card falls at the first landing of one of its songs, unless that landing would take every card
//   still standing out (then it counts for none, D180); the last card standing wins. It never ties.
// Self-contained (no imports), so the tests run it as it is.

/** A side: its lines of song ids. */
export type Side = readonly (readonly number[])[];

export interface FairnessOptions {
  /** The pool's song ids. */
  pool: readonly number[];
  sides: readonly Side[];
  /** Rounds to play. */
  runs: number;
  seed?: number;
}

export interface Fairness {
  runs: number;
  cards: number;
  /** Rounds whose first Line is a Tie. */
  lineTies: number;
  /** Rounds whose first Quina is a Tie. */
  quinaTies: number;
  /** Rounds the tie-free Shuffle would redraw: the first Line or the first Quina is a Tie. */
  redraws: number;
  /** Each card's first Lines and Quinas won alone, over the rounds the tie-free Shuffle keeps (no Tie in either). */
  lineWins: number[];
  quinaWins: number[];
  /** Each card's wins as the Desgraciat's last card standing (every round; it never ties). */
  lastStanding: number[];
  /** The rounds kept by the tie-free Shuffle. */
  kept: number;
}

/** Mulberry32, the same generator as report.ts. */
function random32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One round along `order` (song indexes, in landing order): the first Line and Quina (the landing, how many cards
 * get it then, and the first of them) and the Desgraciat's last card standing (−1 if none). `at`, `standing`: scratch. */
function outcome(cards: readonly number[][][], bySong: readonly number[][], order: readonly number[], at: Int32Array, standing: Uint8Array) {
  const n = order.length;
  for (let i = 0; i < n; i++) at[order[i]] = i;
  let line = Infinity;
  let lineCard = -1;
  let lineCards = 0;
  let quina = Infinity;
  let quinaCard = -1;
  let quinaCards = 0;
  for (let c = 0; c < cards.length; c++) {
    let first = Infinity;
    let full = -1;
    for (const songs of cards[c]) {
      let done = -1;
      for (const s of songs) if (at[s] > done) done = at[s];
      if (done < first) first = done;
      if (done > full) full = done;
    }
    if (first < line) [line, lineCard, lineCards] = [first, c, 1];
    else if (first === line) lineCards++;
    if (full < quina) [quina, quinaCard, quinaCards] = [full, c, 1];
    else if (full === quina) quinaCards++;
  }
  // The Desgraciat along the same order (the engine's standingRun).
  standing.fill(1);
  let left = cards.length;
  for (let i = 0; i < n && left > 1; i++) {
    const hit = bySong[order[i]].filter((c) => standing[c]);
    if (hit.length && hit.length < left) {
      for (const c of hit) standing[c] = 0;
      left -= hit.length;
    }
  }
  return { line, lineCard, lineCards, quina, quinaCard, quinaCards, lastStanding: left === 1 ? standing.indexOf(1) : -1 };
}

/** Song indexes for `sides` over `pool`, and each song's cards. */
function indexed(pool: readonly number[], sides: readonly Side[]) {
  const index = new Map(pool.map((id, i) => [id, i]));
  const cards = sides.map((side) =>
    side.map((line) =>
      line.map((id) => {
        const i = index.get(id);
        if (i === undefined) throw new Error(`song ${id} is not in the pool`);
        return i;
      }),
    ),
  );
  const bySong: number[][] = Array.from({ length: pool.length }, () => []);
  cards.forEach((card, c) => {
    for (const s of new Set(card.flat())) bySong[s].push(c);
  });
  return { index, cards, bySong };
}

/** One round along `queue` (song ids, every song of the pool once): what playRounds counts, by card index. For the
 * tests, which check it against the engine's rules. */
export function roundOutcome(pool: readonly number[], sides: readonly Side[], queue: readonly number[]) {
  const { index, cards, bySong } = indexed(pool, sides);
  const order = queue.map((id) => index.get(id)!);
  return outcome(cards, bySong, order, new Int32Array(pool.length), new Uint8Array(cards.length));
}

/** Play `runs` rounds of `sides` over `pool`: ties, redraws and each card's wins. */
export function playRounds({ pool, sides, runs, seed = 1 }: FairnessOptions): Fairness {
  const n = pool.length;
  const { cards, bySong } = indexed(pool, sides);
  const random = random32(seed);
  const order = Array.from({ length: n }, (_, i) => i);
  const at = new Int32Array(n);
  const standing = new Uint8Array(cards.length);
  const result: Fairness = {
    runs,
    cards: cards.length,
    lineTies: 0,
    quinaTies: 0,
    redraws: 0,
    lineWins: new Array(cards.length).fill(0),
    quinaWins: new Array(cards.length).fill(0),
    lastStanding: new Array(cards.length).fill(0),
    kept: 0,
  };
  for (let run = 0; run < runs; run++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const o = outcome(cards, bySong, order, at, standing);
    if (o.lineCards > 1) result.lineTies++;
    if (o.quinaCards > 1) result.quinaTies++;
    if (o.lineCards > 1 || o.quinaCards > 1) result.redraws++;
    else {
      result.kept++;
      result.lineWins[o.lineCard]++;
      result.quinaWins[o.quinaCard]++;
    }
    if (o.lastStanding >= 0) result.lastStanding[o.lastStanding]++;
  }
  return result;
}

/** A spread of wins across cards, beside what chance alone would give with this many rounds. */
export interface WinSpread {
  /** Wins a card would get if every card had the same chance. */
  expected: number;
  min: number;
  max: number;
  /** The spread's coefficient of variation (standard deviation ÷ mean). */
  cv: number;
  /** The coefficient of variation chance alone gives (a multinomial with equal chances). */
  noiseCv: number;
  /** cv ÷ noiseCv: about 1 when every card has the same chance; above 1 by how much the cards really differ. */
  ratio: number;
}

export function winSpread(wins: readonly number[]): WinSpread {
  const total = wins.reduce((a, b) => a + b, 0);
  const k = wins.length;
  const mean = total / k;
  const variance = wins.reduce((a, w) => a + (w - mean) ** 2, 0) / k;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  const noiseCv = mean > 0 ? Math.sqrt(mean * (1 - 1 / k)) / mean : 0;
  return { expected: mean, min: Math.min(...wins), max: Math.max(...wins), cv, noiseCv, ratio: noiseCv > 0 ? cv / noiseCv : 0 };
}

/** How the group is built: song counts, line pairs repeated, songs shared between cards. */
export interface Structure {
  cards: number;
  /** The least and most cards a song is on. */
  songMin: number;
  songMax: number;
  /** The largest gap between the most and least used song after any card (every prefix). */
  worstPrefixGap: number;
  /** Pairs of lines (on different cards) sharing exactly 2 songs; sharing 3 or more. */
  linePairs2: number;
  linePairs3: number;
  /** The first card with a line sharing 2 songs with an earlier line (1-based), or null. */
  firstPairRepeat: number | null;
  /** How many pairs of cards share k songs, k = 0, 1, 2… */
  sharedHistogram: number[];
  /** The most songs two cards share. */
  maxShared: number;
}

export function structure(pool: readonly number[], sides: readonly Side[]): Structure {
  const count = new Map(pool.map((id) => [id, 0]));
  let worstPrefixGap = 0;
  const linePair = new Map<string, number>();
  let linePairs2 = 0;
  let linePairs3 = 0;
  let firstPairRepeat: number | null = null;
  const lines: { card: number; songs: Set<number> }[] = [];
  sides.forEach((side, c) => {
    for (const id of side.flat()) count.set(id, (count.get(id) ?? 0) + 1);
    const values = [...count.values()];
    worstPrefixGap = Math.max(worstPrefixGap, Math.max(...values) - Math.min(...values));
    for (const line of side) {
      const songs = new Set(line);
      for (const other of lines) {
        if (other.card === c) continue;
        let shared = 0;
        for (const s of songs) if (other.songs.has(s)) shared++;
        if (shared === 2) linePairs2++;
        if (shared >= 3) linePairs3++;
        if (shared >= 2 && firstPairRepeat === null) firstPairRepeat = c + 1;
      }
      lines.push({ card: c, songs });
      const sorted = [...line].sort((a, b) => a - b);
      for (let i = 0; i < sorted.length; i++)
        for (let j = i + 1; j < sorted.length; j++) {
          const key = `${sorted[i]},${sorted[j]}`;
          linePair.set(key, (linePair.get(key) ?? 0) + 1);
        }
    }
  });
  const sets = sides.map((side) => new Set(side.flat()));
  const sharedHistogram: number[] = [];
  let maxShared = 0;
  for (let a = 0; a < sets.length; a++)
    for (let b = a + 1; b < sets.length; b++) {
      let shared = 0;
      for (const s of sets[a]) if (sets[b].has(s)) shared++;
      while (sharedHistogram.length <= shared) sharedHistogram.push(0);
      sharedHistogram[shared]++;
      if (shared > maxShared) maxShared = shared;
    }
  const values = [...count.values()];
  return {
    cards: sides.length,
    songMin: Math.min(...values),
    songMax: Math.max(...values),
    worstPrefixGap,
    linePairs2,
    linePairs3,
    firstPairRepeat,
    sharedHistogram,
    maxShared,
  };
}

/** A plain random draw, as the cards were drawn before 5 Dec (12 songs from a shuffle, no balance): the baseline the
 * report compares against. No repeated side or line, as before. */
export function randomSides(pool: readonly number[], amount: number, seed: number, lines = 3, perLine = 4): number[][][] {
  const random = random32(seed);
  const seen = new Set<string>();
  const out: number[][][] = [];
  while (out.length < amount) {
    const ids = [...pool];
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const side = Array.from({ length: lines }, (_, l) => ids.slice(l * perLine, (l + 1) * perLine));
    const keys = [side.flat(), ...side].map((x) => [...x].sort((a, b) => a - b).join(','));
    if (keys.some((k, i) => seen.has(`${i ? 'l' : 'c'}${k}`))) continue;
    keys.forEach((k, i) => seen.add(`${i ? 'l' : 'c'}${k}`));
    out.push(side);
  }
  return out;
}
