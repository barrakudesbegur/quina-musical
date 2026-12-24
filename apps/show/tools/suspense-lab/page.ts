// The lab's clips and marks as a folder a page can play: MP3s and clips.json, one row a clip.
//
//   node apps/show/tools/suspense-lab/page.ts DIR OUT_DIR
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface Row { file: string; option: string; a: string; b: string; aId: number; bId: number; bpmFrom: number; bpmTo: number; press: number; opens: number; steps?: number[]; release: number; lands: number; seconds: number; style: string }
type Marked = Row & Record<'tune' | 'time' | 'produced' | 'grows' | 'party' | 'landing' | 'overall', number> & { best: string; worst: string };
const [dir, out] = process.argv.slice(2);
if (!dir || !out) throw new Error('usage: page.ts DIR OUT_DIR');
fs.mkdirSync(out, { recursive: true });
const read = <T>(file: string) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as T[];
const marks = read<Marked>('marks.json');
const ranked = fs.existsSync(path.join(dir, 'rank.json')) ? read<{ song: number; ranking: { option: string; why: string }[] }>('rank.json') : [];
const mean = (x: number[]) => Math.round((x.reduce((a, b) => a + b, 0) / Math.max(1, x.length)) * 10) / 10;
const NAMES: Record<string, string> = { today: "Today's", tension: 'Tension (the original idea)' };
const clips = read<Row>('index.json').map((r) => {
  const file = r.file.replace(/\.wav$/, '.mp3');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-threads', '1', '-i', path.join(dir, r.file), '-b:a', '192k', path.join(out, file)]);
  // Heard more than once: its marks are averages, and its line the one of the hearing nearest to them.
  const heard = marks.filter((m) => m.file === r.file);
  const overall = mean(heard.map((m) => m.overall));
  const typical = [...heard].sort((x, y) => Math.abs(x.overall - overall) - Math.abs(y.overall - overall))[0];
  const places = ranked.find((x) => x.song === r.aId)?.ranking ?? [];
  const place = places.findIndex((x) => x.option === r.option) + 1;
  return {
    file, song: r.a, songId: r.aId, next: r.b, nextId: r.bId, option: r.option, style: NAMES[r.option] ?? r.style, bpmFrom: Math.round(r.bpmFrom), bpmTo: Math.round(r.bpmTo),
    press: r.press, opens: r.opens, steps: r.steps ?? [], release: r.release, lands: r.lands, seconds: r.seconds,
    marks: Object.fromEntries((['tune', 'time', 'produced', 'grows', 'party', 'landing'] as const).map((k) => [k, mean(heard.map((m) => m[k]))])), overall, best: typical?.best ?? '', worst: typical?.worst ?? '',
    // Its place among this song's options as a suspense, 1 the best, and why.
    ...(place ? { place, why: places[place - 1].why } : {}),
  };
});
fs.writeFileSync(path.join(out, 'clips.json'), JSON.stringify(clips, null, 1));
console.log(`${clips.length} clips in ${out}`);
