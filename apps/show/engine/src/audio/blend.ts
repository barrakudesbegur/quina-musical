// Renders for the Blend (R8, D10, D16): the next song's bars before its chosen hook, stretched to the current song's
// tempo, decoded ahead of the Spin. A BlendRenderer makes them: today the relay's tools/prep/stretch.py
// (blend-relay.ts); in the show process, Rubber Band in WebAssembly (stretch/wasm-renderer.ts, D326, D348), until the
// switch removes the first (D370). Drums, bass and vocals are kept (`other` is not used); the vocals only matter for
// D16's acapella-in, which needs tight tempos and agreeing keys.
import { LAYERING } from '../config.ts';
import { compatible } from '../plan/keys.ts';
import type { KeyInfo, Mode } from '../plan/keys.ts';
import type { BlendSource } from '../plan/planner.ts';
import { RelayBlendRenderer } from './blend-relay.ts';
import { isRecord } from './loader.ts';
import type { StemBuffers } from './stems.ts';
import type { TempoMode } from './stretch/blend-plan.ts';

/** A decoded render for one outgoing song and hook (BlendStore.forPair); `scale` undoes the stored part gain. */
export interface BlendBuffers {
  buffers: StemBuffers;
  scale: number;
}

/** What prepare() needs: B's hook to render at A's tempo, and whether the tempos are within ±4% (`tight`). */
export interface BlendRequest {
  aSongId: number;
  aBpm: number;
  aHookId: string | null;
  bSongId: number;
  hookId: string;
  beatsPerBar?: number;
  tight: boolean;
}

/** One render's inputs: B's `bars` before `hookId` and `afterBars` after it, at `toBpm` (A's tempo). */
export interface BlendRenderRequest {
  songId: number;
  hookId: string;
  toBpm: number;
  bars: number;
  afterBars: number;
}

/**
 * A render: B's parts stretched onto A's grid (drums, bass and vocals where B has them; `scale` undoes their stored
 * gain), and where things sit in it, in seconds of the render: the requested bars' first downbeat and the hook's
 * downbeat. `mode` is direct, half or double time (each B beat spans one A beat, two, or half of one).
 * `timeMap` pairs [renderSec, sourceSec] (B's file), linear in between.
 */
export interface BlendRendered {
  buffers: StemBuffers;
  scale: number;
  effectiveBpm: number;
  mode: TempoMode;
  targetBeatSec: number;
  beatsPerBar: number;
  firstDownbeatSec: number;
  hookSec: number;
  timeMap: readonly (readonly [renderSec: number, sourceSec: number])[];
}

/** Makes Blend renders; rejects when B can't be rendered (no hook, no stems, out of tempo reach). */
export interface BlendRenderer {
  render(request: BlendRenderRequest): Promise<BlendRendered>;
}

/** One render as load() fills it in; `error` says why it failed. */
interface BlendState {
  summary: BlendSource | null;
  buffers: StemBuffers | null;
  scale: number;
  error: string | null;
}

/** A render in the store: its state, and `ready`, which settles once it is decoded or has failed. */
interface BlendRender extends BlendState {
  ready: Promise<void>;
}

/**
 * One song in data/keys/index.json (tools/prep/keys.py): its global key and each hook's (by hook id), in the
 * `key`, `mode`, `camelot`, `confidence` form plan/keys.ts reads.
 */
interface KeysIndexSong {
  songId: number;
  global?: KeyInfo;
  hooks?: Record<string, KeyInfo>;
}

const isNumber = (x: unknown): x is number => typeof x === 'number';
const isMode = (x: unknown): x is Mode => x === 'major' || x === 'minor';

function isKeyInfo(k: unknown): k is KeyInfo {
  if (!isRecord(k)) return false;
  const { key, mode, camelot, pitchClass, confidence } = k;
  return (key === undefined || typeof key === 'string') && (mode === undefined || isMode(mode)) &&
    (camelot === undefined || typeof camelot === 'string') && (pitchClass === undefined || isNumber(pitchClass)) &&
    (confidence === undefined || isNumber(confidence));
}

function isKeysIndexSong(s: unknown): s is KeysIndexSong {
  if (!isRecord(s) || !isNumber(s.songId)) return false;
  const { global, hooks } = s;
  return (global === undefined || isKeyInfo(global)) && (hooks === undefined || (isRecord(hooks) && Object.values(hooks).every(isKeyInfo)));
}

const errorText = (error: unknown): string => String(error instanceof Error ? error.message : error);

export class BlendStore {
  renderer: BlendRenderer;
  renders: Map<string, BlendRender>;
  keys: Map<number, KeysIndexSong> | null;

  /** The renderer is the host's; the Chrome page's is the relay's until it passes its own (M4a). */
  constructor(ctx: BaseAudioContext, renderer: BlendRenderer = new RelayBlendRenderer(ctx)) {
    this.renderer = renderer;
    this.renders = new Map(); // `${aSongId}:${hookId}` → { ready, summary, buffers, scale, error }
    this.keys = null; // songId → data/keys entry
  }

  async loadKeys(): Promise<void> {
    try {
      const index: unknown = await (await fetch('/data/keys/index.json', { cache: 'no-store' })).json();
      if (!isRecord(index) || !Array.isArray(index.songs)) throw new Error('data/keys/index.json: no songs');
      this.keys = new Map(index.songs.filter(isKeysIndexSong).map((s) => [s.songId, s]));
    } catch (error) {
      console.warn('keys', error);
      this.keys = new Map();
    }
  }

  /** A song's hook keys by hook id (data/keys), for the planner's key checks (D9's Ghost, D12's overlap). */
  hookKeys(songId: number): Readonly<Record<string, KeyInfo>> | null {
    return this.keys?.get(songId)?.hooks ?? null;
  }

  // B's bass may layer over A only when the tempos are within ±4% and the hooks' keys are compatible.
  bassAllowed({ tight, aSongId, aHookId, bSongId, bHookId }: {
    tight: boolean;
    aSongId: number;
    aHookId: string | null;
    bSongId: number;
    bHookId: string;
  }): boolean {
    if (!tight || !this.keys) return false;
    const a = this.keys.get(aSongId);
    const b = this.keys.get(bSongId);
    const aKey = (aHookId == null ? undefined : a?.hooks?.[aHookId]) ?? a?.global;
    const bKey = b?.hooks?.[bHookId] ?? b?.global;
    return compatible(aKey, bKey, { minConfidence: LAYERING.minKeyConfidence });
  }

  // Never rejects: without a render the planner simply does not blend.
  prepare({ aSongId, aBpm, aHookId, bSongId, hookId, beatsPerBar = 4, tight }: BlendRequest): Promise<void> {
    const key = `${aSongId}:${hookId}`;
    const known = this.renders.get(key);
    if (known) return known.ready;
    const state: BlendState = { summary: null, buffers: null, scale: 1, error: null };
    const ready = this.load(state, { aSongId, aBpm, aHookId, bSongId, hookId, beatsPerBar, tight }).catch((error: unknown) => {
      state.error = errorText(error);
      console.warn('blend', key, error);
    });
    const entry: BlendRender = Object.assign(state, { ready }); // the same object load() fills in
    this.renders.set(key, entry);
    return entry.ready;
  }

  async load(entry: BlendState, request: Required<BlendRequest>): Promise<void> {
    const { aSongId, aBpm, aHookId, bSongId, hookId, beatsPerBar, tight } = request;
    if (!this.keys) await this.loadKeys();
    const r = await this.renderer.render({ songId: bSongId, hookId, toBpm: aBpm, bars: LAYERING.renderBars, afterBars: LAYERING.renderAfterBars });
    if (r.mode !== 'direct') throw new Error(`stretch ${bSongId}/${hookId}: ${r.mode} time is not used for blends`);
    const { buffers } = r;
    if (!buffers.drums) throw new Error(`stretch ${bSongId}/${hookId}: no drums`);
    entry.buffers = buffers;
    entry.scale = r.scale;
    entry.summary = {
      aSongId,
      hookId,
      toBpm: r.effectiveBpm,
      hookSec: r.hookSec,
      firstDownbeatSec: r.firstDownbeatSec,
      barSec: r.targetBeatSec * (r.beatsPerBar || beatsPerBar),
      bass: Boolean(buffers.bass) && this.bassAllowed({ tight, aSongId, aHookId, bSongId, bHookId: hookId }),
      // B's voice over A's band needs what its bass does: tempos within ±4% and compatible keys.
      vocals: Boolean(buffers.vocals) && this.bassAllowed({ tight, aSongId, aHookId, bSongId, bHookId: hookId }),
    };
  }

  // What the planner may use, once decoded.
  summary(aSongId: number, hookId: string): BlendSource | null {
    return this.renders.get(`${aSongId}:${hookId}`)?.summary ?? null;
  }

  forPair(aSongId: number, hookId: string): BlendBuffers | null {
    const entry = this.renders.get(`${aSongId}:${hookId}`);
    return entry?.buffers ? { buffers: entry.buffers, scale: entry.scale } : null;
  }

  // Keep only renders for these outgoing songs.
  retain(aSongIds: readonly (number | null | undefined)[]): void {
    const keep = new Set(aSongIds.filter((id) => id != null).map(String));
    for (const key of [...this.renders.keys()]) if (!keep.has(key.split(':')[0])) this.renders.delete(key);
  }
}
