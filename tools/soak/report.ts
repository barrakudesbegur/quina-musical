// What the night's numbers say: node tools/soak/report.ts <out dir>. Each measure by hour, so what creeps shows; growth
// is the median of the last sixth against the median of the first settled sixth, never one sample against another.
import fs from 'node:fs';
import path from 'node:path';

type Row = Record<string, unknown> & { atMs: number };
const dir = path.resolve(process.argv[2] ?? '.');
const rows = (name: string): Row[] => {
  const file = path.join(dir, `${name}.ndjson`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row);
};
const quantile = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? Number.NaN : (sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] as number);
};
const median = (values: number[]) => quantile(values, 0.5);
const show = (n: number) => (Number.isNaN(n) ? '–' : String(Math.round(n * 10) / 10));

const samples = rows('samples');
const landings = rows('landings') as (Row & { lateMs: number; heardAfterMs: number })[];
const room = rows('room');
const findings = rows('findings') as (Row & { severity: string; key: string })[];
if (samples.length === 0) throw new Error(`no samples in ${dir}`);
const t0 = (samples[0] as Row).atMs;
const hours = Math.max(1, Math.ceil(((samples.at(-1) as Row).atMs - t0) / 3_600_000));

const at = (row: Row, keys: string[]): number => {
  let value: unknown = row;
  for (const key of keys) value = (value as Record<string, unknown> | null | undefined)?.[key];
  return typeof value === 'number' ? value : Number.NaN;
};
const processes = [...new Set(samples.flatMap((s) => Object.keys((s.processes as object | undefined) ?? {})))];
const pages = [...new Set(samples.flatMap((s) => Object.keys((s.pages as object | undefined) ?? {})))];
const measures: [string, string[]][] = [
  ...processes.map((p): [string, string[]] => [`${p} memory MB`, ['processes', p, 'rssMB']]),
  ...processes.map((p): [string, string[]] => [`${p} CPU %`, ['processes', p, 'cpu']]),
  ['show JS heap MB', ['health', 'jsHeapMB']], ['decoded audio MB', ['health', 'decodedMB']], ['output latency ms', ['health', 'outputLatencyMs']],
  ['audio render load', ['health', 'output', 'renderLoad']], ['audio render peak', ['health', 'output', 'renderPeak']], ['underruns (total)', ['health', 'output', 'underrunEvents']],
  ...pages.flatMap((p): [string, string[]][] => [[`${p} DOM nodes`, ['pages', p, 'nodes']], [`${p} animations`, ['pages', p, 'animations']], [`${p} JS heap MB`, ['pages', p, 'heapMB']]]),
  ['load average', ['load']], ['others\' CPU %', ['foreignCpu']], ['swap MB', ['swapMB']],
];
console.log(`${dir}: ${show(((samples.at(-1) as Row).atMs - t0) / 60_000)} min, ${String(samples.length)} samples, ${String(landings.length)} landings\n`);
console.log(`| Median by hour | ${Array.from({ length: hours }, (_, h) => `h${String(h + 1)}`).join(' | ')} | highest | first → last sixth |`);
console.log(`|---|${'---|'.repeat(hours + 2)}`);
for (const [name, keys] of measures) {
  const values = samples.map((s) => ({ t: s.atMs, v: at(s, keys) })).filter((x) => !Number.isNaN(x.v));
  if (values.length === 0) continue;
  const byHour = Array.from({ length: hours }, (_, h) => show(median(values.filter((x) => Math.floor((x.t - t0) / 3_600_000) === h).map((x) => x.v))));
  const sixth = Math.max(1, Math.floor(values.length / 6));
  const [first, last] = [median(values.slice(sixth, 2 * sixth).map((x) => x.v)), median(values.slice(-sixth).map((x) => x.v))];
  console.log(`| ${name} | ${byHour.join(' | ')} | ${show(Math.max(...values.map((x) => x.v)))} | ${show(first)} → ${show(last)}${first > 0 ? ` (${last >= first ? '+' : ''}${String(Math.round((last / first - 1) * 100))}%)` : ''} |`);
}
console.log('\n| Landings by hour | how many | off the plan, p50 / p99 / worst ms | told to the robot after, p99 ms |\n|---|---|---|---|');
for (let h = 0; h < hours; h++) {
  const mine = landings.filter((l) => Math.floor((l.atMs - t0) / 3_600_000) === h);
  if (mine.length === 0) continue;
  const late = mine.map((l) => Math.abs(l.lateMs));
  console.log(`| h${String(h + 1)} | ${String(mine.length)} | ${show(median(late))} / ${show(quantile(late, 0.99))} / ${show(Math.max(...late))} | ${show(quantile(mine.map((l) => l.heardAfterMs), 0.99))} |`);
}
// ---- the schedule: each round's plan, what happened, and how well the end was forecast as it started ----
interface Moment extends Row { scene: string; round: number; kind: string; position: number; targetEndMs?: number; steeredEndMs?: number; phonesEndMs?: number; steer?: { paceFactor: number; breakSec: number | null } | null; slotSec: number; paceAuto: boolean; breakSec: number | null }
const moments = rows('schedule') as Moment[];
const ended = moments.find((m) => m.scene === 'after');
const time = (ms: number | undefined) => (ms === undefined ? '–' : new Date(ms).toLocaleTimeString('en-US', { timeZone: 'Europe/Madrid', hour: 'numeric', minute: '2-digit' }));
const minutes = (ms: number) => show(ms / 60_000);
if (moments.length > 0) {
  console.log(`\nTarget end ${time(moments[0]?.targetEndMs)}, real end ${time(ended?.atMs)}${ended?.targetEndMs ? ` (${minutes(ended.atMs - ended.targetEndMs)} min late)` : ''}\n`);
  console.log("| Round | intro at | songs | intro to Break, min | Auto's Pace factor, median (least–most) | slot s, median | Break after, s | end forecast as it started | off by, min | the phones said |\n|---|---|---|---|---|---|---|---|---|---|");
  for (const round of [...new Set(moments.map((m) => m.round))]) {
    const intro = moments.find((m) => m.round === round && m.scene === 'roundStart');
    if (!intro) continue;
    const mine = moments.filter((m) => m.round === round && m.scene === 'play' && m.position >= 0);
    const next = moments.find((m) => m.atMs > (mine.at(-1)?.atMs ?? intro.atMs) && (m.scene === 'interval' || m.scene === 'after'));
    const factors = mine.flatMap((m) => (m.steer ? [m.steer.paceFactor] : []));
    console.log(`| ${String(round)}${intro.kind === 'normal' ? '' : ` ${intro.kind}`} | ${time(intro.atMs)} | ${String(Math.max(0, ...mine.map((m) => m.position + 1)))} | ${next ? minutes(next.atMs - intro.atMs) : '–'} | ${factors.length > 0 ? `${show(median(factors) * 100)}% (${show(Math.min(...factors) * 100)}–${show(Math.max(...factors) * 100)})` : 'by hand'} | ${show(median(mine.map((m) => m.slotSec)))} | ${next?.breakSec ? String(next.breakSec) : '–'} | ${time(intro.steeredEndMs)} | ${ended && intro.steeredEndMs ? minutes(intro.steeredEndMs - ended.atMs) : '–'} | ${time(intro.phonesEndMs)} |`);
  }
}

const last = room.at(-1);
if (last) console.log(`\nThe room: ${JSON.stringify(last)}`);
console.log('\nFindings:');
const groups = new Map<string, { n: number; severity: string; first: Row; last: Row }>();
for (const f of findings) {
  const g = groups.get(f.key);
  if (g) Object.assign(g, { n: g.n + 1, last: f });
  else groups.set(f.key, { n: 1, severity: f.severity, first: f, last: f });
}
const order = ['bug', 'warn', 'info'];
const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Europe/Madrid' });
for (const [key, g] of [...groups].sort((a, b) => order.indexOf(a[1].severity) - order.indexOf(b[1].severity) || b[1].n - a[1].n)) console.log(`- ${g.severity} ×${String(g.n)} ${key} (${clock(g.first.atMs)}${g.n > 1 ? `–${clock(g.last.atMs)}` : ''})`);
