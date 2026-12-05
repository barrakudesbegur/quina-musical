// The cards' fairness and ties on the command line (the user, 5 Dec): for every type's side (the cards that meet in a
// round) and for the first N cards sold, how often the first Line and the Quina tie, how often the tie-free Shuffle
// would redraw, and whether any card has a better chance than the others, beside a plain random draw of the same
// amounts (what the cards were before 5 Dec). Nothing is written.
//
//   npm run fairness -- --repertoire 2026                         the cards the generator draws now (config.ts)
//   npm run fairness -- --repertoire 2026 --cards <cards.json>    a cards.json already written (the printed one)
//
// Options: --runs N (rounds per row, default 20000).
import { readFileSync } from 'fs';
import { CARD_AMOUNTS, CARD_TYPES, SEED } from './config';
import { generateCardsJson, type Card } from './generate-cards-json';
import { loadRepertoire, repertoireNameFrom, type RepertoireSong } from './repertoire';
import { sideSources } from './sides';
import { DrawnByPool } from './uniqueness';
import { playRounds, randomSides, structure, winSpread, type Side } from './fairness';

const argv = process.argv.slice(2);
const opt = (name: string): string | null => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? null : (argv[i + 1] ?? null);
};
const runs = Number(opt('runs') ?? 20000);
if (!Number.isInteger(runs) || runs < 100) throw new Error(`--runs needs a whole number from 100 (got ${opt('runs')})`);

const repertoire = loadRepertoire(repertoireNameFrom(argv));
const songs = JSON.parse(readFileSync(repertoire.songsJson, 'utf-8')) as RepertoireSong[];
const cardsFile = opt('cards');
const cards: Card[] = cardsFile
  ? (JSON.parse(readFileSync(cardsFile, 'utf-8')) as Card[])
  : (() => {
      const drawn = new DrawnByPool();
      return CARD_AMOUNTS.flatMap((a) => {
        const sources = sideSources(CARD_TYPES.find((t) => t.type === a.type)?.sides ?? [], songs);
        return generateCardsJson(a.type, a.first, a.amount, sources, SEED, drawn);
      });
    })();

const pct = (x: number) => `${(100 * x).toFixed(1)}%`.padStart(6);
const SOLD = [50, 100, 150, 200, 250, 300];

console.log(`Repertoire "${repertoire.name}", ${cardsFile ? `cards from ${cardsFile}` : 'the cards the generator draws now'}; ${runs} rounds a row.`);
console.log('Ties: rounds whose first Line / Quina is shared by 2+ cards. Redraws: rounds the tie-free Shuffle would reshuffle.');
console.log('Fair: how much the cards\' chances of winning really differ: their spread ÷ the spread chance alone gives with this many');
console.log('rounds. About 1 = every card has the same chance, as far as the rounds can tell; 2 = the cards differ twice as much as chance.');
console.log('Before: a plain random draw of the same amounts (how the cards were drawn until 5 Dec). Now: the balanced draw.\n');
for (const type of CARD_TYPES) {
  const ofType = cards.filter((c) => c.type === type.type).sort((a, b) => a.id - b.id);
  if (!ofType.length) continue;
  for (const { side, pool, songs: poolSongs } of sideSources(type.sides, songs)) {
    const ids = poolSongs.map((s) => s.id);
    const sides: Side[] = ofType.map((c) => (c.sides.find((s) => s.side === side)?.lines ?? []).map((l) => l.map((s) => s.id)));
    const baseline = randomSides(ids, sides.length, 7);
    const label = type.sides.find((s) => s.side === side)?.checkLabel ?? `side ${side}`;
    console.log(`── ${label}: ${type.type} side ${side}, pool ${pool} (${ids.length} songs), #${ofType[0].id}–${ofType[ofType.length - 1].id}`);
    for (const [name, set] of [['before (random)', baseline], ['now (balanced)', sides]] as const) {
      const st = structure(ids, set);
      console.log(
        `  ${name}: each song on ${st.songMin}–${st.songMax} cards (worst gap after any card: ${st.worstPrefixGap}); ` +
          `first line sharing 2 songs with an earlier line: ${st.firstPairRepeat ? `#${ofType[st.firstPairRepeat - 1].id}` : 'none'}; ` +
          `line pairs sharing 2 songs: ${st.linePairs2}, 3+: ${st.linePairs3}; most songs two cards share: ${st.maxShared}`,
      );
    }
    // The Desgraciat's side plays only the last card standing (no Line, no Quina, never a tie); the others play a Line
    // and a Quina, and the tie-free Shuffle keeps them from tying.
    const desgraciat = type.sides.find((s) => s.side === side)?.label === 'Desgraciat';
    console.log(
      desgraciat
        ? '  sold │ fair: last card standing\n       │ before   now'
        : '  sold │ Line tie        │ Quina tie       │ redraws         │ fair Line   │ fair Quina\n       │ before    now   │ before    now   │ before    now   │ before  now │ before  now',
    );
    for (const n of [...SOLD.filter((n) => n < sides.length), sides.length]) {
      const [a, b] = [baseline, sides].map((set) => playRounds({ pool: ids, sides: set.slice(0, n), runs, seed: 11 }));
      const f = (r: typeof a, k: 'lineWins' | 'quinaWins' | 'lastStanding') => winSpread(r[k]).ratio.toFixed(2).padStart(5);
      console.log(
        desgraciat
          ? `  ${String(n).padStart(4)} │ ${f(a, 'lastStanding')}   ${f(b, 'lastStanding')}`
          : `  ${String(n).padStart(4)} │ ${pct(a.lineTies / runs)}  ${pct(b.lineTies / runs)}  │ ${pct(a.quinaTies / runs)}  ${pct(b.quinaTies / runs)}  │ ${pct(a.redraws / runs)}  ${pct(b.redraws / runs)}  │ ${f(a, 'lineWins')} ${f(b, 'lineWins')} │ ${f(a, 'quinaWins')} ${f(b, 'quinaWins')}`,
      );
    }
    console.log('');
  }
}
