// Draft a song's hooks by ear: the model hears whole songs and says where each one's most recognisable moments start. Its
// times are only as fine as an ear's over a whole song: refine.ts listens again up close, and a person decides.
//
//   node tools/listen/hooks.ts OUT.json ID [ID …] [--effort low]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadRepertoire } from '../../apps/show/relay/repertoire.ts';
import { listen } from './astra.ts';

export interface DraftHook { sec: number; words: string; what: string; strength: number }
export interface Draft { song: number; hooks: DraftHook[] }

const object = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const SCHEMA = object({ songs: { type: 'array', items: object({
  song: { type: 'integer' },
  hooks: { type: 'array', items: object({ sec: { type: 'number' }, words: { type: 'string' }, what: { type: 'string' }, strength: { type: 'integer' } }) },
}) } });

const prompt = (names: readonly string[]) => `A music bingo night for all ages in Catalonia plays songs from their hook: the moment where the most recognisable part starts, on the first beat of a bar, so the whole room knows the song within two seconds and sings along. The attached files are whole songs, in this order:
${names.map((n, i) => `${i + 1}. ${n}`).join('\n')}
For each song ("song": its number above) give 4 hooks, the strongest first:
- the first is the best one: almost always the start of the most famous chorus, or its title line, with the full band and beat already going. When the same chorus comes several times, choose the one that hits hardest from its first beat;
- the others are for when the song comes back later in the night, so they must feel fresh: clearly different moments, at least 8 seconds apart: another chorus that sounds different, the post-chorus or dance break, the famous riff with the beat under it, a singalong bridge, a verse everyone can sing;
- a hook has energy from its first second, because it follows another loud song. Leave out quiet openings, a voice alone over soft chords, fade-ins and outros, unless that very moment is what the song is famous for. Give fewer than 4 when the song doesn't have them.
"sec": the exact second in the file where that part's first strong beat falls, to a tenth, as precisely as you can hear it. When the singer starts just before the beat, it is still the beat. "words": the words sung right at that beat, or "" when it's instrumental. "what": what the moment is, in a few words. "strength": 1 to 10, how sure the room is to recognise it at once.`;

/** One call takes about this much audio (it refuses 20 minutes or so). */
const MINUTES_PER_CALL = 13;
const AT_ONCE = 3;

if (import.meta.main) {
  const { values, positionals: [out, ...ids] } = parseArgs({ allowPositionals: true, options: { effort: { type: 'string', default: 'low' } } });
  if (!out || !ids.length) throw new Error('usage: node tools/listen/hooks.ts OUT.json ID …');
  const repertoire = loadRepertoire(process.env.QUINA_REPERTOIRE ?? '2026');
  const { songs } = JSON.parse(fs.readFileSync(path.join(repertoire.dataDir, 'analysis/index.json'), 'utf8')) as { songs: { id: number; title: string; artist: string; durationSec: number }[] };
  // Each call's songs are saved as they come: a run that stops goes on where it was.
  const drafts: Draft[] = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) as Draft[] : [];
  const calls: (typeof songs)[] = [[]];
  const minutes = (call: typeof songs) => call.reduce((n, s) => n + s.durationSec / 60, 0);
  for (const id of ids.map(Number)) {
    const song = songs.find((s) => s.id === id);
    if (!song) throw new Error(`no song ${id}`);
    if (drafts.some((d) => d.song === id)) continue;
    if (calls.at(-1)!.length && minutes([...calls.at(-1)!, song]) > MINUTES_PER_CALL) calls.push([]);
    calls.at(-1)!.push(song);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'songs-'));
  let tokens = 0;
  const failed: string[] = [];
  const work = calls.filter((c) => c.length).entries();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const [k, call] of work) {
      const files = call.map(({ id }) => {
        const file = path.join(dir, `${id}.mp3`);
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(repertoire.cacheDir, String(id), 'mix.flac'), '-ac', '1', '-ar', '24000', '-b:a', '64k', file]);
        return file;
      });
      try {
        const heard = await listen(prompt(call.map((s) => `${s.title}, ${s.artist}`)), files, { schema: SCHEMA, effort: values.effort, timeoutMs: 600_000 });
        tokens += heard.tokens.input + heard.tokens.output;
        for (const s of (JSON.parse(heard.text) as { songs: Draft[] }).songs) if (call[s.song - 1]) drafts.push({ song: call[s.song - 1].id, hooks: s.hooks });
        fs.writeFileSync(out, JSON.stringify(drafts, null, 1));
      } catch (error) {
        failed.push(`call ${k + 1} (${call.map((s) => s.id).join(' ')}): ${error instanceof Error ? error.message : error}`);
      }
      for (const file of files) fs.rmSync(file);
    }
  }));
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`${drafts.length} songs drafted · ${tokens} tokens${failed.map((f) => `\nfailed: ${f}`).join('')}`);
  if (failed.length) process.exitCode = 1;
}
