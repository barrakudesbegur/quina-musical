// The browser's side of the cards' dances (logic/dance.ts, dance.css): when they run. The home says what is heard
// (`follow`); the dances start at the loops' rest just before a beat, so nothing jumps, and as they stop (the song ends, the
// next Spin starts, the page scrolls) each piece settles from where it is. The loops are CSS on the phone's pulse: no
// script runs per frame, and bob.ts stops the ones off the screen or under a drawer.
import { untrack } from 'svelte';
import { DANCE, danceStart, moveEnd, sameMoves, type DanceCue } from '../logic/dance.ts';
import type { PulseCss } from '../../../packages/rules/beat-glide.ts';

/** What moves in each dance, besides the piece that carries `data-dance`. */
const PARTS = '[data-dance], [data-dance="shout"] .card-tile__word';
const RING = '[data-dance="cell"] > .card-cell__art';

export class Dancer {
  /** The dances run (the home's Cartrons view gets `data-dancing`). */
  on = $state(false);
  private readonly home: () => HTMLElement | undefined;
  private cue: DanceCue | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private scrolledAt = -Infinity;

  constructor(home: () => HTMLElement | undefined) {
    this.home = home;
  }

  /** What is heard now (null: nothing to dance to). The same song retimed keeps dancing. */
  follow(cue: DanceCue | null): void {
    this.cue = cue;
    if (cue === null) this.rest();
    else if (!untrack(() => this.on)) this.schedule();
  }

  /** The pieces changed place (a card opened or closed): start again on a coming beat, `afterMs` on. */
  again(afterMs = 0): void {
    this.on = false;
    this.schedule(afterMs);
  }

  /** The page scrolls: everything rests until it has stopped. */
  readonly scrolled = (): void => {
    this.scrolledAt = performance.now();
    if (!this.on) return;
    this.rest();
    this.schedule();
  };

  stop(): void {
    clearTimeout(this.timer);
    this.cue = null;
    this.on = false;
  }

  private schedule(afterMs = 0): void {
    clearTimeout(this.timer);
    if (!this.cue) return;
    const now = performance.now();
    this.timer = setTimeout(() => {
      const still = this.scrolledAt + DANCE.scrollRestMs - performance.now();
      if (still > 0) this.schedule(still);
      else this.on = this.cue !== null;
    }, danceStart(this.cue, now + afterMs) - now);
  }

  private rest(): void {
    clearTimeout(this.timer);
    if (!untrack(() => this.on)) return;
    const home = this.home();
    const settle = { duration: DANCE.settleMs, easing: 'ease-out' };
    // Read every piece where it is, then stop the loops, then let each one go home.
    const pieces = [...(home?.querySelectorAll<HTMLElement>(PARTS) ?? [])].filter((el) => dancing(el)).map((el) => {
      const { translate, rotate, scale, transform } = getComputedStyle(el);
      return { el, from: { translate, rotate, scale, transform } };
    });
    const rings = [...(home?.querySelectorAll<HTMLElement>(RING) ?? [])].filter((el) => dancing(el, '::after')).map((el) => {
      const { opacity, scale } = getComputedStyle(el, '::after');
      return { el, from: { opacity, scale } };
    });
    this.on = false;
    for (const { el, from } of pieces) el.animate([from, {}], settle);
    for (const { el, from } of rings) el.animate([from, { ...from, opacity: 0 }], { ...settle, pseudoElement: '::after' });
  }
}

/** Its loop runs: not under reduced motion, off the screen or under a drawer. */
const dancing = (el: Element, pseudo?: string): boolean => getComputedStyle(el, pseudo).animationName !== 'none';

/**
 * `marks-dance`: the marks' moves come and go where one move ends and the next begins, the moment every mark is only in its
 * sway, so nothing jumps. A new song's moves wait for the old ones to end so too, on the old song's beat.
 */
export class MarkMoves {
  /** The moves' loop on the page now, or null: the marks only sway. */
  loop = $state.raw<PulseCss | null>(null);
  private wanted: PulseCss | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** The moves the song asks for (null: none). While the pulse glides they change many times a second, and wait. */
  follow(next: PulseCss | null): void {
    if (sameMoves(next, this.wanted)) return;
    this.wanted = next;
    this.schedule();
  }

  stop(): void {
    clearTimeout(this.timer);
    this.wanted = null;
    this.loop = null;
  }

  private schedule(): void {
    clearTimeout(this.timer);
    const shown = untrack(() => this.loop);
    if (sameMoves(shown, this.wanted)) return;
    const now = performance.now();
    this.timer = setTimeout(() => {
      this.loop = shown ? null : this.wanted;
      this.schedule();
    }, moveEnd((shown ?? this.wanted)!, now + DANCE.slackMs) - now);
  }
}
