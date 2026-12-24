// The lab's clips marked by ear (tools/listen: a model listens, blind to which version it hears).
//
//   node apps/show/tools/suspense-lab/hear.ts DIR [--only 101,43] [--again 2]     marks, into marks.json
//   node apps/show/tools/suspense-lab/hear.ts DIR --against OTHER_DIR             each song's versions against each other, into rank.json
//   node apps/show/tools/suspense-lab/hear.ts DIR --ask "Which word is cut, and when?" --only 101
//
// A folder is lab.ts's, or page.ts's (its clips.json and MP3s), so an older version can be compared once its WAVs are gone.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { listen } from '../../../../tools/listen/astra.ts';

const MARKS = {
  oneTrack: 'it sounds like one track somebody made, not songs pasted one after another (0: pasted; 10: one record)',
  confident: 'it knows where it goes: the groove never hesitates, every entrance is on time and on purpose (0: it struggles, stops and starts over; 10: total swagger)',
  tune: 'every voice and riff is in tune with the groove under it and with the others (0: painful clashes)',
  words: 'the singers get whole words and lines, cut at the right moment (0: cut mid-word all the time)',
  known: 'the pieces are the famous bits: people of all ages would point and shout "it is that one!"',
  grows: 'the tension climbs to the end',
  cheer: 'a room of 300 at a village Christmas party would cheer and sing',
  landing: 'the last stop and the next song landing are satisfying',
  overall: 'how cool it is, as a mashup a good DJ would be proud of',
} as const;
type Mark = keyof typeof MARKS;
const KEYS = Object.keys(MARKS) as Mark[];
const num = { type: 'number' };
const str = { type: 'string' };
const strict = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const list = (items: unknown) => ({ type: 'array', items });
const SCHEMA = strict({ clips: list(strict({ clip: { type: 'integer' }, heard: str, ...Object.fromEntries(KEYS.map((k) => [k, num])), sour_at: list(num), best: str, best_at: num, weakest: str, weakest_at: num, fix: str })) });
interface Clip { file: string; option: string; opens: number; lands: number; aId: number; dir: string }
type Heard = Clip & Record<Mark, number> & { heard: string; sour_at: number[]; best: string; best_at: number; weakest: string; weakest_at: number; fix: string };

/** The clips of lab.ts's folder, or of a page's. */
function clipsIn(dir: string): Clip[] {
  const page = path.join(dir, 'clips.json');
  if (!fs.existsSync(page)) return (JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) as Clip[]).map((c) => ({ ...c, dir }));
  return (JSON.parse(fs.readFileSync(page, 'utf8')) as (Clip & { songId: number })[]).map((c) => ({ ...c, aId: c.songId, dir }));
}
const shuffled = <T>(x: readonly T[], seed: number) => x.map((c, i) => [((i + seed) * 7919) % 10007, c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
const SCENE = 'At a village Christmas party with music bingo, a song is playing. The presenters press "suspense": while they hold the room, for as long as they like, the DJ makes a live mashup with the playing song and songs still to come, until they let go and the next song lands.';

async function mark(clips: readonly Clip[], seed: number): Promise<Heard[]> {
  const mixed = shuffled(clips, seed);
  const calls = Array.from({ length: Math.ceil(mixed.length / 6) }, (_, i) => mixed.slice(i * 6, (i + 1) * 6));
  return (await Promise.all(calls.map(async (call) => {
    const { text } = await listen(`${SCENE} Each attached clip is one: a few seconds of the song, the suspense, the next song. When the suspense starts and when the next song lands, in seconds: ${call.map((c, i) => `clip ${i + 1}: ${c.opens} and ${c.lands}`).join('; ')}.
Judge only the suspense and the landing, like a demanding club DJ known for mashups. For each clip ("clip": its place, from 1), first "heard": which songs or voices you hear in the suspense, in order. Then marks from 0 to 10 with halves, on the whole scale (5 is mediocre, 8 really good, 10 rare):
${KEYS.map((k) => `- "${k}": ${MARKS[k]}`).join('\n')}
"sour_at": the seconds where something is out of tune. "best" and "best_at", "weakest" and "weakest_at": the best and the weakest moment, what it is and its second. "fix": the one change that would make it cooler, concretely.`, call.map((c) => path.join(c.dir, c.file)), { schema: SCHEMA, timeoutMs: 900_000 });
    return (JSON.parse(text) as { clips: (Omit<Heard, keyof Clip> & { clip: number })[] }).clips.flatMap(({ clip, ...m }) => (call[clip - 1] ? [{ ...call[clip - 1], ...m } as Heard] : []));
  }))).flat();
}
const mean = (x: readonly number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);

/** Each song's versions in one call, in a different order for every song: which would you play? */
async function rank(clips: readonly Clip[]): Promise<{ song: number; ranking: { option: string; why: string }[] }[]> {
  return Promise.all([...new Set(clips.map((c) => c.aId))].map(async (song, n) => {
    const own = shuffled(clips.filter((c) => c.aId === song), n * 3 + 1);
    const { text } = await listen(`${SCENE} These ${own.length} clips are the same moment, told in different ways (${own.map((c, i) => `clip ${i + 1}: the suspense starts at ${c.opens} s, the next song lands at ${c.lands} s`).join('; ')}). Rank them, best first: which sounds the coolest, like a confident mashup by a great DJ that makes the room go wild? One short reason each.`, own.map((c) => path.join(c.dir, c.file)), { schema: strict({ ranking: list(strict({ clip: { type: 'integer' }, why: str })) }), timeoutMs: 900_000 });
    return { song, ranking: (JSON.parse(text) as { ranking: { clip: number; why: string }[] }).ranking.map((r) => ({ option: own[r.clip - 1].option, why: r.why })) };
  }));
}

if (import.meta.main) {
  const { values, positionals: [dir] } = parseArgs({ allowPositionals: true, options: { only: { type: 'string' }, option: { type: 'string' }, ask: { type: 'string' }, against: { type: 'string' }, versions: { type: 'string', default: 'tension,today' }, again: { type: 'string', default: '1' }, seed: { type: 'string', default: '1' } } });
  const only = values.only?.split(',').map(Number);
  const clips = clipsIn(dir).filter((c) => (!only || only.includes(c.aId)) && (!values.option || c.option === values.option));
  if (values.ask) {
    const { text } = await listen(`${SCENE}\n${values.ask}\nIn order: ${clips.map((c, i) => `clip ${i + 1}: the suspense starts at ${c.opens} s, the next song lands at ${c.lands} s`).join('; ')}.`, clips.map((c) => path.join(c.dir, c.file)), { timeoutMs: 900_000 });
    console.log(`${clips.map((c, i) => `${i + 1} ${c.file}`).join('\n')}\n${text}`);
  } else if (values.against) {
    const songs = new Set(clips.map((c) => c.aId));
    const others = clipsIn(values.against).filter((c) => songs.has(c.aId) && values.versions.split(',').includes(c.option) && !clips.some((k) => k.aId === c.aId && k.option === c.option));
    const ranked = await rank([...clips, ...others]);
    fs.writeFileSync(path.join(dir, 'rank.json'), JSON.stringify(ranked, null, 1));
    for (const r of ranked) console.log(r.song, r.ranking.map((x) => `${x.option}: ${x.why}`).join('\n   > '));
  } else {
    const heard = (await Promise.all(Array.from({ length: Number(values.again) }, (_, i) => mark(clips, Number(values.seed) + i * 31)))).flat();
    fs.writeFileSync(path.join(dir, 'marks.json'), JSON.stringify(heard, null, 1));
    for (const h of [...heard].sort((x, y) => x.file.localeCompare(y.file))) console.log(`${h.file.padEnd(22)} ${KEYS.map((k) => `${k} ${h[k]}`).join('  ')}\n   ${h.heard}\n   + ${h.best} (${h.best_at} s)\n   - ${h.weakest} (${h.weakest_at} s)${h.sour_at.length ? ` · sour at ${h.sour_at.join(', ')}` : ''}\n   > ${h.fix}`);
    for (const option of new Set(heard.map((h) => h.option))) console.log(option.padEnd(10), KEYS.map((k) => `${k} ${mean(heard.filter((h) => h.option === option).map((h) => h[k])).toFixed(1)}`).join('  '));
  }
}
