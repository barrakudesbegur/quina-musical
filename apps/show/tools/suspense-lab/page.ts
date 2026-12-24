// The lab's clips and marks as a folder a page can play: MP3s and clips.json, one row a clip.
//
//   node apps/show/tools/suspense-lab/page.ts DIR OUT_DIR
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

type Row = { file: string; option: string; a: string; b: string; aId: number; bId: number; bpmFrom: number; bpmTo: number } & Record<string, unknown>;
const KEYS = ['oneTrack', 'confident', 'tune', 'words', 'known', 'grows', 'cheer', 'landing'] as const;
type Marked = { file: string; overall: number; best: string; weakest: string } & Record<(typeof KEYS)[number], number>;
const [dir, out] = process.argv.slice(2);
if (!dir || !out) throw new Error('usage: page.ts DIR OUT_DIR');
fs.mkdirSync(out, { recursive: true });
const read = <T>(file: string): T[] => (fs.existsSync(path.join(dir, file)) ? (JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as T[]) : []);
const marks = read<Marked>('marks.json');
const ranked = read<{ song: number; ranking: { option: string; why: string }[] }>('rank.json');
const mean = (x: number[]) => Math.round((x.reduce((a, b) => a + b, 0) / Math.max(1, x.length)) * 10) / 10;
const clips = read<Row>('index.json').map(({ file: wav, option, a, b, aId, bId, bpmFrom, bpmTo, ...row }) => {
  const file = wav.replace(/\.wav$/, '.mp3');
  if (fs.existsSync(path.join(dir, wav))) execFileSync('ffmpeg', ['-v', 'error', '-y', '-threads', '1', '-i', path.join(dir, wav), '-b:a', '192k', path.join(out, file)]);
  const heard = marks.filter((m) => m.file === wav);
  const overall = mean(heard.map((m) => m.overall));
  // Heard more than once: its marks are averages, and its lines those of the hearing nearest to them.
  const typical = [...heard].sort((x, y) => Math.abs(x.overall - overall) - Math.abs(y.overall - overall))[0];
  const places = ranked.find((r) => r.song === aId)?.ranking ?? [];
  const place = places.findIndex((r) => r.option === option) + 1;
  return {
    file, song: a, songId: aId, next: b, nextId: bId, option, style: option === 'today' ? "Today's" : 'Mashup', bpmFrom: Math.round(bpmFrom), bpmTo: Math.round(bpmTo), ...row,
    ...(heard.length ? { marks: Object.fromEntries(KEYS.map((k) => [k, mean(heard.map((m) => m[k]))])), overall, best: typical.best, worst: typical.weakest } : {}),
    ...(place ? { place, of: places.length, why: places[place - 1].why } : {}),
  };
});
fs.writeFileSync(path.join(out, 'clips.json'), JSON.stringify(clips, null, 1));
console.log(`${clips.length} clips in ${out}`);
