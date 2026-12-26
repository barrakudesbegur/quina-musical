// Stems around the hooks of the next songs, decoded ahead of time so a transition can Tease with them: a
// few bars before each likely hook, drums, bass and vocals (the Ghost Tease and the vocal chops use B's
// voice). The playing song also gets its stem lanes (P1): its stems from its landed hook on, so a recipe can
// remove or throw one of its parts. Every slice starts on a whole frame of the song, sample-aligned with the
// mix (tools/prep/stems.py), so a lane subtracts exactly.
import { checkStemsMeta, stemWindowFor } from '../analysis.ts';
import type { Analysis, Hook, StemsMeta } from '../analysis.ts';
import { STEMS } from '../config.ts';
import { bufferFrames, readFrames } from '../frames.ts';
import { breathsBefore, type Breath } from './breaths.ts';
import { decodeWindow } from './flac-window.ts';
import { LANE_PARTS } from '../plan/events.ts';
import { LANDING_TAGS } from '../plan/hooks.ts';
import type { LanePart, StemName } from '../plan/events.ts';
import type { LaneCoverage } from '../plan/planner.ts';
import type { Lines } from '../plan/lines.ts';
import type { StemBars } from '../plan/moves.ts';

const PARTS: readonly StemName[] = ['drums', 'bass', 'vocals'];

/** Decoded stem slices, by stem; a stem that was not decoded is missing. */
export type StemBuffers = Partial<Record<StemName, AudioBuffer>>;

/** Decoded slices of a song's stems: `buffers` start at song time `startSec` (a whole frame); `scale` undoes the stored gain. */
export interface StemSlices {
  buffers: StemBuffers;
  startSec: number;
  scale: number;
}

/** The stems around one hook (StemStore.forHook), and the parts that are audible before it. */
export interface HookStems extends StemSlices {
  parts: StemName[];
  /** Its drums play in the bars after the hook and are decoded there: they can loop under a build (plan/entrance.ts). */
  groove: boolean;
  /** Seconds before the hook of the singer's breaths a start can open on (audio/breaths.ts). */
  breaths: readonly Breath[];
}

/** One song's stems: `promise` settles once every hook asked for is decoded (or given up on). */
interface SongStems {
  promise: Promise<void>;
  /** The hooks decoded, decoding or given up on. */
  asked: Set<string>;
  hooks: Map<string, HookStems>;
  bars: StemBars | null;
  lines: Lines | null;
}

/** The playing song's stem lanes, for the hook it landed on. */
interface SongLanes {
  hookId: string;
  promise: Promise<StemSlices | null>;
  slices: StemSlices | null;
}

// Is this stem actually playing in the bars before the hook? (A quiet intro would make a silent Tease.)
function audibleBefore(meta: StemsMeta, part: StemName, hook: Hook): boolean {
  const bars = meta.bars?.[part];
  if (!bars) return true;
  const k = hook.downbeatIndex;
  const before = bars.slice(Math.max(0, k - STEMS.teaseBarsChecked), k);
  return before.length > 0 && before.reduce((a, b) => a + b, 0) / before.length >= STEMS.teaseMinBarDb;
}

/** Its drums play right after the hook. */
function loudAfter(meta: StemsMeta, hook: Hook): boolean {
  const after = meta.bars?.drums?.slice(hook.downbeatIndex, hook.downbeatIndex + 2) ?? [];
  return after.length > 0 && after.reduce((a, b) => a + b, 0) / after.length >= STEMS.teaseMinBarDb;
}

const isLanePart = (name: string): name is LanePart => (LANE_PARTS as readonly string[]).includes(name);

/** The meta's per-bar levels, by part. */
function barsOf(meta: StemsMeta): StemBars | null {
  if (!meta.bars) return null;
  const out: Partial<Record<LanePart, readonly number[]>> = {};
  for (const [name, values] of Object.entries(meta.bars)) if (isLanePart(name)) out[name] = values;
  return out;
}

export class StemStore {
  ctx: BaseAudioContext;
  songs: Map<number, SongStems>;
  lanes: Map<number, SongLanes>;
  /** Stems metadata per song, fetched once. */
  metas: Map<number, Promise<StemsMeta | null>>;
  /**
   * Decode only the frames over each slice instead of the stored window's whole file (the pages' tools: the playground
   * waited about half a second for each song's stems). The samples are the same; the show decodes the files whole.
   */
  windowed = false;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.songs = new Map(); // id → { promise, hooks: Map<hookId, { buffers, startSec, scale, parts }>, bars }
    this.lanes = new Map();
    this.metas = new Map();
  }

  meta(songId: number): Promise<StemsMeta | null> {
    let meta = this.metas.get(songId);
    if (!meta) {
      meta = fetch(`/data/stems/${songId}.json`, { cache: 'no-store' })
        .then(async (response) => (response.ok ? checkStemsMeta(await response.json()) : null))
        .catch(() => null);
      this.metas.set(songId, meta);
    }
    return meta;
  }

  /**
   * Decode the stems around the song's valid best, alternate and reserve hooks: of `hookIds` only, when given, letting go
   * of the others (20 s of three stems are 23 MB, and a song may have seven hooks). Never rejects: a song without stems
   * just gets low-passed Teases.
   */
  ensure(songId: number, analysis: Analysis, hookIds: readonly string[] | null = null): Promise<void> {
    const known = this.songs.get(songId);
    const entry: SongStems = known ?? { hooks: new Map(), asked: new Set(), bars: null, lines: null, promise: Promise.resolve() };
    this.songs.set(songId, entry);
    if (hookIds) {
      for (const id of [...entry.asked].filter((h) => !hookIds.includes(h))) {
        entry.asked.delete(id);
        entry.hooks.delete(id);
      }
    }
    const fresh = analysis.hooks.filter((h) => h.valid && LANDING_TAGS.includes(h.tag) && !entry.asked.has(h.id) && (!hookIds || hookIds.includes(h.id)));
    if (known && !fresh.length) return entry.promise;
    for (const h of fresh) entry.asked.add(h.id);
    const loading = this.load(songId, fresh, entry).catch((error: unknown) => {
      console.warn('stems', songId, error);
    });
    entry.promise = Promise.all([entry.promise, loading]).then(() => {});
    return entry.promise;
  }

  private async load(songId: number, hooks: readonly Hook[], entry: SongStems): Promise<void> {
    const meta = await this.meta(songId);
    if (!meta) return;
    entry.bars = barsOf(meta);
    entry.lines = meta.lines ?? null;
    const decoded = new Map<string, AudioBuffer>(); // `${stem}.${startSample}` → the whole window, dropped after slicing
    for (const hook of hooks) {
      const fromSec = Math.max(0, hook.downbeatSec - STEMS.leadSec);
      const toSec = hook.downbeatSec + STEMS.tailSec;
      const sliced = await this.decodeSlices(songId, meta, fromSec, toSec, PARTS, decoded);
      const parts = PARTS.filter((part) => sliced?.buffers[part] && audibleBefore(meta, part, hook));
      const groove = Boolean(sliced?.buffers.drums) && loudAfter(meta, hook);
      if (sliced && entry.asked.has(hook.id) && (parts.length || groove)) {
        const voice = parts.includes('vocals') ? sliced.buffers.vocals : null;
        const breaths = voice ? breathsBefore(bufferFrames(voice), voice.sampleRate, sliced.startSec, hook.downbeatSec, entry.lines, sliced.scale) : [];
        entry.hooks.set(hook.id, { ...sliced, parts, groove, breaths });
      }
    }
  }

  /** The stems' slices over [fromSec, toSec] of the song, starting on a whole frame of its stored window. */
  private async decodeSlices(songId: number, meta: StemsMeta, fromSec: number, toSec: number, parts: readonly StemName[], decoded = new Map<string, AudioBuffer>()): Promise<StemSlices | null> {
    const window = stemWindowFor(meta, fromSec, toSec);
    if (!window) return null;
    const sr = meta.sampleRate;
    const first = Math.max(0, Math.round((fromSec - window.startSec) * sr));
    const last = Math.round((toSec - window.startSec) * sr);
    const buffers: StemBuffers = {};
    // The parts side by side: each is its own file and its own decode (the playground waited for them one by one).
    await Promise.all(parts.filter((part) => meta.stems.includes(part)).map(async (part) => {
      const key = `${part}.${window.startSample}`;
      const url = `/stems/${songId}/${key}.flac`;
      if (this.windowed) {
        // Only the frames over the slice (audio/flac-window.ts): the same samples, a fraction of the file to decode.
        const piece = await this.windowOf(url, first, last, sr).catch((error: unknown) => {
          console.warn('stem window', url, error, '— decoding the file whole');
          return null;
        });
        if (piece) return void (buffers[part] = piece);
      }
      let full = decoded.get(key);
      if (!full) {
        const file = await fetch(url);
        if (!file.ok) return;
        full = await this.ctx.decodeAudioData(await file.arrayBuffer());
        decoded.set(key, full);
      }
      buffers[part] = slice(this.ctx, full, first, last);
    }));
    return { buffers, startSec: (window.startSample + first) / sr, scale: 1 / meta.stemGain };
  }

  /** Frames [first, last) of a stem file, decoded from its frames over them alone; null when the file isn't at `rate`. */
  private async windowOf(url: string, first: number, last: number, rate: number): Promise<AudioBuffer | null> {
    if (rate !== this.ctx.sampleRate) return null;
    const window = await decodeWindow(this.ctx, url, first, last);
    return window && slice(this.ctx, window.buffer, first - window.startSample, last - window.startSample);
  }

  // What the planner may use: hook id → { parts, groove, breaths }, only once decoded.
  summary(songId: number): Record<string, { parts: StemName[]; groove: boolean; breaths: readonly Breath[] }> | null {
    const hooks = this.songs.get(songId)?.hooks;
    if (!hooks?.size) return null;
    return Object.fromEntries([...hooks].map(([id, h]) => [id, { parts: h.parts, groove: h.groove, breaths: h.breaths }]));
  }

  forHook(songId: number, hookId: string): HookStems | null {
    return this.songs.get(songId)?.hooks.get(hookId) ?? null;
  }

  /** The song's sung sentences, once its metadata is in. */
  sungLines(songId: number): Lines | null {
    return this.songs.get(songId)?.lines ?? null;
  }

  /** The song's stems per-bar levels (data/stems `bars`), once its metadata is in. */
  barLevels(songId: number): StemBars | null {
    return this.songs.get(songId)?.bars ?? null;
  }

  /** The song landed and plays from its lanes: the parts round its hooks go (up to 46 MB). They are decoded again if it is
   * still to come (`ensure`, after «Enrere»). Its bar levels and sentences stay, for its exit. */
  letGo(songId: number): void {
    const entry = this.songs.get(songId);
    entry?.hooks.clear();
    entry?.asked.clear();
  }

  /**
   * P1: decode the playing song's stems from just before the hook it landed on to STEMS.laneTailSec after it
   * (inside the stored window). Resolves with the slices (null without stems); never rejects.
   */
  ensureLanes(songId: number, hookId: string, analysis: Analysis): Promise<StemSlices | null> {
    const existing = this.lanes.get(songId);
    if (existing?.hookId === hookId) return existing.promise;
    const entry: SongLanes = { hookId, slices: null, promise: Promise.resolve(null) };
    entry.promise = (async () => {
      const hook = analysis.hooks.find((h) => h.id === hookId);
      const meta = await this.meta(songId);
      if (!hook || !meta) return null;
      const around = stemWindowFor(meta, hook.downbeatSec, hook.downbeatSec + 1);
      if (!around) return null;
      const fromSec = Math.max(around.startSec, hook.downbeatSec - STEMS.laneLeadSec);
      const toSec = Math.min(around.endSec, hook.downbeatSec + STEMS.laneTailSec);
      const slices = await this.decodeSlices(songId, meta, fromSec, toSec, PARTS);
      entry.slices = slices && PARTS.some((p) => slices.buffers[p]) ? slices : null;
      return entry.slices;
    })().catch((error: unknown) => {
      console.warn('stem lanes', songId, error);
      return null;
    });
    this.lanes.set(songId, entry);
    return entry.promise;
  }

  /** The playing song's decoded lanes. */
  lanesFor(songId: number): StemSlices | null {
    return this.lanes.get(songId)?.slices ?? null;
  }

  /** What the planner may use of a song's lanes: the span they cover and their parts (`other` needs all three stems). */
  laneSummary(songId: number): LaneCoverage | null {
    const slices = this.lanesFor(songId);
    if (!slices) return null;
    const stems = PARTS.filter((p) => slices.buffers[p]);
    const length = Math.min(...stems.map((p) => slices.buffers[p]?.duration ?? 0));
    const parts: LanePart[] = stems.length === PARTS.length ? [...stems, 'other'] : stems;
    return { fromSec: slices.startSec, toSec: slices.startSec + length, parts };
  }

  retain(ids: readonly (number | null | undefined)[]): void {
    const keep = new Set(ids.filter((id) => id != null));
    for (const id of [...this.songs.keys()]) if (!keep.has(id)) this.songs.delete(id);
    for (const id of [...this.lanes.keys()]) if (!keep.has(id)) this.lanes.delete(id);
    for (const id of [...this.metas.keys()]) if (!keep.has(id)) this.metas.delete(id);
  }
}

/** Frames [first, last) of `buffer`, as a new buffer. */
function slice(ctx: BaseAudioContext, buffer: AudioBuffer, first: number, last: number): AudioBuffer {
  const start = Math.max(0, first);
  const end = Math.min(buffer.length, last);
  const out = ctx.createBuffer(buffer.numberOfChannels, Math.max(1, end - start), buffer.sampleRate);
  readFrames(buffer, start, end).channels.forEach((data, c) => out.copyToChannel(data, c));
  return out;
}
