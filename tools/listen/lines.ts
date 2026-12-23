// Where every sung sentence starts and ends, by ear: a breath isn't always the end of a sentence, and only somebody who
// understands the words can tell. Whole songs in short overlapping pieces, where its times are precise; only times are
// kept, never the words. tools/prep/levels.py puts them on the voice's own breaths and in the songs' data.
//
//   node tools/listen/lines.ts OUT_DIR [ID …]      one <id>.json per song; the ones already there are skipped
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadRepertoire } from '../../apps/show/relay/repertoire.ts';
import { listen } from './astra.ts';

const PIECE_SEC = 40;
const OVERLAP_SEC = 6;
const SECONDS_PER_CALL = 13 * 60;
const AT_ONCE = 4;
/** A sentence this near a piece's edge may be cut by it: the next piece has it whole. */
const EDGE_SEC = 1.5;
const SCHEMA = { type: 'object', additionalProperties: false, required: ['clips'], properties: { clips: { type: 'array', items: {
  type: 'object', additionalProperties: false, required: ['clip', 'sentences'],
  properties: { clip: { type: 'integer' }, sentences: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['start', 'end'], properties: { start: { type: 'number' }, end: { type: 'number' } } } } },
} } } };
const PROMPT = `Each attached file is a piece of a song. For each ("clip": its place, from 1) list the sung or rapped sentences, in order: "start": the second its first word starts, "end": the second its last word stops sounding, both in the clip's own seconds, to a tenth, listening closely.
A sentence is what a singer would never be cut in the middle of: a complete line that makes sense by itself. Two halves of one thought ("'Cause I can't" … "resist it no more") are one sentence, even with a breath between them. Shouts and "oh"s count as sentences when they stand alone. An instrumental clip has none. Give only the times, never the words.`;

interface Piece { song: number; from: number; to: number; last: boolean }

const { positionals: [out, ...asked] } = parseArgs({ allowPositionals: true });
if (!out) throw new Error('usage: node tools/listen/lines.ts OUT_DIR [ID …]');
fs.mkdirSync(out, { recursive: true });
const repertoire = loadRepertoire(process.env.QUINA_REPERTOIRE ?? '2026');
const { songs } = JSON.parse(fs.readFileSync(path.join(repertoire.dataDir, 'analysis/index.json'), 'utf8')) as { songs: { id: number; durationSec: number; excluded: boolean }[] };
const wanted = songs.filter((s) => !s.excluded && (!asked.length || asked.includes(String(s.id))) && !fs.existsSync(path.join(out, `${s.id}.json`)));
const calls: Piece[][] = [[]];
for (const s of wanted) {
  const pieces: Piece[] = [];
  for (let from = 0; from < s.durationSec - 2; from += PIECE_SEC - OVERLAP_SEC) {
    const to = Math.min(s.durationSec, from + PIECE_SEC);
    pieces.push({ song: s.id, from, to, last: to >= s.durationSec });
    if (to >= s.durationSec) break;
  }
  // A song's pieces stay together, so each file written is a whole song.
  const length = (list: readonly Piece[]) => list.reduce((n, p) => n + p.to - p.from, 0);
  if (calls.at(-1)!.length && length([...calls.at(-1)!, ...pieces]) > SECONDS_PER_CALL) calls.push([]);
  calls.at(-1)!.push(...pieces);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lines-'));
let tokens = 0;
let done = 0;
const failed: string[] = [];
const work = calls.filter((c) => c.length).entries();
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (const [c, call] of work) {
    const files = call.map((p, i) => {
      const file = path.join(dir, `${c}-${i}.mp3`);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(p.from), '-t', String(p.to - p.from), '-i', path.join(repertoire.cacheDir, String(p.song), 'mix.flac'), '-ac', '1', '-ar', '24000', '-b:a', '64k', file]);
      return file;
    });
    try {
      const heard = await listen(PROMPT, files, { schema: SCHEMA, timeoutMs: 900_000 });
      tokens += heard.tokens.input + heard.tokens.output;
      const bySong = new Map<number, [number, number][]>(call.map((p) => [p.song, []]));
      const seen = new Set<number>();
      for (const r of (JSON.parse(heard.text) as { clips: { clip: number; sentences: { start: number; end: number }[] }[] }).clips) {
        const p = call[r.clip - 1];
        if (!p) continue;
        seen.add(r.clip);
        const lines = bySong.get(p.song)!;
        for (const { start, end } of r.sentences) {
          const [a, b] = [p.from + start, p.from + end];
          if (!(end > start) || (p.from > 0 && start < EDGE_SEC) || (!p.last && p.to - b < EDGE_SEC)) continue;
          // The overlap is heard twice: the same sentence once.
          if (!lines.some(([x, y]) => Math.min(y, b) - Math.max(x, a) > 0.5 * Math.min(y - x, b - a))) lines.push([Number(a.toFixed(2)), Number(b.toFixed(2))]);
        }
      }
      if (seen.size < call.length) throw new Error(`${call.length - seen.size} pieces left out`);
      for (const [song, lines] of bySong) fs.writeFileSync(path.join(out, `${song}.json`), JSON.stringify(lines.sort((x, y) => x[0] - y[0])) + '\n');
      done += bySong.size;
    } catch (error) {
      failed.push(`${[...new Set(call.map((p) => p.song))].join(' ')}: ${error instanceof Error ? error.message : error}`);
    }
    for (const file of files) fs.rmSync(file);
  }
}));
fs.rmSync(dir, { recursive: true, force: true });
console.log(`${done} songs of ${wanted.length} · ${tokens} tokens${failed.map((f) => `\nfailed: ${f}`).join('')}`);
if (failed.length) process.exitCode = 1;
