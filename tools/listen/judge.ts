// Have the model judge rendered transitions, many clips to a call: nearly all of a call's cost is its fixed part.
//
//   node tools/listen/judge.ts DIR [DIR …]              one review per clip of each DIR/index.json
//   node tools/listen/judge.ts --versus OLD_DIR NEW_DIR  which of two versions of each clip is better, blind
//
// It never says what a clip is, which version is new, or what was changed. In --versus the order of each pair is drawn, so
// a preference for the first or the second clip can't pass for a preference for a version.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { listen, type Heard } from './astra.ts';

const PER_CALL = 7;
const PAIRS_PER_CALL = 4;
const SETTING = 'a lively party for all ages: a song is playing, the DJ moves to another song, and the new song lands on its most recognisable moment. Listen like a demanding club DJ.';
const START_SETTING = 'a lively party for all ages: a short comic "you failed" theme, a winner\'s song or nothing at all is playing, the DJ presses the button, and the next song starts and lands on its most recognisable moment. Listen like a demanding club DJ.';
const settingOf = (clips: readonly Clip[]): string => (clips.every((c) => c.start) ? START_SETTING : SETTING);
const PROBLEMS = 'a sound cut off abruptly, dead air, rhythms or keys clashing, the new song arriving out of nowhere, an effect that is too short, too loud or masks the music, a landing without impact';

/** `start`: with no song playing before it, what was (render-transitions.ts --from). */
export interface Clip { file: string; type: string; name: string; phase: string; a: string; b: string; lands: number; start?: string }
interface Problem { at_sec: number; what: string; severity: 'minor' | 'clear' | 'ruins it' }
export interface Review { clip: number; heard: string; problems: Problem[]; best_part: string; score: number }
export interface Verdict { pair: number; better: 'first' | 'second' | 'same'; by: 'a little' | 'clearly'; why: string; first_problem: string; second_problem: string }

const object = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const text = { type: 'string' };
const list = (name: string, item: unknown) => object({ [name]: { type: 'array', items: item } });
const REVIEW = list('clips', object({
  clip: { type: 'integer' }, heard: text,
  problems: { type: 'array', items: object({ at_sec: { type: 'number' }, what: text, severity: { type: 'string', enum: ['minor', 'clear', 'ruins it'] } }) },
  best_part: text, score: { type: 'integer' },
}));
const VERSUS = list('pairs', object({
  pair: { type: 'integer' }, better: { type: 'string', enum: ['first', 'second', 'same'] }, by: { type: 'string', enum: ['a little', 'clearly'] },
  why: text, first_problem: text, second_problem: text,
}));

const chunks = <T>(items: readonly T[], size: number): T[][] => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
export const clipsOf = (dir: string): Clip[] => JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) as Clip[];
const spent = (all: readonly Heard[]) => console.error(`${all.length} calls · ${all.reduce((n, h) => n + h.tokens.input, 0)} tokens in, ${all.reduce((n, h) => n + h.tokens.output, 0)} out`);

export async function review(clips: readonly (Clip & { path: string })[]): Promise<(Review & Clip)[]> {
  const calls = chunks(clips, PER_CALL);
  const heard = await Promise.all(calls.map((call) => listen(
    `Each attached clip is one DJ transition at ${settingOf(call)} For each of the ${call.length} clips, in order (clip 1 is the first file): "heard": one or two sentences on what happens and when, in seconds of the clip. "problems": only what you really hear going wrong, with its time, for example ${PROBLEMS}. "best_part": what works. "score": 1 (amateur, embarrassing) to 10 (a great DJ). Use the whole scale, and compare the clips with each other.`,
    call.map((c) => c.path), { schema: REVIEW })));
  spent(heard);
  return heard.flatMap((h, i) => (JSON.parse(h.text) as { clips: Review[] }).clips.map((r) => ({ ...calls[i][r.clip - 1], ...r })));
}

export interface Pair extends Clip { old: string; new: string }
export async function versus(pairs: readonly Pair[]): Promise<(Pair & { winner: 'old' | 'new' | 'same'; by: string; why: string; oldProblem: string; newProblem: string })[]> {
  const drawn = pairs.map((p) => ({ ...p, newFirst: Math.random() < 0.5 }));
  const calls = chunks(drawn, PAIRS_PER_CALL);
  const heard = await Promise.all(calls.map((call) => listen(
    `The ${call.length * 2} attached clips come in pairs (files 1 and 2 are pair 1, files 3 and 4 are pair 2, and so on). Both clips of a pair are the same DJ transition between the same two songs, mixed in two ways, at ${settingOf(call)} For each pair say which mix you'd rather hear in the room, and why, from what you hear, not from what you'd expect: "better" (first, second, or same when you can't tell), "by", "why", and each one's worst problem ("" when it has none), for example ${PROBLEMS}.`,
    call.flatMap((p) => (p.newFirst ? [p.new, p.old] : [p.old, p.new])), { schema: VERSUS })));
  spent(heard);
  return heard.flatMap((h, i) => (JSON.parse(h.text) as { pairs: Verdict[] }).pairs.map((v) => {
    const { newFirst, ...p } = calls[i][v.pair - 1];
    const winner = v.better === 'same' ? 'same' : (v.better === 'first') === newFirst ? 'new' : 'old';
    return { ...p, winner, by: v.by, why: v.why, oldProblem: newFirst ? v.second_problem : v.first_problem, newProblem: newFirst ? v.first_problem : v.second_problem };
  }));
}

if (import.meta.main) {
  const { values, positionals: dirs } = parseArgs({ allowPositionals: true, options: { versus: { type: 'boolean' }, only: { type: 'string' } } });
  const wanted = (c: Clip) => !values.only || values.only.split(',').includes(c.type);
  if (values.versus) {
    const [oldDir, newDir] = dirs;
    const now = new Map(clipsOf(newDir).map((c) => [c.file, c]));
    const pairs = clipsOf(oldDir).filter((c) => now.has(c.file) && wanted(c)).map((c) => ({ ...c, old: path.join(oldDir, c.file), new: path.join(newDir, c.file) }));
    const results = await versus(pairs);
    fs.writeFileSync(path.join(newDir, 'versus.json'), JSON.stringify(results, null, 1));
    for (const r of results) console.log(`${r.winner.toUpperCase().padEnd(5)}${r.winner === 'same' ? '' : r.by.padEnd(9)} ${r.name} (${r.phase}) ${r.a} → ${r.b}\n      ${r.why}${r.newProblem ? `\n      new's worst: ${r.newProblem}` : ''}`);
    const n = (w: string) => results.filter((r) => r.winner === w).length;
    console.log(`\nnew ${n('new')} · old ${n('old')} · same ${n('same')}`);
  } else {
    const clips = dirs.flatMap((dir) => clipsOf(dir).filter(wanted).map((c) => ({ ...c, path: path.join(dir, c.file) })));
    const results = await review(clips);
    fs.writeFileSync(path.join(dirs[0], 'reviews.json'), JSON.stringify(results, null, 1));
    for (const r of [...results].sort((x, y) => x.score - y.score)) {
      console.log(`${String(r.score).padStart(2)}  ${r.name} (${r.phase}) ${r.a} → ${r.b}, lands ${r.lands}`);
      for (const p of r.problems) console.log(`      ${p.at_sec.toFixed(1)} s, ${p.severity}: ${p.what}`);
    }
  }
}
