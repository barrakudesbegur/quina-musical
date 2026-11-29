// One real Blend rendered twice, by the show process's WebAssembly renderer (engine/src/audio/stretch/, on
// night/stretch-pool.ts) and by tools/prep/stretch.py with native Rubber Band, compared sample for sample as
// stretch.py stores its parts (half scale, 16-bit), and both timed. stretch.py's verify() then measures both
// renders' drums against A's grid. Writes WAVs of both into --out; reads data/ only (stretch.py renders into a
// scratch repertoire under --out whose songs link to the real files). Needs `flac` and tools/prep/.venv.
//   node apps/show/tools/blend-compare.ts --a 12 --b 11 [--hook 11-best-0] [--repertoire 2026] --out <scratch dir>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { LAYERING } from '../engine/src/config.ts';
import { roundHalfEven } from '../engine/src/audio/stretch/numeric.ts';
import { WasmBlendRenderer } from '../engine/src/audio/stretch/wasm-renderer.ts';
import { BLEND_PARTS } from '../engine/src/audio/stretch/blend-render.ts';
import { nodeStretchPool } from '../night/stretch-pool.ts';
import { PREP, loadRepertoire } from '../relay/repertoire.ts';
import { FakeAudioBuffer } from '../tests/support/fake-audio.ts';

const { values } = parseArgs({ options: { a: { type: 'string' }, b: { type: 'string' }, hook: { type: 'string' }, repertoire: { type: 'string' }, out: { type: 'string' } } });
if (!values.a || !values.b || !values.out) throw new Error('usage: --a <song A> --b <song B> [--hook <B hook>] [--repertoire NAME] --out <dir>');
const rep = loadRepertoire(values.repertoire);
const out = path.resolve(values.out);
const [aId, bId] = [Number(values.a), Number(values.b)];
const analysis = (id: number) => JSON.parse(fs.readFileSync(path.join(rep.dataDir, 'analysis', `${id}.json`), 'utf8')) as { tempo: { bpm: number }; hooks: { id: string }[] };
const toBpm = analysis(aId).tempo.bpm;
const hookId = values.hook ?? analysis(bId).hooks[0].id;
const bars = LAYERING.renderBars;
const afterBars = LAYERING.renderAfterBars;
fs.mkdirSync(out, { recursive: true });

// ---- 16-bit audio: `flac` decodes and encodes; WAVs for listening.
function flacDecode(file: string): Int16Array[] {
  const raw = execFileSync('flac', ['-d', '-c', '-s', '--force-raw-format', '--endian=little', '--sign=signed', file], { maxBuffer: 1 << 30 });
  const channels = Number(/channels: (\d+)/.exec(execFileSync('metaflac', ['--list', '--block-type=STREAMINFO', file]).toString())?.[1]);
  const all = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const n = all.length / channels;
  const out = Array.from({ length: channels }, () => new Int16Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) out[c][i] = all[i * channels + c];
  return out;
}

function wavBytes(channels: readonly Int16Array[]): Buffer {
  const n = channels[0].length;
  const data = Buffer.alloc(n * channels.length * 2);
  for (let i = 0; i < n; i++) channels.forEach((ch, c) => data.writeInt16LE(ch[i], (i * channels.length + c) * 2));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels.length, 22);
  header.writeUInt32LE(48000, 24);
  header.writeUInt32LE(48000 * channels.length * 2, 28);
  header.writeUInt16LE(channels.length * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** As stretch.py stores a part: half scale, clipped, ×32768 rounded to even (libsndfile). */
const stored16 = (channels: readonly Float32Array[]) => channels.map((ch) => Int16Array.from(ch, (v) => roundHalfEven(Math.min(Math.max(Math.fround(v * 0.5), -1), 32767 / 32768) * 32768)));

// ---- The WebAssembly renderer, its media read from the repertoire as the relay serves it.
const media = (url: string): string | null => {
  const m = /^\/(?:analysis\/(\d+)\.json|data\/stems\/(\d+)\.json|audio\/(\d+)\.flac|stems\/(\d+)\/([a-z]+\.\d+\.flac))$/.exec(url);
  if (!m) return null;
  if (m[1]) return path.join(rep.dataDir, 'analysis', `${m[1]}.json`);
  if (m[2]) return path.join(rep.dataDir, 'stems', `${m[2]}.json`);
  if (m[3]) return path.join(rep.cacheDir, m[3], 'mix.flac');
  return path.join(rep.cacheDir, m[4], 'stems', m[5]);
};
const decoded = new Map<string, Int16Array[]>();
globalThis.fetch = async (input: string | URL | Request) => {
  const file = media(String(input));
  if (!file || !fs.existsSync(file)) return new Response(null, { status: 404 });
  if (file.endsWith('.json')) return new Response(fs.readFileSync(file));
  const key = `pcm:${decoded.size}`;
  decoded.set(key, flacDecode(file));
  return new Response(key);
};
const ctx = {
  createBuffer: (channels: number, length: number, sampleRate: number): AudioBuffer => new FakeAudioBuffer(channels, length, sampleRate),
  decodeAudioData: async (data: ArrayBuffer): Promise<AudioBuffer> => {
    const pcm = decoded.get(new TextDecoder().decode(data));
    if (!pcm) throw new Error('not decodable');
    const buffer = new FakeAudioBuffer(pcm.length, pcm[0].length, 48000);
    pcm.forEach((ch, c) => buffer.copyToChannel(Float32Array.from(ch, (v) => v / 32768), c));
    return buffer;
  },
};
const pool = await nodeStretchPool();
await pool.run([]);
// The stretch alone (the pool's jobs), apart from this script's decoding through the flac CLI.
let stretchMs = 0;
const run = pool.run.bind(pool);
pool.run = async (jobs) => {
  const start = performance.now();
  const results = await run(jobs);
  stretchMs += performance.now() - start;
  return results;
};
const t0 = performance.now();
const rendered = await new WasmBlendRenderer(ctx, pool).render({ songId: bId, hookId, toBpm, bars, afterBars });
const wasmSec = (performance.now() - t0) / 1000;
const threads = pool.size;
pool.close();

// ---- stretch.py, into a scratch repertoire whose song folders link to the real ones.
const python = path.join(PREP, '.venv/bin/python');
const scratchCache = path.join(out, 'stretchpy-cache');
fs.mkdirSync(path.join(scratchCache, String(bId)), { recursive: true });
const link = path.join(scratchCache, String(bId), 'mix.flac');
if (!fs.existsSync(link)) fs.symlinkSync(path.join(rep.cacheDir, String(bId), 'mix.flac'), link);
const manifest = path.join(out, 'stretchpy.json');
fs.writeFileSync(manifest, JSON.stringify({ name: 'stretchpy', songsJson: rep.songsJson, audioDir: rep.audioDir, dataDir: rep.dataDir, cacheDir: scratchCache, overridesDir: path.join(out, 'overrides') }));
const t1 = performance.now();
const py = JSON.parse(execFileSync(python, [path.join(PREP, 'stretch.py'), '--repertoire', manifest, '--song', String(bId), '--hook', hookId, '--to-bpm', String(toBpm),
  '--bars', String(bars), '--after-bars', String(afterBars), '--stems', '--force', '--json'], { maxBuffer: 1 << 26 }).toString()) as {
  dir: string; timing: { stretchSec: number; totalSec: number }; request: { hookSec: number; firstDownbeatSec: number };
};
const pySec = (performance.now() - t1) / 1000;

// ---- Compare, write the WAVs, and our parts as FLACs beside stretch.py's for its verify().
const report: Record<string, unknown> = { a: aId, b: bId, hookId, toBpm, wasm: { threads, stretchSec: +(stretchMs / 1000).toFixed(3), renderWithDecodeSec: +wasmSec.toFixed(3) }, stretchPyProcessSec: +pySec.toFixed(3), stretchPyTiming: py.timing,
  places: { wasm: { hookSec: rendered.hookSec, firstDownbeatSec: rendered.firstDownbeatSec }, stretchPy: { hookSec: py.request.hookSec, firstDownbeatSec: py.request.firstDownbeatSec } } };
const oursDir = path.join(out, 'wasm-flac');
fs.mkdirSync(oursDir, { recursive: true });
for (const part of BLEND_PARTS) {
  const buffer = rendered.buffers[part];
  if (!buffer) throw new Error(`no ${part}`);
  const ours = stored16(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)));
  const theirs = flacDecode(path.join(py.dir, `${part}.flac`));
  let differing = 0;
  let maxLsb = 0;
  ours.forEach((ch, c) => ch.forEach((v, i) => {
    const d = Math.abs(v - theirs[c][i]);
    if (d) differing++;
    maxLsb = Math.max(maxLsb, d);
  }));
  report[part] = { samples: ours[0].length * ours.length, lengthMatches: ours[0].length === theirs[0].length, differing16Bit: differing, maxLsb };
  fs.writeFileSync(path.join(out, `wasm-${part}.wav`), wavBytes(ours));
  fs.writeFileSync(path.join(out, `stretchpy-${part}.wav`), wavBytes(theirs));
  execFileSync('flac', ['-s', '-f', '-o', path.join(oursDir, `${part}.flac`), path.join(out, `wasm-${part}.wav`)]);
}
fs.copyFileSync(path.join(py.dir, 'meta.json'), path.join(oursDir, 'meta.json'));
fs.copyFileSync(path.join(py.dir, 'mix.flac'), path.join(oursDir, 'mix.flac'));
// verify()'s xcorr per beat, and per downbeat (the downbeats as the grid), on both renders' drums.
const verify = `
import json, sys
sys.path.insert(0, ${JSON.stringify(PREP)})
import repertoire, stretch
rep = repertoire.load(${JSON.stringify(manifest)})
meta = json.load(open(${JSON.stringify(path.join(py.dir, 'meta.json'))}))
out = {}
for name, folder in (("stretchPy", ${JSON.stringify(py.dir)}), ("wasm", ${JSON.stringify(oursDir)})):
    r = {**meta, "dir": folder}
    beats = stretch.verify(r, part="drums", beat_this=False, repertoire=rep)["xcorr"]
    r["output"] = {**meta["output"], "beatsSec": meta["output"]["downbeatsSec"]}
    downbeats = stretch.verify(r, part="drums", beat_this=False, repertoire=rep)["xcorr"]
    out[name] = {"beats": beats, "downbeats": downbeats}
print(json.dumps(out))
`;
report.verifyDrums = JSON.parse(execFileSync(python, ['-c', verify]).toString());
fs.writeFileSync(path.join(out, 'report.json'), `${JSON.stringify(report, null, 1)}\n`);
console.log(JSON.stringify(report, null, 1));
console.log(`WAVs in ${out}: wasm-<part>.wav (the WebAssembly renderer), stretchpy-<part>.wav (stretch.py), half scale as stretch.py stores them`);
