// PROTOTYPE TOOL: records the named clips (all of them with no name) with their sound; `:today` for the same screen
// without the idea; `--draft` at 20 fps. node tools/beat-ideas/clips.mjs [--draft] [window landing:today …]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { launch, record } from './record.mjs';

const WORK = 'temp/beat-ideas/work';
const BASE = 'http://localhost:5206';
const sound = (name) => JSON.parse(readFileSync(`${WORK}/audio/${name}.json`, 'utf8'));
const STAGE = { page: '/projector/?demo=proto', width: 1440, height: 1080 };
const PHONE = { page: '/player/?demo=proto&view=cartrons', width: 390, height: 844, scale: 2, phone: true };
export const CLIPS = {
  window: { ...STAGE, params: { song: 50, heat: 0.4 } },
  dance: { ...STAGE, params: { song: 75, heat: 0.66, heat2: 0.93 }, heatAtBeat: 16 },
  landing: { ...STAGE, params: { song: 65, next: 6, spinAt: -900 } },
  title: { ...STAGE, params: { song: 61 } },
  intro: { ...STAGE },
  welcome: { ...STAGE, audio: 'intro' },
  celebration: { ...STAGE, params: { shoutAt: 250 } },
  break: { ...STAGE, params: { prices: 'data:application/json,{}' } },
  finale: { ...STAGE, params: { song: 122 } },
  march: { ...STAGE, audio: 'suspense', params: { song: 11, next: 133, heat: 0.6, at: 16 } },
  trio: { ...STAGE, audio: 'suspense', params: { song: 11, next: 133, heat: 0.6, at: 2 } },
  windup: { ...STAGE, audio: 'suspense', params: { song: 11, next: 133, heat: 0.6, at: 11 } },
  tile: { ...PHONE }, cell: { ...PHONE }, line: { ...PHONE }, room: { ...PHONE },
  // The room's other phones, for the row of three.
  roomB: { ...PHONE, idea: 'room', audio: 'room', params: { phone: { cards: [337] } } }, roomC: { ...PHONE, idea: 'room', audio: 'room', params: { phone: { cards: [391, 80, 271] } } },
};

// What each clip is measured by, read from the page as drawn (check.py holds it against the song's beats): it peaks on them.
const W = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.getBoundingClientRect().width : 0; })()`;
const LOW = (sel) => `(() => Math.max(0, ...[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.getBoundingClientRect().bottom)))()`;
const X = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); const r = e.getBoundingClientRect(); return r.left + r.width / 2; })()`;
export const MEASURE = {
  window: W('.reticle'), landing: W('.reticle'), dance: LOW('.drum .card'), title: LOW('.proto-title--over > span:first-child'), intro: 'window.quinaProbe.v',
  celebration: LOW('.proto-title--over > span'), break: 'window.quinaProbe.v', finale: LOW('.finale__nino'), welcome: LOW('.proto-title--over > span:first-child'), march: 'window.quinaProbe.position', trio: X('.reticle'), windup: 'window.quinaProbe.position',
  tile: LOW('.card-tile[data-playing]'), cell: W('.card-grid__cell[data-playing]'), line: W('.card-tile[data-stamped] .card-tile__stamp > :last-child'), room: `+getComputedStyle(document.querySelector('.proto-room')).opacity`,
};
/** Shown beside today's: both at two thirds. */
const PAIR = new Set(['window', 'landing', 'intro', 'celebration', 'march', 'trio', 'windup']);

const args = process.argv.slice(2);
const draft = args.includes('--draft');
const light = args.includes('--light'); // half the frames, at three quarters of the size: a busy machine
const names = args.filter((a) => !a.startsWith('--'));
const browser = await launch();
for (const name of names.length ? names : [...Object.keys(CLIPS), ...['window', 'landing', 'intro', 'celebration', 'march', 'tile', 'cell', 'line'].map((n) => `${n}:today`)]) {
  const [clip, mode] = name.split(':');
  const c = CLIPS[clip];
  const s = sound(c.audio ?? clip);
  const out = `${WORK}/${clip}${mode ? `-${mode}` : ''}${draft ? '-draft' : ''}`;
  const params = { idea: c.idea ?? clip, grid: s.grid, ...c.params, ...(mode === 'today' ? { today: '1' } : {}), ...(c.heatAtBeat ? { heatAt: s.grid[0][0] + (c.heatAtBeat * 60_000) / s.grid[0][1] } : {}) };
  const r = await record(browser, { url: BASE + c.page, params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])), width: c.width, height: c.height, scale: c.scale ?? (PAIR.has(clip) && !draft ? 2 / 3 : light ? 0.75 : 1), phone: c.phone, fps: draft ? 20 : mode === 'today' || light ? 30 : 60, probe: mode === 'today' ? '0' : MEASURE[clip] ?? '0', ms: s.ms, out: `${out}.video.mp4`, setup: c.setup });
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${out}.video.mp4`, '-i', `${WORK}/audio/${c.audio ?? clip}.wav`, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', `${out}.mp4`], { stdio: 'inherit' });
  console.log(name, r.frames, 'frames', r.fonts.join(', '), r.errors);
}
await browser.close();
