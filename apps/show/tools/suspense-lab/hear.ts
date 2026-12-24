// The lab's clips marked by ear (tools/listen: a model listens, blind to which option it hears), and one question about any.
//
//   node apps/show/tools/suspense-lab/hear.ts DIR [--options makina,today] [--only FILE,FILE] [--out marks.json]
//   node apps/show/tools/suspense-lab/hear.ts DIR --rank          each song's options against each other, into rank.json
//   node apps/show/tools/suspense-lab/hear.ts DIR --ask "When is anything out of tune?" --only 101-133-makina.wav
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { listen } from '../../../../tools/listen/astra.ts';

const MARKS = {
  tune: 'the added instruments are in tune with the song: same key, right chords, no sour notes (0: painful clashes; 10: everything belongs together)',
  time: 'the added drums and bass lock with the singer and the song (0: two tempos fighting; 10: as if recorded together)',
  produced: 'it sounds like a finished track by a producer: balanced, full, good sounds (0: cheap synth demo or a metronome on top of a song)',
  grows: 'it keeps growing in steps, with tension and something new to follow, and never tires or stalls',
  party: 'a room of 300 people of all ages, dancing at a Christmas party, would go wild (0: they stop dancing)',
  landing: 'the end: the stop just before, and the next song landing, feel satisfying and well timed (0: limp or confusing)',
  overall: 'how much you want to hear this again at the party',
} as const;
type Mark = keyof typeof MARKS;
const KEYS = Object.keys(MARKS) as Mark[];
const num = { type: 'number' };
const str = { type: 'string' };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['clips'], properties: { clips: { type: 'array', items: {
  type: 'object', additionalProperties: false, required: ['clip', 'heard', 'genre', ...KEYS, 'sour_at', 'best', 'worst', 'worst_at', 'fix'],
  properties: { clip: { type: 'integer' }, heard: str, genre: str, ...Object.fromEntries(KEYS.map((k) => [k, num])), sour_at: { type: 'array', items: num }, best: str, worst: str, worst_at: num, fix: str },
} } } };
interface Clip { file: string; option: string; opens: number; release: number; lands: number; a: string; b: string }
export type Heard = Clip & Record<Mark, number> & { heard: string; genre: string; sour_at: number[]; best: string; worst: string; worst_at: number; fix: string };
const PER_CALL = 7;

export async function mark(dir: string, clips: readonly Clip[], seed = 1): Promise<Heard[]> {
  const mixed = clips.map((c, i) => [(((i + seed) * 7919) % 10007) / 10007, c] as const).sort((x, y) => x[0] - y[0]).map(([, c]) => c);
  const calls = Array.from({ length: Math.ceil(mixed.length / PER_CALL) }, (_, i) => mixed.slice(i * PER_CALL, (i + 1) * PER_CALL));
  const answers = await Promise.all(calls.map(async (call) => {
    const { text, tokens } = await listen(`At a Christmas party with music bingo, a song is playing. At about second 7 the presenters start a "suspense": they hold the room, dancing, for as long as they like while the music does something special with the song that's playing. When they let go, the next song lands. Each attached clip is one: a few seconds of the song, the suspense, then the next song. When each suspense starts and when the next song lands, in seconds: ${call.map((c, i) => `clip ${i + 1}: ${c.opens} and ${c.lands}`).join('; ')}.
Mark each clip ("clip": its place, from 1) like a demanding producer of dance music who also runs village parties. First "heard": in one sentence, what happens to the song. "genre": the dance genre the suspense sounds like, or "none". Then marks from 0 to 10 with halves, using the whole scale (5 is mediocre, 8 is really good, 10 is rare):
${KEYS.map((k) => `- "${k}": ${MARKS[k]}`).join('\n')}
"sour_at": the seconds where a note is out of tune or against the chord (empty if none). "best" and "worst": the best and the worst thing in it, in a few words; "worst_at": its second. "fix": the one change that would improve it most, concretely, as you'd tell the producer.`, call.map((c) => path.join(dir, c.file)), { schema: SCHEMA, timeoutMs: 900_000 });
    console.error(`${call.length} clips · ${tokens.input + tokens.output} tokens`);
    return (JSON.parse(text) as { clips: (Omit<Heard, keyof Clip> & { clip: number })[] }).clips.flatMap(({ clip, ...marks }) => (call[clip - 1] ? [{ ...call[clip - 1], ...marks } as Heard] : []));
  }));
  return answers.flat();
}
interface Ranked { song: number; ranking: { option: string; why: string }[] }
/** Each song's options against each other in one call, blind and in a different order for every song: which would you play? */
export async function rank(dir: string, clips: readonly (Clip & { aId: number })[]): Promise<Ranked[]> {
  const songs = [...new Set(clips.map((c) => c.aId))];
  const schema = { type: 'object', additionalProperties: false, required: ['ranking'], properties: { ranking: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['clip', 'why'], properties: { clip: { type: 'integer' }, why: str } } } } };
  return Promise.all(songs.map(async (song, n) => {
    const own = clips.filter((c) => c.aId === song);
    const order = own.map((_, i) => own[(i * 3 + n * 2) % own.length]);
    const heard = own.length % 3 ? order : own;
    const { text } = await listen(`At a Christmas party of 300 people of all ages in a Catalan village, with music bingo, the presenters hold the room in suspense before the next song for as long as they like. These ${heard.length} clips are the same moment, told in different ways: the same song, the suspense, the same next song (${heard.map((c, i) => `clip ${i + 1}: it starts at ${c.opens} s and the next song lands at ${c.lands} s`).join('; ')}). Which would you play? Rank them all, best first, for how exciting and fun the suspense itself is for the room, not for how good the original songs are. One short reason each.`, heard.map((c) => path.join(dir, c.file)), { schema, timeoutMs: 900_000 });
    return { song, ranking: (JSON.parse(text) as { ranking: { clip: number; why: string }[] }).ranking.map((r) => ({ option: heard[r.clip - 1].option, why: r.why })) };
  }));
}

const mean = (x: readonly number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
export function table(heard: readonly Heard[]): string {
  const row = (name: string, of: readonly Heard[]) => `${name.padEnd(26)} ${String(of.length).padStart(2)} ${KEYS.map((k) => mean(of.map((h) => h[k])).toFixed(1).padStart(8)).join(' ')}  min ${Math.min(...of.map((h) => h.overall))}`;
  const options = [...new Set(heard.map((h) => h.option))];
  return [`${''.padEnd(26)}  n ${KEYS.map((k) => k.padStart(8)).join(' ')}`, ...options.map((o) => row(o, heard.filter((h) => h.option === o)))].join('\n');
}

if (import.meta.main) {
  const { values, positionals: [dir] } = parseArgs({ allowPositionals: true, options: { options: { type: 'string' }, only: { type: 'string' }, out: { type: 'string' }, ask: { type: 'string' }, rank: { type: 'boolean', default: false }, seed: { type: 'string', default: '1' }, again: { type: 'string', default: '1' } } });
  const all = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) as Clip[];
  const clips = all.filter((c) => (!values.options || values.options.split(',').includes(c.option)) && (!values.only || values.only.split(',').some((f) => c.file.startsWith(f))));
  if (values.rank) {
    const ranked = await rank(dir, clips as (Clip & { aId: number })[]);
    fs.writeFileSync(path.join(dir, 'rank.json'), JSON.stringify(ranked, null, 1));
    for (const r of ranked) console.log(r.song, r.ranking.map((x) => x.option).join(' > '));
  } else if (values.ask) {
    const { text } = await listen(`${values.ask}\n\nThe clips, in order: ${clips.map((c, i) => `${i + 1}: the suspense starts at ${c.opens} s, the next song lands at ${c.lands} s`).join('; ')}.`, clips.map((c) => path.join(dir, c.file)), { timeoutMs: 900_000 });
    console.log(clips.map((c, i) => `${i + 1} ${c.file}`).join('\n'), `\n${text}`);
  } else {
    const heard = (await Promise.all(Array.from({ length: Number(values.again) }, (_, i) => mark(dir, clips, Number(values.seed) + i * 31)))).flat();
    fs.writeFileSync(values.out ?? path.join(dir, 'marks.json'), JSON.stringify(heard, null, 1));
    for (const h of [...heard].sort((x, y) => x.file.localeCompare(y.file))) console.log(`${h.file.padEnd(24)} ${KEYS.map((k) => `${k} ${h[k]}`).join('  ')}\n   ${h.genre} · ${h.heard}\n   + ${h.best}\n   - ${h.worst} (${h.worst_at} s)${h.sour_at.length ? ` · sour at ${h.sour_at.join(', ')}` : ''}\n   > ${h.fix}`);
    console.log(table(heard));
  }
}
