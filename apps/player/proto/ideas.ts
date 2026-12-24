// PROTOTYPE, NOT FOR MERGING: the phone's beat ideas, drawn by one frame loop over the real home (tools/beat-ideas/).
import { GRID, IDEA, T0, TODAY, back, beatAt, clamp, easeOut, hit, jump, mix, type BeatAt } from '../../stage/proto/beat.ts';
import './ideas.css';

type Step = (b: BeatAt, t: number) => void;
const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const px = (v: number) => `${v.toFixed(2)}px`;
const probe: Record<string, number> = {};

const IDEAS: Record<string, () => Step> = {
  /** 9 · The card that has the song jumps: with several cards, only the tile holding the song playing now hops on the beat. */
  tile: () => (b, t) => {
    const land = GRID[0]![0];
    for (const tile of document.querySelectorAll<HTMLElement>('.card-tile')) {
      const on = tile.dataset.playing !== undefined && t > land + b.beatMs * 1.9;
      const n = Math.floor(b.n + 1e-6);
      const up = on ? jump(b.phase) : 0;
      const land_ = on ? Math.exp(-9 * b.phase) : 0;
      if (on) probe.v = land_;
      tile.style.transformOrigin = '50% 100%';
      tile.style.translate = `0 ${px(-up * 13)}`;
      tile.style.scale = `${(1 + 0.035 * land_).toFixed(3)} ${(1 - 0.045 * land_ + 0.02 * up).toFixed(3)}`;
      tile.style.rotate = `${((n % 2 === 0 ? 1 : -1) * up * 2.2).toFixed(2)}deg`;
      tile.style.zIndex = on ? '2' : '';
    }
  },

  /** 10 · The song's cell beats on your card: the projector's window (idea 1) in your hand. It swells on each beat and sends
   * a ring out on the bar's first. */
  cell: () => {
    let ring: HTMLElement | null = null;
    return (b, t) => {
      const cell = $('.card-grid__cell[data-playing]');
      const cover = cell && $('.cover', cell);
      if (!cell || !cover || t < GRID[0]![0] + b.beatMs * 1.8) return;
      if (!ring) {
        ring = document.createElement('div');
        ring.className = 'proto-ring';
        document.querySelector('.player')!.append(ring);
      }
      const strong = b.inBar === 0 || (b.inBar === 3 && b.phase > 0.86);
      const k = hit(b.phase, 0.14, 2.6);
      probe.v = k;
      cell.style.zIndex = '3';
      cell.style.position = 'relative';
      cell.style.scale = String(1 + (strong ? 0.2 : 0.1) * k);
      const box = cover.getBoundingClientRect();
      const u = b.inBar === 0 || b.inBar === 1 ? (b.inBar + b.phase) / 1.3 : 1;
      ring.style.left = px(box.left + box.width / 2 - 38);
      ring.style.top = px(box.top + box.height / 2 - 38);
      ring.style.scale = String(mix(1, 1.9, easeOut(clamp(u))));
      ring.style.opacity = u >= 1 ? '0' : String((1 - u) ** 1.3);
    };
  },

  /** 11 · «LÍNIA!» shouts on the beat: while the tile says it, the word stamps on every beat and its card shakes with it. */
  line: () => (b, t) => {
    const tile = $('.card-tile[data-stamped]');
    const stamp = tile && $('.card-tile__stamp', tile);
    const word = stamp?.lastElementChild as HTMLElement | null;
    if (!tile || !word || t < GRID[0]![0] + 1000) return;
    const n = Math.floor(b.n + 1e-6);
    const k = hit(b.phase, 0.14, 2.6);
    const strong = b.inBar === 0 || (b.inBar === 3 && b.phase > 0.86);
    probe.v = k;
    word.style.scale = String(1 + (strong ? 0.42 : 0.26) * k);
    word.style.rotate = `${((n % 2 === 0 ? 1 : -1) * mix(5, 1.5, easeOut(b.phase))).toFixed(2)}deg`;
    tile.style.zIndex = '2';
    tile.style.scale = String(1 + (strong ? 0.05 : 0.02) * k);
    tile.style.rotate = `${((n % 2 === 0 ? 1 : -1) * 1.6 * back(clamp(1 - b.phase * 1.6), 1)).toFixed(2)}deg`;
  },

  /** 12 · Every phone is a light: with the round very hot, all the phones glow together on the first beat of the bar. */
  room: () => {
    const glow = document.createElement('div');
    glow.className = 'proto-room';
    document.querySelector('.player')!.append(glow);
    return (b) => {
      const inBar = b.inBar + b.phase;
      const k = inBar > 3.8 ? ((inBar - 3.8) / 0.2) ** 2 : Math.exp(-inBar * 0.85);
      probe.v = k;
      glow.style.opacity = String(k);
      glow.style.transform = `translateY(${px((1 - k) * 120)}) scale(${mix(0.9, 1.12, k).toFixed(3)})`;
    };
  },
};

export function runIdea(): void {
  Object.assign(window, { quinaProbe: probe });
  const make = IDEA && !TODAY ? IDEAS[IDEA] : undefined;
  if (!make) return;
  let step: Step | null = null;
  const loop = () => {
    if (!step && $('.player')) step = make();
    const now = Date.now();
    step?.(beatAt(now), now - T0);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
