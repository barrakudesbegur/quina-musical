// The last listen of drafted hooks: each song started exactly where its draft lands, as the show will. One that starts late
// or early moves by the beats heard, and the move stays only if, heard again, it starts right. Only drafts nobody touched.
//
//   node tools/listen/settle.ts WORDS.json [--log LOG.json]      WORDS: what refine.ts wrote (the words sung at each hook)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadRepertoire } from '../../apps/show/relay/repertoire.ts';
import { listen } from './astra.ts';
import type { Draft } from './hooks.ts';

const PER_CALL = 14;
const AT_ONCE = 3;
const HEARD_SEC = 5;
const SCHEMA = { type: 'object', additionalProperties: false, required: ['clips'], properties: { clips: { type: 'array', items: {
  type: 'object', additionalProperties: false, required: ['clip', 'heard', 'starts', 'beats'],
  properties: { clip: { type: 'integer' }, heard: { type: 'string' }, starts: { type: 'string', enum: ['on it', 'too early', 'too late', 'another moment'] }, beats: { type: 'number' } },
} } } };

interface Hook { song: number; key: string; sec: number; what: string; words: string }
interface Verdict { starts: 'on it' | 'too early' | 'too late' | 'another moment'; beats: number; heard: string }

const { values, positionals: [wordsFile] } = parseArgs({ allowPositionals: true, options: { log: { type: 'string' } } });
if (!wordsFile) throw new Error('usage: node tools/listen/settle.ts WORDS.json [--log LOG.json]');
const repertoire = loadRepertoire(process.env.QUINA_REPERTOIRE ?? '2026');
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const words = new Map((read(wordsFile) as Draft[]).map((d) => [d.song, new Map(d.hooks.map((h) => [h.what.slice(0, 80), h.words]))]));
const fileOf = (song: number) => path.join(repertoire.overridesDir, `${song}.json`);
const drafts: Hook[] = [...words].flatMap(([song, said]) => Object.entries(read(fileOf(song)).autoHooks as Record<string, { downbeatSec: number; what?: string; provisional?: boolean }>)
  .flatMap(([key, h]) => (h.provisional && h.what && said.has(h.what) ? [{ song, key, sec: h.downbeatSec, what: h.what, words: said.get(h.what) ?? '' }] : [])));

let tokens = 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'starts-'));
async function hear(hooks: readonly Hook[]): Promise<Map<Hook, Verdict>> {
  const verdicts = new Map<Hook, Verdict>();
  const calls = Array.from({ length: Math.ceil(hooks.length / PER_CALL) }, (_, i) => hooks.slice(i * PER_CALL, (i + 1) * PER_CALL));
  const work = calls.entries();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const [c, call] of work) {
      const files = call.map((h, i) => {
        const file = path.join(dir, `${c}-${i}.wav`);
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(h.sec), '-t', String(HEARD_SEC), '-i', path.join(repertoire.cacheDir, String(h.song), 'mix.flac'), '-ac', '1', '-ar', '24000', file]);
        return file;
      });
      const answer = await listen(`Each file is a song cut to start at a chosen moment, the way a DJ drops into it. The part it should start on:
${call.map((h, i) => `${i + 1}. ${h.what}${h.words ? `: «${h.words}»` : ''}`).join('\n')}
For each: "heard": the first words or sounds, as they come. "starts": does the file start right on the first strong beat of that part ("on it"), too early (something else comes first), too late (the part had already begun: its first words or its first bar are missing), or is it another moment of the song? One or two short unaccented words sung just before the beat may be missing: that is still "on it". "beats": by about how many beats it is off, counting them (0 when on it).`, files, { schema: SCHEMA, timeoutMs: 600_000 });
      tokens += answer.tokens.input + answer.tokens.output;
      for (const v of (JSON.parse(answer.text) as { clips: (Verdict & { clip: number })[] }).clips) if (call[v.clip - 1]) verdicts.set(call[v.clip - 1], v);
      for (const file of files) fs.rmSync(file);
    }
  }));
  return verdicts;
}

const first = await hear(drafts);
const moved = new Map<Hook, Hook>();
for (const [h, v] of first) {
  if ((v.starts !== 'too late' && v.starts !== 'too early') || !(v.beats > 0) || v.beats > 8) continue;
  const { beats, downbeats } = read(path.join(repertoire.dataDir, 'analysis', `${h.song}.json`)) as { beats: number[]; downbeats: number[] };
  const near = (list: number[], x: number) => list.reduce((best, y) => (Math.abs(y - x) < Math.abs(best - x) ? y : best));
  const at = beats.indexOf(near(beats, h.sec));
  const to = beats[Math.max(0, at + Math.round(v.beats) * (v.starts === 'too late' ? -1 : 1))];
  // Three beats or more off is a bar line missed by one: on the nearest one.
  const sec = v.beats >= 3 ? near(downbeats.filter((d) => Math.abs(d - h.sec) > 0.3), to) : to;
  if (sec != null && Math.abs(sec - h.sec) > 0.1) moved.set(h, { ...h, sec });
}
const second = await hear([...moved.values()]);
fs.rmSync(dir, { recursive: true, force: true });

let kept = 0;
for (const [h, to] of moved) {
  if (second.get(to)?.starts !== 'on it') continue;
  // The file as it is now: a hook the user took or moved meanwhile is theirs.
  const file = read(fileOf(h.song));
  const now = file.autoHooks?.[h.key];
  if (!now?.provisional || now.downbeatSec !== h.sec) continue;
  now.downbeatSec = Math.round(to.sec * 1e4) / 1e4;
  fs.writeFileSync(`${fileOf(h.song)}.tmp`, JSON.stringify(file, null, 2) + '\n');
  fs.renameSync(`${fileOf(h.song)}.tmp`, fileOf(h.song));
  kept++;
}
const count = (s: Verdict['starts']) => [...first.values()].filter((v) => v.starts === s).length;
if (values.log) fs.writeFileSync(values.log, JSON.stringify([...first].map(([h, v]) => ({ ...h, ...v, movedTo: moved.get(h)?.sec ?? null, then: moved.has(h) ? second.get(moved.get(h)!)?.starts : null })), null, 1));
console.log(`${first.size} drafts heard: ${count('on it')} on it, ${count('too late')} late, ${count('too early')} early, ${count('another moment')} another moment · ${moved.size} moved, ${kept} heard right after it · ${tokens} tokens`);
