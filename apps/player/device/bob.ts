// `mark-bob`'s browser side (ANIMATIONS.md; the timing is logic/beat.ts). Two jobs, both driven by the bob's own
// `animationstart` (it bubbles to the home), never by a script per frame:
// - pin each bob's start time to the document timeline's zero, the time its `--beat-delay` is in, so a mark that
//   comes later (a `mark-in`, a card added, a view shown) swings in step with the rest;
// - bob only what shows: an animated element costs the phone's main thread a little every frame even when the
//   compositor runs it (the frame's style, pre-paint and layerising, whenever anything else draws: the playing cell's
//   running ring, `your-song`), so a mark outside the screen gets `data-bob-out` and stops until it comes back; and a
//   mark a still drawer hides gets `data-bob-under` and stops until the drawer starts to move away (logic/drawer-hides.ts:
//   each frame drawn for the drawer restyled every bob behind it). Either way the bob starts again when the mark shows,
//   and its own `animationstart` pins it in phase with the beat.
import { nearTile } from './nearby.ts';
import { BOB } from '../logic/beat.ts';
import { DANCE } from '../logic/dance.ts';
import { hidden, hidingBoxes, type ScreenBox } from '../logic/drawer-hides.ts';
import { pinToTimelineZero } from '../../../packages/ui/motion/beat-pulse.ts';

/** A bob's animation has started: pin it, whenever its element came. Every other animation is left alone. */
export function pinBob(event: AnimationEvent): void {
  pinToTimelineZero(event, BOB.animation);
}

/** Observe each tile once, independent of how many marked songs it contains.
 * Keep its artwork mounted so a fast flick can paint any row immediately. */
export function watchTileBeat(node: HTMLElement): { destroy(): void } | void {
  node.setAttribute('data-tile-away', '');
  return nearTile(node, (near) => node.toggleAttribute('data-tile-away', !near));
}

/** How far outside the screen a mark keeps bobbing, so one scrolled in is already moving. */
const MARGIN = '20% 0px';

/** The sheets' attributes that say whether a drawer holds still (Sheet.svelte): open, settled, dragged, springing, leaving. */
const SHEET_STATES = ['open', 'data-settled', 'data-dragging', 'data-springing', 'data-state'];

/** Pins every bob as it starts and stops the ones outside the screen (`data-bob-out`) or under a drawer (`data-bob-under`). One per home. */
export class BobWatcher {
  private readonly io: IntersectionObserver | null;
  private drawers: MutationObserver | null = null;
  private frame = 0;
  /** The still drawers' boxes now (none: nothing hidden). */
  private hiding: ScreenBox[] = [];

  constructor() {
    this.io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (entries) => {
              for (const e of entries) {
                if (!e.target.isConnected) this.io?.unobserve(e.target);
                else e.target.toggleAttribute('data-bob-out', !e.isIntersecting);
              }
            },
            { rootMargin: MARGIN },
          )
        : null;
  }

  /** The home's `animationstart` handler. */
  readonly onanimationstart = (event: AnimationEvent): void => {
    // The dances run on the same pulse (dance.css): pinned alike, and stopped alike off the screen or under a drawer.
    const dance = event.animationName.startsWith(DANCE.animations);
    if (!dance && event.animationName !== BOB.animation) return;
    pinToTimelineZero(event, event.animationName);
    if (!(event.target instanceof Element) || (dance && !event.target.hasAttribute('data-dance'))) return;
    if (!event.target.classList.contains('card-tile__bob')) this.io?.observe(event.target);
    // a mark that came under a still drawer (a landing marked it meanwhile)
    if (this.hiding.length && hidden(event.target.getBoundingClientRect(), this.hiding)) event.target.setAttribute('data-bob-under', '');
  };

  /** Follows the drawers in `scope` (the app's): once one holds still, the marks of `home` it hides stop; as one moves, all swing. */
  watchDrawers(home: Element, scope: Element): () => void {
    const update = () => {
      this.frame = 0;
      const sheets = [...scope.querySelectorAll('dialog.sheet[open]')].map((sheet) => ({
        box: sheet.getBoundingClientRect(),
        still: sheet.hasAttribute('data-settled') && !sheet.hasAttribute('data-dragging') && !sheet.hasAttribute('data-springing') && sheet.getAttribute('data-state') !== 'closing',
      }));
      this.hiding = hidingBoxes(sheets);
      for (const mark of home.querySelectorAll('[data-bob], [data-dance]')) {
        mark.toggleAttribute('data-bob-under', this.hiding.length > 0 && hidden(mark.getBoundingClientRect(), this.hiding));
      }
    };
    // One look a frame at most, after the frame's changes: the sheets' boxes, then the marks'.
    this.drawers = new MutationObserver(() => {
      if (!this.frame) this.frame = requestAnimationFrame(update);
    });
    this.drawers.observe(scope, { subtree: true, attributes: true, attributeFilter: SHEET_STATES });
    return () => this.stopDrawers();
  }

  private stopDrawers(): void {
    this.drawers?.disconnect();
    this.drawers = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.hiding = [];
  }

  stop(): void {
    this.io?.disconnect();
    this.stopDrawers();
  }
}
