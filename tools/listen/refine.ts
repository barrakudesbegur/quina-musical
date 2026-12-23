// The second listen of drafted hooks (hooks.ts): a few seconds round each one, where an ear is precise, so it lands on the
// very beat its part starts on. Many clips to a call: nearly all of a call's cost is its fixed part.
//
//   node tools/listen/refine.ts DRAFT.json OUT.json [--before 5] [--after 4]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadRepertoire } from '../../apps/show/relay/repertoire.ts';
import { listen } from './astra.ts';
import type { Draft, DraftHook } from './hooks.ts';

const PER_CALL = 14;
const AT_ONCE = 3;
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['clips'], properties: { clips: { type: 'array', items: {
    type: 'object', additionalProperties: false, required: ['clip', 'heard', 'sec', 'sings_from'],
    properties: { clip: { type: 'integer' }, heard: { type: 'boolean' }, sec: { type: 'number' }, sings_from: { type: ['number', 'null'] } },
  } } },
};

export interface RefinedHook extends DraftHook {
  /** Where the part's first strong beat falls, heard up close; null when it isn't in the clip. */
  beatSec: number | null;
  /** Where the line sung into it starts, when a singer comes in before the beat. */
  singsFromSec: number | null;
}

const prompt = (hooks: readonly DraftHook[]) => `Each attached file is a few seconds of a song in which a part starts:
${hooks.map((h, i) => `${i + 1}. ${h.what}${h.words ? `: «${h.words}»` : ' (instrumental)'}`).join('\n')}
For each clip ("clip": its number above) say when that part's first strong beat falls: the "one" of its first bar, where the band hits and a dancer would land. "sec": that moment in the clip's own seconds, to a twentieth, listening closely. "sings_from": when its first line starts being sung before that beat (an upbeat such as «y» or «oh»), the second it starts, else null. "heard": false when the part doesn't start in this clip.`;

if (import.meta.main) {
  const { values, positionals: [input, out] } = parseArgs({ allowPositionals: true, options: { before: { type: 'string', default: '5' }, after: { type: 'string', default: '4' } } });
  if (!input || !out) throw new Error('usage: node tools/listen/refine.ts DRAFT.json OUT.json');
  const [before, after] = [Number(values.before), Number(values.after)];
  const repertoire = loadRepertoire(process.env.QUINA_REPERTOIRE ?? '2026');
  const drafts = JSON.parse(fs.readFileSync(input, 'utf8')) as Draft[];
  const all = drafts.flatMap((d) => d.hooks.map((hook) => ({ song: d.song, hook })));
  const calls = Array.from({ length: Math.ceil(all.length / PER_CALL) }, (_, i) => all.slice(i * PER_CALL, (i + 1) * PER_CALL));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-'));
  const refined = new Map<DraftHook, RefinedHook>();
  let tokens = 0;
  const work = calls.entries();
  // A few calls at a time, each worker taking the next one.
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const [c, call] of work) {
      const files = call.map(({ song, hook }, i) => {
        const file = path.join(dir, `${c}-${i}.wav`);
        const from = Math.max(0, hook.sec - before);
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-t', String(hook.sec + after - from), '-i', path.join(repertoire.cacheDir, String(song), 'mix.flac'), '-ac', '1', '-ar', '24000', file]);
        return file;
      });
      const heard = await listen(prompt(call.map((x) => x.hook)), files, { schema: SCHEMA, timeoutMs: 600_000 });
      tokens += heard.tokens.input + heard.tokens.output;
      for (const r of (JSON.parse(heard.text) as { clips: { clip: number; heard: boolean; sec: number; sings_from: number | null }[] }).clips) {
        const { hook } = call[r.clip - 1] ?? {};
        if (!hook) continue;
        const from = Math.max(0, hook.sec - before);
        refined.set(hook, { ...hook, beatSec: r.heard ? from + r.sec : null, singsFromSec: r.heard && r.sings_from != null ? from + r.sings_from : null });
      }
      for (const file of files) fs.rmSync(file);
    }
  }));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.writeFileSync(out, JSON.stringify(drafts.map((d) => ({ song: d.song, hooks: d.hooks.map((h) => refined.get(h) ?? { ...h, beatSec: null, singsFromSec: null }) })), null, 1));
  console.log(`${refined.size} of ${all.length} hooks · ${calls.length} calls · ${tokens} tokens`);
}
