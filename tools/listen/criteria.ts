// Transitions marked against criteria, so a type can be judged by many of its transitions: which to fix, which to drop.
//
//   node tools/listen/criteria.ts DIR [DIR …] [--out FILE.json]      DIRs from apps/show/tools/render-transitions.ts
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { listen } from './astra.ts';
import { clipsOf, type Clip } from './judge.ts';

const PER_CALL = 8;
const AT_ONCE = 4;
/** What each mark asks, from 0 (it fails) to 10 (perfect). */
export const CRITERIA = {
  finishes: 'the outgoing song is left at a natural point: the singer finishes the sentence, the phrase resolves (0: cut in the middle of a word)',
  flow: 'the energy never drops: no dead air, no awkward silence, there is always a beat or a sound carrying the room (0: an awkward hole)',
  intro: 'the incoming song is prepared: something of it, or a build that belongs to it, leads into it (0: it starts out of nowhere)',
  landing: 'the moment the new song lands hits: on the beat, with impact, on a recognisable moment (0: limp or off the beat)',
  effects: 'the effects and the layered sounds help: long enough, in time, not harsh, not covering the music (0: they sound broken or annoying)',
  overall: 'how good it is as a DJ transition at a lively party for all ages',
} as const;
type Criterion = keyof typeof CRITERIA;
const KEYS = Object.keys(CRITERIA) as Criterion[];
const SCHEMA = { type: 'object', additionalProperties: false, required: ['clips'], properties: { clips: { type: 'array', items: {
  type: 'object', additionalProperties: false, required: ['clip', 'heard', ...KEYS, 'worst', 'worst_at'],
  properties: { clip: { type: 'integer' }, heard: { type: 'string' }, ...Object.fromEntries(KEYS.map((k) => [k, { type: 'integer' }])), worst: { type: 'string' }, worst_at: { type: 'number' } },
} } } };

export type Marked = Clip & Record<Criterion, number> & { dir: string; heard: string; worst: string; worst_at: number };

export async function mark(dirs: readonly string[]): Promise<Marked[]> {
  const clips = dirs.flatMap((dir) => clipsOf(dir).map((c) => ({ ...c, dir })));
  // Types mixed in every call, so a call's mood doesn't fall on one of them.
  const mixed = clips.map((c, i) => [((i * 7919) % 10007) / 10007, c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
  const calls = Array.from({ length: Math.ceil(mixed.length / PER_CALL) }, (_, i) => mixed.slice(i * PER_CALL, (i + 1) * PER_CALL));
  const out: Marked[] = [];
  let tokens = 0;
  const work = calls.values();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const call of work) {
      const answer = await listen(`Each attached clip is one DJ transition: a song is playing, the DJ moves to another, and the new one lands. Mark each clip ("clip": its place, from 1), listening like a demanding club DJ. First "heard": in one sentence, what happens. Then integers from 0 to 10, using the whole scale (5 is mediocre, 8 is really good, 10 is rare):
${KEYS.map((k) => `- "${k}": ${CRITERIA[k]}`).join('\n')}
"worst": the worst thing in it, in a few words, and "worst_at": its second in the clip.`, call.map((c) => path.join(c.dir, c.file)), { schema: SCHEMA, timeoutMs: 600_000 });
      tokens += answer.tokens.input + answer.tokens.output;
      for (const r of (JSON.parse(answer.text) as { clips: (Omit<Marked, keyof Clip | 'dir'> & { clip: number })[] }).clips) {
        const { clip, ...marks } = r;
        if (call[clip - 1]) out.push({ ...call[clip - 1], ...marks } as Marked);
      }
    }
  }));
  console.error(`${calls.length} calls · ${tokens} tokens`);
  return out;
}

const mean = (x: readonly number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);

export function table(marked: readonly Marked[]): string {
  const types = [...new Set(marked.map((m) => m.name))].map((name) => ({ name, of: marked.filter((m) => m.name === name) }))
    .sort((a, b) => mean(a.of.map((m) => m.overall)) - mean(b.of.map((m) => m.overall)));
  const row = (name: string, of: readonly Marked[]) => `${name.padEnd(20)} ${String(of.length).padStart(3)}  ${KEYS.map((k) => mean(of.map((m) => m[k])).toFixed(1).padStart(8)).join(' ')}  ${String(of.filter((m) => m.overall <= 4).length).padStart(4)}`;
  return [`${'type'.padEnd(20)}   n  ${KEYS.map((k) => k.padStart(8)).join(' ')}   bad`, ...types.map((t) => row(t.name, t.of)), row('all', marked)].join('\n');
}

if (import.meta.main) {
  const { values, positionals: dirs } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
  const marked = await mark(dirs);
  if (values.out) fs.writeFileSync(values.out, JSON.stringify(marked, null, 1));
  console.log(table(marked));
}
