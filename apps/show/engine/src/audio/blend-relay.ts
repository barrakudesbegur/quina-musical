// The Chrome page's Blend renderer: the relay runs tools/prep/stretch.py (POST /api/stretch) and this decodes the
// parts it wrote. It goes at the switch, with the relay's Python (D348, D370); the show process renders in
// WebAssembly (stretch/wasm-renderer.ts).
import type { BlendRendered, BlendRenderer, BlendRenderRequest } from './blend.ts';
import { isRecord } from './loader.ts';
import type { StemBuffers } from './stems.ts';
import type { TempoMode } from './stretch/blend-plan.ts';
import { BLEND_PARTS } from './stretch/blend-render.ts';

/**
 * The relay's answer to POST /api/stretch (relay/server.ts stretchRender, from tools/prep/stretch.py --json), the
 * fields read here. `dir` is the render's folder under /stretch/<song>/, `parts` the decoded parts in it, stored at
 * `partGain`. `request` places the requested bars inside a (possibly larger) cached render, in file seconds, as
 * does `timeMap` (stretch.py's meta.timeMap.points).
 */
type StretchResponse =
  | { ok: false; reason: string }
  | {
      ok: true;
      dir: string;
      parts: string[];
      partGain?: number;
      effectiveBpm: number;
      beatsPerBar: number;
      request: { mode: TempoMode; hookSec: number; firstDownbeatSec: number; targetBeatSec: number };
      timeMap: [number, number][];
    };

const isNumber = (x: unknown): x is number => typeof x === 'number';
const isTempoMode = (x: unknown): x is TempoMode => x === 'direct' || x === 'half' || x === 'double';
const isPair = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && isNumber(x[0]) && isNumber(x[1]);

function isStretchResponse(r: unknown): r is StretchResponse {
  if (!isRecord(r)) return false;
  if (r.ok !== true) return r.ok === false && typeof r.reason === 'string';
  const { dir, parts, partGain, effectiveBpm, beatsPerBar, request: q, timeMap } = r;
  return typeof dir === 'string' && Array.isArray(parts) && parts.every((p) => typeof p === 'string') &&
    (partGain === undefined || isNumber(partGain)) && isNumber(effectiveBpm) && isNumber(beatsPerBar) &&
    isRecord(q) && isTempoMode(q.mode) && isNumber(q.hookSec) && isNumber(q.firstDownbeatSec) && isNumber(q.targetBeatSec) &&
    Array.isArray(timeMap) && timeMap.every(isPair);
}

export class RelayBlendRenderer implements BlendRenderer {
  private readonly ctx: Pick<BaseAudioContext, 'decodeAudioData'>;

  constructor(ctx: Pick<BaseAudioContext, 'decodeAudioData'>) {
    this.ctx = ctx;
  }

  async render({ songId, hookId, toBpm, bars, afterBars }: BlendRenderRequest): Promise<BlendRendered> {
    const response = await fetch('/api/stretch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ song: songId, hook: hookId, toBpm, bars, afterBars }),
    });
    const r: unknown = await response.json();
    if (!isStretchResponse(r)) throw new Error(`stretch ${songId}/${hookId}: bad response`);
    if (!r.ok) throw new Error(`stretch ${songId}/${hookId}: ${r.reason}`);
    if (!/^\d+-[a-z]+-\d+@[0-9.]+$/.test(r.dir)) throw new Error(`stretch ${songId}/${hookId}: bad render name`);
    const buffers: StemBuffers = {};
    for (const part of BLEND_PARTS) {
      if (!r.parts.includes(part)) continue;
      const file = await fetch(`/stretch/${songId}/${r.dir}/${part}.flac`);
      if (file.ok) buffers[part] = await this.ctx.decodeAudioData(await file.arrayBuffer());
    }
    return {
      buffers, scale: 1 / (r.partGain || 1), effectiveBpm: r.effectiveBpm, mode: r.request.mode,
      targetBeatSec: r.request.targetBeatSec, beatsPerBar: r.beatsPerBar, firstDownbeatSec: r.request.firstDownbeatSec,
      hookSec: r.request.hookSec, timeMap: r.timeMap,
    };
  }
}
