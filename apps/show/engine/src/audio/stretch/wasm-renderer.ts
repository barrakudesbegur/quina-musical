// The Blend rendered where the engine runs (D326, D348): stretch.py's plan in TypeScript, B's mix and stems fetched
// and decoded from the relay's routes (/analysis, /data/stems, /audio, /stems), the section cut as read_region does,
// and Rubber Band in WebAssembly on the host's StretchPool. The output is what stretch.py writes, before its 16-bit
// files: float32 at the parts' real level (scale 1), not half-scale 16-bit (tests/blend-render.test.ts: no 16-bit
// sample differs).
import { checkStemsMeta } from '../../analysis.ts';
import type { BlendRendered, BlendRenderer, BlendRenderRequest } from '../blend.ts';
import { decodeWindow } from '../flac-window.ts';
import type { StemBuffers } from '../stems.ts';
import { blendAnchors, blendPlan, checkBlendAnalysis, requestBlock, SAMPLE_RATE, stemsWindowFor } from './blend-plan.ts';
import { readRegion, renderBlendParts, undoGain, BLEND_PARTS, type BlendInputs } from './blend-render.ts';
import type { StretchPool } from './pool.ts';
import type { Samples } from './rbcore.ts';
import { readFrames } from '../../frames.ts';

type DecodingContext = Pick<BaseAudioContext, 'decodeAudioData' | 'createBuffer'>;

/** Some of a file's frames: its channels from timeline sample `offset` on. */
interface FileWindow {
  channels: Samples[];
  offset: number;
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

export class WasmBlendRenderer implements BlendRenderer {
  private readonly ctx: DecodingContext;
  private readonly pool: StretchPool;
  private readonly analysisOf: (songId: number) => Promise<unknown>;
  /** Decode only the frames over the section (the hook editor, whose stems cover whole songs); the show decodes the files. */
  windowed = false;

  /** `analysisOf`: a song's analysis, the prepared one by default (the hook editor tries hooks not saved yet). */
  constructor(ctx: DecodingContext, pool: StretchPool, analysisOf: (songId: number) => Promise<unknown> = (id) => fetchJson(`/analysis/${id}.json`)) {
    this.ctx = ctx;
    this.pool = pool;
    this.analysisOf = analysisOf;
  }

  async render({ songId, hookId, toBpm, bars, afterBars }: BlendRenderRequest): Promise<BlendRendered> {
    const plan = blendPlan(checkBlendAnalysis(await this.analysisOf(songId)), hookId, toBpm, bars, afterBars);
    const anchors = blendAnchors(plan);
    const meta = checkStemsMeta(await fetchJson(`/data/stems/${songId}.json`));
    if (!meta) throw new Error(`stretch ${songId}/${hookId}: no stems`);
    const window = stemsWindowFor(meta, anchors.startSample, anchors.endSample);
    if (!window) throw new Error(`stretch ${songId}/${hookId}: no stems window covers the section`);
    const { a0, a1 } = anchors;
    const [mix, drums, bass, vocals] = await Promise.all([
      this.decode(`/audio/${songId}.flac`, a0, a1, 0),
      ...BLEND_PARTS.map((part) => this.decode(`/stems/${songId}/${part}.${window.startSample}.flac`, a0, a1, window.startSample)),
    ]);
    const stem = (file: FileWindow) => undoGain(readRegion(file.channels, a0, a1, file.offset), meta.stemGain);
    const inputs: BlendInputs = { mix: readRegion(mix.channels, a0, a1, mix.offset), drums: stem(drums), bass: stem(bass), vocals: stem(vocals) };
    const parts = await renderBlendParts(inputs, anchors, (jobs) => this.pool.run(jobs));
    const buffers: StemBuffers = {};
    for (const part of BLEND_PARTS) {
      const channels = parts[part];
      const buffer = this.ctx.createBuffer(channels.length, channels[0].length, SAMPLE_RATE);
      channels.forEach((ch, c) => buffer.copyToChannel(ch, c)); // filled before any source plays it
      buffers[part] = buffer;
    }
    const request = requestBlock(plan, toBpm);
    return {
      buffers, scale: 1, effectiveBpm: plan.effectiveBpm, mode: request.mode, targetBeatSec: request.targetBeatSec,
      beatsPerBar: plan.section.beatsPerBar[0], firstDownbeatSec: request.firstDownbeatSec, hookSec: request.hookSec, timeMap: plan.timeMap,
    };
  }

  /**
   * A file decoded at 48 kHz, as planar channels of only the timeline's [from, to) (the file begins at `fileOffset` of
   * the timeline: a stem window), copied out of the decoded buffer (frames.ts: never the whole song).
   */
  private async decode(url: string, from: number, to: number, fileOffset: number): Promise<FileWindow> {
    if (this.windowed) {
      const window = await decodeWindow(this.ctx, url, from - fileOffset, to - fileOffset).catch(() => null);
      if (window) {
        const at = fileOffset + window.startSample;
        const { channels, start } = readFrames(window.buffer, from - at, to - at);
        if (channels.length) return { channels, offset: at + start };
      }
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
    if (buffer.sampleRate !== SAMPLE_RATE) throw new Error(`${url}: decoded at ${buffer.sampleRate} Hz, not ${SAMPLE_RATE}`);
    const { channels, start } = readFrames(buffer, from - fileOffset, to - fileOffset);
    // An empty window still says how many channels the file has (readRegion plays a mono file on both).
    return { channels: channels.length ? channels : [new Float32Array(0)], offset: fileOffset + start };
  }

}
