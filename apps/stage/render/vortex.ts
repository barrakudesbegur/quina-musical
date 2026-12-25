// The Shuffle on the projector (ANIMATIONS.md `shuffle`): the round's covers rise, a vortex winds them in and flattens
// out into the drum. The covers are the drum's own cards (render/drum-cards.ts, drum.css) in a band of their own over the
// drum's, not cut at its edges, each where model/vortex.ts has it at the show clock's moment. As the Shuffle ends the
// stage uncovers the real drum and this layer goes, in the same frame, with the same cards in the same places.
import { SHUFFLE_MOTION as M, isQuickShuffle, shufflePositionAt, shuffleSpeedAt } from '../../../packages/rules/shuffle-motion.ts';
import { FIXED_STEP, Flapper } from '../../../packages/rules/drum-physics.ts';
import { STAGE } from '../config.ts';
import { shufflePhaseAt, shuffleSecAt, type ShufflePhase, type ShuffleTimeline } from '../model/shuffle.ts';
import { calmPose, lockAt, newPose, vortexLayout, vortexPose, type VortexLayout } from '../model/vortex.ts';
import { createAlbumCard } from './drum-cards.ts';
import { fillDrumBand } from './drum.ts';
import { h, setData, setHidden } from './dom.ts';

/** The Shuffle to draw: its window and the round's songs in the drum's order. */
export type VortexShuffle = ShuffleTimeline & { key: string; covers: readonly number[] };

interface VortexCard {
  el: HTMLElement;
  shade: HTMLElement;
}

export class ShuffleVortex {
  readonly root = h('div', { class: 'shuffle-vortex', hidden: true, attrs: { 'aria-hidden': 'true' } });
  private readonly list: HTMLElement;
  private readonly floor: HTMLElement;
  private readonly reticle: HTMLElement;
  private readonly flapperEl: HTMLElement;
  private readonly flapper = new Flapper();
  private readonly pose = newPose();
  private shuffle: VortexShuffle | null = null;
  private cards: VortexCard[] = [];
  private layout: VortexLayout | null = null;
  /** The screen in the board's px, and how many screen px one of them is. */
  private box: { width: number; height: number } = STAGE.box;
  private scale = 1;
  /** The last frame's time into the Shuffle, for the pointer's kicks. */
  private lastSec: number | null = null;

  constructor() {
    const { drum, reticle, flapper, blurNode } = fillDrumBand(this.root);
    this.list = drum;
    this.reticle = reticle;
    this.flapperEl = flapper;
    this.floor = this.root.querySelector<HTMLElement>('.drum-floor')!;
    // The ids and the blur's filter are the real drum's: one of each a page.
    blurNode.closest('svg')?.remove();
    for (const el of this.root.querySelectorAll('[id]')) el.removeAttribute('id');
  }

  /** The Shuffle on screen, or null. The same one (its key) keeps its cards. */
  set(shuffle: VortexShuffle | null): void {
    if (shuffle?.key === this.shuffle?.key) return;
    this.shuffle = shuffle;
    this.lastSec = null;
    this.flapper.angle = 0;
    this.cards = (shuffle?.covers ?? []).map((id) => {
      const el = createAlbumCard({ title: '', artist: '', cover: `/covers/${id}.jpg` });
      return { el, shade: el.lastElementChild as HTMLElement };
    });
    this.list.replaceChildren(...this.cards.map((c) => c.el));
    this.layout = null;
    setHidden(this.root, true);
  }

  /** The screen changed (stage.ts layout): the wall is laid out again for its shape. */
  relayout(box: { width: number; height: number }, scale: number): void {
    this.box = box;
    this.scale = scale;
    this.layout = null;
  }

  /** One frame at the show clock's `nowMs`: where the Shuffle is then, or null without one. */
  tick(nowMs: number, calm: boolean): ShufflePhase | null {
    const { shuffle } = this;
    const phase = shuffle ? shufflePhaseAt(shuffle, nowMs) : null;
    const on = phase === 'swirl' || phase === 'lock';
    setHidden(this.root, !on);
    setData(this.root, 'phase', phase);
    if (!shuffle || !on) return phase;
    const t = shuffleSecAt(shuffle, nowMs);
    // Without its show (isQuickShuffle) the drum comes in at once, already turning.
    this.root.style.opacity = isQuickShuffle(shuffle) ? Math.min(1, (nowMs - shuffle.startAtMs) / STAGE.shuffle.quickFadeMs).toFixed(3) : '';
    this.layout ??= this.layOut(shuffle, calm);
    const { pose, layout } = this;
    this.cards.forEach(({ el, shade }, i) => {
      (calm ? calmPose : vortexPose)(layout, i, t, pose);
      el.style.visibility = pose.visible ? 'visible' : '';
      if (!pose.visible) return;
      const m = pose.matrix;
      el.style.transform = `matrix3d(${m[0]},${m[1]},${m[2]},0,${m[4]},${m[5]},${m[6]},0,${m[8]},${m[9]},${m[10]},0,${m[12]! * this.scale},${m[13]! * this.scale},${m[14]! * this.scale},1)`;
      el.style.opacity = pose.opacity === 1 ? '' : pose.opacity.toFixed(3);
      shade.style.opacity = pose.shade.toFixed(3);
    });
    this.drawFrame(t, calm);
    return phase;
  }

  private layOut(shuffle: VortexShuffle, calm: boolean): VortexLayout {
    const { margin, captionRoom } = STAGE.shuffle;
    const { width, height } = this.box;
    const { top, height: band } = STAGE.drumBand;
    // The still version's «Barrejant…» sits under the wall, which leaves it its strip.
    const area = { x: margin, y: margin, width: width - 2 * margin, height: height - 2 * margin - (calm ? captionRoom : 0) };
    return vortexLayout(shuffle.covers.length, this.box, area, top + band / 2);
  }

  /** The drum's floor, window and pointer: they come with the ring, and the pointer kicks as its last cards pass. */
  private drawFrame(t: number, calm: boolean): void {
    const { floor, window, windowScale, drop } = lockAt(t, calm);
    this.floor.style.opacity = floor.toFixed(3);
    this.reticle.style.opacity = window.toFixed(3);
    this.reticle.style.scale = windowScale.toFixed(4);
    const last = this.lastSec;
    this.lastSec = t;
    if (!calm && last !== null && t > M.lockSec && t - last < 0.25) {
      const position = shufflePositionAt(t);
      if (Math.round(position) !== Math.round(shufflePositionAt(last))) this.flapper.kick(1, shuffleSpeedAt(t));
      for (let left = t - last; left > 1e-6; left -= FIXED_STEP) this.flapper.step(Math.min(FIXED_STEP, left));
    }
    this.flapperEl.style.opacity = window.toFixed(3);
    this.flapperEl.style.translate = `0 ${(drop * 100).toFixed(2)}%`;
    this.flapperEl.style.rotate = `${this.flapper.angle}deg`;
  }
}
