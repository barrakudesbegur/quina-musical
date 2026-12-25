// Two things to press, rendered to files with nobody listening, through the show's own graph and master. Nothing here is in the show.
//
//   node apps/show/tools/tease-party/lab.ts OUT_DIR [--only tease-1,party-26]
//
// Writes one WAV per scene and index.json, with where everything happens in seconds of its file.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { VOLUME_DEFAULTS } from '@quina/protocol';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { Deck } from '../../engine/src/audio/deck.ts';
import { stemWindowFor } from '../../engine/src/analysis.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import { OfflineLab, wav } from '../render-transitions.ts';
import { playParty, type Moment } from './party.ts';
import { Beats, type Parts } from './song.ts';
import { pickupHeard, planTease, playTease } from './tease.ts';

const LIMITER_SEC = 0.008;
const root = path.resolve(import.meta.dirname, '../../../..');
/** Every sung line of every song, [start, end] in seconds. */
const LINES = JSON.parse(fs.readFileSync(path.join(root, 'data/repertoires/2026/lines.json'), 'utf8')) as Record<string, [number, number][]>;

interface TeaseScene { kind: 'tease'; name: string; playing: number; playingBeat: number; three: [number, number, number]; lands: number; hold: number }
interface PartyScene { kind: 'party'; name: string; song: number; fromBeat?: number }
export const SCENES: (TeaseScene | PartyScene)[] = [
  { kind: 'tease', name: 'tease-1', playing: 135, playingBeat: 8, three: [122, 133, 6], lands: 1, hold: 8 },
  { kind: 'tease', name: 'tease-2', playing: 26, playingBeat: 8, three: [51, 59, 98], lands: 1, hold: 9 },
  { kind: 'tease', name: 'tease-3', playing: 88, playingBeat: 8, three: [122, 16, 4], lands: 2, hold: 11 },
  { kind: 'tease', name: 'tease-4', playing: 34, playingBeat: 8, three: [26, 50, 75], lands: 1, hold: 10 },
  { kind: 'party', name: 'party-131', song: 131 },
  { kind: 'party', name: 'party-26', song: 26 },
  { kind: 'party', name: 'party-88', song: 88 },
  { kind: 'party', name: 'party-122', song: 122 },
  // Heard only to check: other tempos, a song that swings.
  { kind: 'party', name: 'party-78', song: 78 },
  { kind: 'party', name: 'party-9', song: 9 },
  { kind: 'party', name: 'party-128', song: 128 },
  { kind: 'party', name: 'party-5', song: 5 },
  { kind: 'party', name: 'party-4', song: 4 },
  { kind: 'party', name: 'party-74', song: 74 },
  { kind: 'party', name: 'party-33', song: 33 },
  { kind: 'party', name: 'party-67', song: 67 },
  { kind: 'party', name: 'party-44', song: 44 },
  { kind: 'party', name: 'party-11', song: 11 },
  { kind: 'party', name: 'party-15', song: 15 },
  { kind: 'party', name: 'party-110', song: 110 },
  { kind: 'party', name: 'party-90', song: 90 },
  { kind: 'party', name: 'party-120', song: 120 },
  { kind: 'party', name: 'party-47', song: 47 },
  { kind: 'party', name: 'party-101', song: 101 },
  { kind: 'party', name: 'party-105', song: 105 },
  { kind: 'party', name: 'party-50', song: 50 },
  { kind: 'party', name: 'party-69', song: 69 },
  { kind: 'party', name: 'party-89', song: 89 },
  { kind: 'party', name: 'party-51', song: 51 },
  { kind: 'party', name: 'party-43', song: 43 },
  { kind: 'party', name: 'party-16', song: 16 },
  { kind: 'party', name: 'party-63', song: 63 },
];
const PLAIN_SEC = 8;
const PARTY_SEC = 25;
const AFTER_SEC = 6;

/** Seconds the singer of the hook's line comes in before its downbeat; 0 when it's over a beat away, or in the middle of a line. */
function pickupOf(song: Beats): number {
  const hook = song.at(0);
  const line = LINES[song.song.id].find(([a, b]) => a < hook && b > hook + 0.3);
  const before = line ? hook - line[0] : 0;
  return before < (1.3 * 60) / song.bpm ? (before > 0.03 ? before + 0.04 : 0) : 0;
}

if (import.meta.main) {
  const { values, positionals: [out] } = parseArgs({ allowPositionals: true, options: { only: { type: 'string' } } });
  if (!out) throw new Error('usage: lab.ts OUT_DIR [--only tease-1,party-26]');
  fs.mkdirSync(out, { recursive: true });
  const lab = new OfflineLab();
  const load = async (id: number) => {
    const song = new Beats(await lab.song(id));
    return { song, buffer: lab.core.loader.get(id)!.buffer };
  };
  /** Its split tracks round the hook, as the show decodes them. */
  const partsOf = async ({ song, buffer }: { song: Beats; buffer: AudioBuffer }): Promise<Parts> => {
    const { id } = song.song;
    const meta = (await lab.core.stems.meta(id))!;
    const window = stemWindowFor(meta, song.at(-4), song.at(36))!;
    const [drums, bass, vocals] = await Promise.all(['drums', 'bass', 'vocals'].map(async (part) => lab.core.ctx.decodeAudioData(await (await fetch(`/stems/${id}/${part}.${window.startSample}.flac`)).arrayBuffer())));
    return { mix: buffer, drums, bass, vocals, fromSec: window.startSample / 48000, scale: 1 / meta.stemGain, lines: LINES[id] };
  };
  const named = ({ song }: { song: Beats }) => `${song.song.title} · ${song.song.artist}`;
  const file = path.join(out, 'index.json');
  for (const scene of SCENES.filter((s) => (values.only ? values.only.split(',').includes(s.name) : true))) {
    const stage = (sec: number) => {
      const ctx = new OfflineAudioContext(2, Math.ceil(sec * 48000), 48000);
      const graph = new AudioGraph(ctx, { processingLatencySec: LIMITER_SEC });
      graph.setVolumes(VOLUME_DEFAULTS, undefined, 0);
      return { ctx, graph };
    };
    const zero = 0.05;
    const at = (t: number) => Number((t - zero).toFixed(3));
    let row: Record<string, unknown>;
    let rendered: AudioBuffer;
    let seconds: number;
    if (scene.kind === 'tease') {
      const [playing, ...three] = await Promise.all([scene.playing, ...scene.three].map(load));
      const press = zero + 6;
      const a = playing.song;
      const beatThen = Math.ceil(a.beatAt(a.at(scene.playingBeat) + press - zero + 0.12));
      // The playing song stops dead on a beat, that beat rings on, and the first record is already there.
      const start = zero + a.at(beatThen) - a.at(scene.playingBeat);
      const pickup = three.map((s) => pickupHeard(s.song, pickupOf(s.song), s.buffer));
      const plan = planTease({ three: three.map((s) => s.song), lands: scene.lands, start, release: press + scene.hold });
      const parts = await Promise.all(three.map(partsOf));
      seconds = plan.lands + 8;
      const { ctx, graph } = stage(seconds);
      const deck = new Deck(graph, { songId: a.song.id, buffer: playing.buffer, analysis: a.song.analysis, trimDb: trimDbFor(a.song.analysis, a.song.hook) });
      deck.start(zero, a.at(scene.playingBeat));
      const beatSec = a.at(beatThen) - a.at(beatThen - 1);
      graph.echo.delay.delayTime.setValueAtTime(beatSec / 2, 0);
      graph.echo.feedback.gain.setValueAtTime(0.45, 0);
      graph.echo.ret.gain.setValueAtTime(0.8, start);
      graph.echo.ret.gain.linearRampToValueAtTime(0, start + 3 * beatSec);
      const send = deck.param('echoSend')!;
      send.setValueAtTime(0, start - beatSec / 2);
      send.linearRampToValueAtTime(0.7, start - beatSec / 2 + 0.02);
      deck.param('gain')!.setValueAtTime(1, start - 0.004);
      deck.param('gain')!.linearRampToValueAtTime(0, start);
      deck.stop(start + 0.01);
      playTease(graph, plan, three.map((s) => s.song), scene.lands, pickup, parts);
      rendered = await ctx.startRendering();
      row = {
        kind: 'tease', songs: [named(playing), ...three.map(named)], ids: [scene.playing, ...scene.three], landsOn: named(three[scene.lands]), press: at(press), release: at(press + scene.hold), opens: at(plan.opens), lands: at(plan.lands), bpmFrom: plan.bpmFrom, bpmTo: plan.bpmTo,
        pickup, cuts: plan.cuts.map((c) => ({ at: at(c.at), end: at(c.end), who: c.who, beats: c.beats, lap: c.lap })), gap: at(plan.gap),
      };
    } else {
      const own = await load(scene.song);
      const press = zero + PLAIN_SEC;
      seconds = PLAIN_SEC + PARTY_SEC + AFTER_SEC + 8;
      const { ctx, graph } = stage(seconds);
      const beat = scene.fromBeat ?? 0;
      const parts = await partsOf(own);
      const party = playParty(graph, own.song, parts, { start: zero, beat, press, release: press + PARTY_SEC, end: seconds });
      rendered = await ctx.startRendering();
      seconds = Math.min(seconds, party.back + AFTER_SEC);
      row = {
        kind: 'party', songs: [named(own)], ids: [scene.song], press: at(press), release: at(press + PARTY_SEC), drop: at(party.drop), back: at(party.back), kicksAdded: Number(party.kicksAdded.toFixed(2)), rate: Number(party.rate.toFixed(3)), bpmFrom: party.bpmFrom, bpmTo: party.bpmTo,
        moments: party.moments.map((m: Moment) => ({ at: at(m.at), what: m.what })),
      };
    }
    row = { file: `${scene.name}.wav`, ...row, seconds: at(seconds) };
    fs.writeFileSync(path.join(out, `${scene.name}.wav`), wav(rendered, zero, seconds));
    const others = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { file: string }[]).filter((r) => r.file !== row.file) : [];
    fs.writeFileSync(file, JSON.stringify([...others, row], null, 1));
    const { cuts, ...short } = row;
    console.log(JSON.stringify(short), cuts ? (cuts as { at: number; beats: number; who: number }[]).map((c) => `${c.at}:${c.who}×${c.beats}`).join(' ') : '');
    lab.keep([]);
  }
  process.exit(0);
}
