<script lang="ts" module>
  /**
   * Whether a pill is on screen now, across its two places: the home's and the top drawer's (a drawer opening or closing
   * moves it from one to the other without a new rise or a sink). Null while there's none.
   */
  let onScreenSince: number | null = null;
  /** The last event played (its key): a pill drawn again in another place never plays it twice. */
  let lastPlayed = 0;
</script>

<script lang="ts">
  // The live order pill (UX.md § 5.2; logic/pill.ts, logic/pill-alerts.ts): between the corners, in «+ Cartró»'s slot,
  // while an order is live (it replaces «+ Cartró» until no order is: the user, 3 Dec), and it stays there over the
  // drawers (the user, 4 Dec: "The pill should not hide when a drawer is opened. it should stay there and keep
  // updating"): `layer="drawer"` draws it inside the top drawer's modal sheet as a manual popover, in the top layer over
  // the sheet and still taking taps, compact. Compact, it is the order's moment at a glance: the line's sticker on its
  // paper disc at the start, a short status word in the middle («En marxa», «A la barra!»: the user, 4 Dec, "It is very
  // empty in the center"), the number in Londrina at the end, on a solid fill in the moment's colour that pans R3's
  // stripes while the bar works on it (the user, 4 Dec: "a solid color pill and a animated bg, like the hold buttons in
  // console"). On the home, for an order's event (`news`), the same shape grows upwards above the corners to the column's
  // width with a headline and a sub-line (`order-pill-grow`): an alert that asks for the player (`sticky`: a pickup
  // ready, the bar's cancel) stays open until they look, its disc's halo pulsing while its sound repeats (`ringing`),
  // with a «+1» on the sticker when more wait (`waiting`); news folds back by itself (`order-pill-fold`). Each event
  // also plays its effect (`played`, PILL_EFFECT: confetti, a pop or a shake, a shine), and a pickup waiting at the bar
  // turns the Quina celebration's light beams behind the pill, puffing confetti, until the player looks (`beams`). A
  // `<button>` named with the whole sentence that opens the order; with more orders open, a detached «+1» disc beside it
  // opens Comandes.
  //
  // It rises from under the screen's bottom edge on a spring and sinks back under it (the user, 4 Dec: "the pill should
  // slide up from the bottom of the screen. and to hide, same, slide under it. use a elastic easing"); nothing inside it
  // moves as it comes. No layout shift, ever: it floats (fixed, or the top layer), its box anchored by its top-left
  // (`left: 50%`, a fixed `top`), growing by its own width and height, `translate` centring and lifting it. Its 3D edge
  // and drop are paint, never layout: the content is centred on the whole face (the user, 4 Dec: "that element should
  // not be part of the layout").
  import { untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { BurstSize } from '../../../../packages/ui/motion/confetti-burst.ts';
  import { motionAllowed, motionToken } from '../../../../packages/ui/motion/allowed.ts';
  import { PILL_EFFECT, PUFF_EVERY_MS } from '../logic/pill-alerts.ts';
  import type { PillNews, PillView } from '../logic/pill.ts';
  import { moreLabel } from '../logic/pill.ts';
  import type { PlayedEvent } from '../pill.svelte.ts';
  import PillSticker from './PillSticker.svelte';
  // G3's rays (the beams' look), with this component: the player loads no other particles.
  import '../../../../packages/ui/components/particles.css';

  interface Props {
    /** Where it's drawn: the home (fixed, under the drawers), or over the top drawer (in its sheet, as a popover). */
    layer: 'home' | 'drawer';
    view: PillView;
    /** The alert's words while it's open, else null (compact; always compact over a drawer). */
    news: PillNews | null;
    /** Other open orders: the «+1» disc (0: none). */
    more: number;
    /** The open alert asks for the player: it stays until they look (no fold on a scroll). */
    sticky?: boolean;
    /** Alerts waiting behind the open one: a «+1» on the sticker (0: none). */
    waiting?: number;
    /** The open alert's sound and buzz still repeat: its halo pulses. */
    ringing?: boolean;
    /** A pickup waits at the bar: the light beams turn behind the pill and confetti puffs from it until they look. */
    beams?: boolean;
    /** The last event played on this order (its effect plays once), or null. */
    played?: PlayedEvent | null;
    /** No order is live any more (the pill goes for good: it sinks), as opposed to moving between the home and a drawer. */
    gone: () => boolean;
    onopen: () => void;
    onmore: () => void;
    /** The player scrolled the home while an info alert was open: fold it at once. */
    onfold: () => void;
  }

  let { layer, view, news, more, sticky = false, waiting = 0, ringing = false, beams = false, played = null, gone, onopen, onmore, onfold }: Props = $props();

  const expanded = $derived(news !== null);
  /** The last words shown, kept while the alert folds so they fade out instead of vanishing. */
  let words = $state.raw<PillNews | null>(untrack(() => news));
  $effect.pre(() => {
    if (news !== null) words = news;
  });

  let root: HTMLDivElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();
  /** The number's width: the alert's words are laid out to end before it (a fixed length, so they never re-wrap). */
  /** Bumped by an event with a shine: the light sweeps across the fill once. */
  let shine = $state(0);
  /**
   * The compact pill is too narrow for the sticker and the word together (a 360 px phone with the 14rem corners, or with
   * «+1» beside it): the sticker steps out and the word takes its room. The number always shows.
   */
  let tight = $state(false);

  /** Confetti from the pill over the whole screen; the library loads with the first burst (never in the first chunk). */
  function burst(from: Element, size: BurstSize): void {
    void import('../../../../packages/ui/motion/confetti-burst.ts').then(({ burstFrom }) => burstFrom(from, size));
  }

  /** The distance from the pill's place to just under the screen's bottom edge (its slide in and out). */
  const UNDER = 'calc(100% + env(safe-area-inset-bottom, 0px) + 1.25rem + 1rem)';

  // ---- in and out: it rises from under the screen's bottom edge, once per order live, wherever it's drawn ----------
  $effect(() => {
    const el = root;
    if (!el) return;
    // iOS before 18.3 has no popover (packages/ui/baseline.ts): there it stays a fixed layer inside the drawer's sheet,
    // placed against the sheet's box, which reaches the screen's bottom edge, so it sits in the same place.
    if (layer === 'drawer' && 'showPopover' in el) {
      // In the top layer over the drawer's sheet: shown once the sheet's dialog is (a popover shown first would sit
      // under the dialog). The dialog opens in its own effect, so wait a frame.
      const frame = requestAnimationFrame(() => {
        if (el.isConnected && !el.matches(':popover-open')) el.showPopover();
      });
      return () => {
        cancelAnimationFrame(frame);
      };
    }
    return undefined;
  });

  $effect(() => {
    const el = root;
    if (!el) return;
    const fresh = untrack(() => onScreenSince === null);
    onScreenSince ??= Date.now();
    if (!fresh) return;
    if (!motionAllowed(el)) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
      return;
    }
    // order-pill-in: up from under the edge on the bounce spring (about 11 % past its place, then back).
    el.animate([{ transform: `translateY(${UNDER})` }, { transform: 'none' }], { duration: 600, easing: motionToken(el, '--ease-bounce', 'ease-out') });
  });

  /**
   * order-pill-out: it sinks under the screen's bottom edge, a small lift first (an elastic ease-in, 360 ms); reduced
   * motion, it fades (160 ms). Moving to or from a drawer it goes at once (its other place draws it the same frame).
   */
  function away(node: Element): TransitionConfig {
    if (!gone()) return { duration: 0 };
    onScreenSince = null;
    if (!motionAllowed(node)) return { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
    return { duration: 360, easing: backIn, css: (_t, u) => `transform: translateY(calc(${UNDER} * ${u.toFixed(4)}))` };
  }

  /** An ease-in with a small lift first (the reverse of the rise's spring): it gathers, then drops. */
  function backIn(t: number): number {
    const s = 1.6;
    return t * t * ((s + 1) * t - s);
  }

  // ---- the alert: reduced motion, no resize; the pill fades in at its new size (160 ms) ------------------------------
  let lastExpanded = untrack(() => expanded);
  $effect(() => {
    const now = expanded;
    if (now === lastExpanded || !button) return;
    lastExpanded = now;
    if (!motionAllowed(button)) button.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  });

  // ---- an event's effect (PILL_EFFECT), once: confetti, a pop or a shake, a shine -----------------------------------
  $effect(() => {
    const event = played;
    const el = button;
    if (event === null || !el || event.key <= lastPlayed) return;
    lastPlayed = event.key;
    if (!motionAllowed(el)) return;
    const effect = PILL_EFFECT[event.event];
    const bounce = motionToken(el, '--ease-bounce', 'ease-out');
    if (effect.motion === 'pop') el.animate([{ scale: '1' }, { scale: '1.1' }, { scale: '1' }], { duration: 480, easing: bounce });
    else el.animate([{ rotate: '0deg' }, { rotate: '-4deg' }, { rotate: '4deg' }, { rotate: '-2deg' }, { rotate: '0deg' }], { duration: 380, easing: 'ease-in-out' });
    if (effect.shine) shine += 1;
    if (effect.burst !== null) burst(el, effect.burst);
  });

  // ---- a pickup waiting at the bar: a puff of confetti every few seconds while the beams turn ------------------------
  $effect(() => {
    const el = button;
    if (!beams || !el || !motionAllowed(el)) return;
    const timer = setInterval(() => {
      burst(el, 'puff');
    }, PUFF_EVERY_MS);
    return () => {
      clearInterval(timer);
    };
  });

  // The player scrolling the home folds an info alert at once (they're looking for something else). Their own gesture
  // only (a finger or a wheel): a scroll the page makes by itself (focus coming back to the corner) leaves it open. An
  // alert that asks for them stays until they look.
  $effect(() => {
    if (!expanded || sticky) return;
    const fold = (): void => {
      onfold();
    };
    document.addEventListener('touchmove', fold, { passive: true, once: true });
    document.addEventListener('wheel', fold, { passive: true, once: true });
    return () => {
      document.removeEventListener('touchmove', fold);
      document.removeEventListener('wheel', fold);
    };
  });

  /** The status word changes: the old one lifts out as the new one rises in, in the same place (160 ms). */
  function wordIn(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
    return { duration: 220, delay: 60, easing: cubicOut, css: (t, u) => `opacity: ${t.toFixed(3)}; translate: 0 ${(0.5 * u).toFixed(3)}em` };
  }

  function wordOut(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
    return { duration: 160, easing: cubicOut, css: (t, u) => `opacity: ${t.toFixed(3)}; translate: 0 ${(-0.5 * u).toFixed(3)}em` };
  }

  /** The stripes come and go with the fill's colour (300 ms). */
  function stripes(_node: Element): TransitionConfig {
    return { duration: 300, css: (t) => `opacity: ${t.toFixed(3)}` };
  }

  /**
   * The word fits between the sticker and the number: 15 → 13 → 12 → 11 px; where even 11 px doesn't fit, the sticker
   * steps out (`tight`) and the word gets its room, 15 px first again; where nothing fits, the word goes (the pill's name
   * still says it all) and the number sits in the middle. Worked out, never tried on the page: the compact width is the
   * probe's (a hidden box as wide as the compact pill will be, so a width or padding still moving is never read), the
   * word's widths come from the canvas's text metrics in the word's own font, and the room is the compact layout's
   * lengths (the CSS below: 3 px border, 4 px inset, the 44 px disc, 6 px gaps, 12 px end). Nothing on the page changes
   * size while it's worked out, so it never shifts the layout or chases itself.
   */
  const FIT_STEPS = [
    { fit: '', px: 15 },
    { fit: 'm', px: 13 },
    { fit: 's', px: 12 },
    { fit: 'xs', px: 11 },
  ] as const;
  /** The compact pill's lengths beside the middle, with the sticker and without it (OrderPill's CSS, compact). */
  const BESIDE_WITH_STICKER = 2 * 3 + (4 + 44 + 6) + 6 + 12;
  const BESIDE_TIGHT = 2 * 3 + 12 + 6 + 12;
  /** A figure's width in Londrina at 1.625rem before the fonts are in (the widest, «0», is 18.7 px), and the outline's. */
  const NUMBER_FIGURE_GUESS = 19;
  const NUMBER_OUTLINE = 4;
  let probe: HTMLSpanElement | undefined = $state();
  let numberEl: HTMLSpanElement | undefined = $state();
  let wordEl: HTMLSpanElement | undefined = $state();
  /** The compact pill's width, as the probe says. */
  let compactWidth = $state(0);
  /** The word's size step ('' 15 px … 'xs' 11 px), or 'none'. */
  let fit = $state('');

  const measure = document.createElement('canvas').getContext('2d');
  /** The fonts have loaded: the text metrics are the real ones from here on. */
  let fontsLoaded = $state(false);
  $effect(() => {
    void document.fonts.ready.then(() => (fontsLoaded = true));
  });

  /** A text's width in an element's own font (its letter-spacing included), from the canvas: never tried on the page. */
  function textWidth(el: Element, text: string, px: number | null = null): number | null {
    if (measure === null) return null;
    const style = getComputedStyle(el);
    measure.font = `${style.fontWeight} ${px === null ? style.fontSize : `${String(px)}px`} ${style.fontFamily}`;
    const spacing = parseFloat(style.letterSpacing);
    return measure.measureText(text).width + (Number.isNaN(spacing) ? 0 : spacing * Array.from(text).length);
  }

  /**
   * The number's box: its own width in Londrina at 1.625rem (the canvas's metrics, once the fonts are in: «412» is
   * 49 px, «888» 56; a guess of 15 px a figure let a wide number run 10 px into the word, the fix round of 4 Dec) and
   * 4 px for its outline, the figures right-aligned in it; 19 px a figure until the fonts are in. None without a
   * number. A length known without trying it on the page, so the number moves by translate only and the word's room is
   * worked out from it.
   */
  const numberRoom = $derived.by(() => {
    const number = view.number;
    if (number === '') return 0;
    const measured = fontsLoaded && numberEl !== undefined ? textWidth(numberEl, number) : null;
    return Math.ceil(measured ?? Array.from(number).length * NUMBER_FIGURE_GUESS) + NUMBER_OUTLINE;
  });
  $effect(() => {
    const box = probe;
    if (!box) return;
    const observer = new ResizeObserver(() => (compactWidth = box.offsetWidth));
    observer.observe(box);
    compactWidth = box.offsetWidth;
    return () => {
      observer.disconnect();
    };
  });

  $effect(() => {
    const word = view.word;
    const width = compactWidth;
    const el = wordEl;
    // A new number changes the number's width; the fonts arriving, the metrics.
    const number = numberRoom;
    if (!el || width === 0 || measure === null || !fontsLoaded) return;
    const pick = (room: number) => FIT_STEPS.find((step) => (textWidth(el, word, step.px) ?? Infinity) <= room) ?? null;
    const roomy = pick(width - BESIDE_WITH_STICKER - number);
    if (roomy !== null) {
      tight = false;
      fit = roomy.fit;
      return;
    }
    tight = true;
    fit = pick(width - BESIDE_TIGHT - number)?.fit ?? 'none';
  });
</script>

<!-- The beams: on the home only, behind its content as the your-song light is (over a drawer the pill rings and puffs). -->
{#if beams && layer === 'home'}
  <span class="order-pill-beams ds-rays" data-color="gold" data-anim="order-pill-beams" data-expanded={expanded || undefined} aria-hidden="true" transition:stripes></span>
{/if}
<div
  bind:this={root}
  class="order-pill"
  data-layer={layer}
  popover={layer === 'drawer' ? 'manual' : undefined}
  data-expanded={expanded || undefined}
  data-more={more > 0 || undefined}
  style:--pill-number="{numberRoom}px"
  out:away|global
>
  <span class="order-pill__probe" bind:this={probe} aria-hidden="true"></span>
  <button
    bind:this={button}
    type="button"
    class="order-pill__piece"
    data-testid="order-pill"
    data-anim="order-pill"
    data-expanded={expanded || undefined}
    data-sticky={(expanded && sticky) || undefined}
    data-ringing={(sticky && ringing) || undefined}
    data-color={view.color}
    data-moment={view.moment}
    data-part={view.part || undefined}
    data-tight={tight || undefined}
    aria-label={view.label}
    data-touch="floating"
    onclick={onopen}
  >
    {#if view.pattern}<span class="ds-pattern order-pill__pattern" data-pattern={view.pattern} aria-hidden="true" transition:stripes></span>{/if}
    {#key shine}{#if shine > 0}<span class="order-pill__shine" aria-hidden="true"></span>{/if}{/key}
    {#key view.orderId}
      <span class="order-pill__disc">
        <PillSticker {view} />
        {#if sticky && waiting > 0}<span class="order-pill__waiting" data-testid="order-pill-waiting" aria-hidden="true">+{waiting}</span>{/if}
      </span>
    {/key}
    <!-- Each piece keeps one layout place and moves by translate only (no layout shift, ever): the word in the compact
         middle, the alert's words at the alert's, the number at the face's start, moved to its end. -->
    {#key view.word}<span class="order-pill__word" data-testid="order-pill-word" data-fit={fit} aria-hidden="true" bind:this={wordEl} in:wordIn out:wordOut>{view.word}</span>{/key}
    <span class="order-pill__words" aria-hidden="true">
      <!-- New words while the alert stays open (an alert that asks ending into news) are new lines, never the old ones
           moved by a line more or less above them: no layout shift. -->
      {#if words}
        {#key `${words.headline}\n${words.sub}`}
          <span class="order-pill__headline">{words.headline}</span>
          <span class="order-pill__sub">{words.sub}</span>
        {/key}
      {/if}
    </span>
    <span class="order-pill__number" aria-hidden="true" bind:this={numberEl}>{view.number}</span>
  </button>
  {#if more > 0}
    <button type="button" class="order-pill__more" aria-label={moreLabel(more)} data-touch="floating" data-testid="order-pill-more" onclick={onmore}>
      <span class="order-pill__more-piece" aria-hidden="true">+{more}</span>
    </button>
  {/if}
</div>

<style>
  @layer app {
  /* The sizes (UX.md § 5.2). Compact: 58 px tall, as wide as the room between the corner discs at its height with a
     12 px gap to each (the column less the 208 px disc and 0.5rem: 144 px at 360, 174 at 390), at most 12rem; with «+1»
     the pair shares that room. The alert (the home only): 84 px tall, the column's width less its insets, its bottom
     0.5rem above the corner discs' tops so they stay visible and tappable. The insets are measured on the whole face:
     the 3D edge is paint over its bottom, never room taken from the content. */
  .order-pill {
    --pill-border: var(--line-width);
    --pill-edge: 4px;
    --pill-drop: 4px;
    --pill-h-c: 58px;
    --pill-h-x: 84px;
    --pill-radius: calc(var(--pill-h-c) / 2);
    /* The sticker's paper disc: 64 px laid out (the alert's), scaled to 44 px compact, centred on the face's height. */
    --pill-disc: 64px;
    --pill-disc-c: 44px;
    --pill-inset-c: calc((var(--pill-h-c) - 2 * var(--pill-border) - var(--pill-disc-c)) / 2);
    --pill-inset-x: calc((var(--pill-h-x) - 2 * var(--pill-border) - var(--pill-disc)) / 2);
    /* The number's room from the face's end: as far as the disc's from its start, plus the curve's. */
    --pill-end-c: calc(var(--pill-inset-c) + 0.5rem);
    --pill-end-x: 1rem;
    --pill-gap-c: 0.375rem;
    --pill-gap-x: 0.75rem;
    --pill-slot: min(calc(min(100vw, var(--player-column, 100vw)) - var(--player-corner, 14rem) - 0.5rem), 12rem);
    --pill-more: 38px;
    --pill-w-c: var(--pill-slot);
    --pill-w-x: calc(min(100vw, var(--player-column, 100vw)) - 2rem);
    /* How far the alert's bottom sits above the compact pill's: over the corner discs (half their size, less the drop
       they sit lower by), a gap, less the slot's own place. */
    --pill-rise: calc(var(--player-corner, 14rem) / 2 - 0.75rem + 0.5rem - 1.25rem - var(--pill-drop));
    --pill-grow: 380ms;
    --pill-fold: 260ms;
    /* A gentle spring: about 3 % past the end, settled by 70 % (--ease-bounce overshoots 11 %: too far for 230 px). */
    --pill-spring: linear(0, 0.18 6%, 0.5 15%, 0.78 25%, 0.94 36%, 1.02 47%, 1.03 55%, 1.01 68%, 1);
    /* A layer over the whole screen that takes no taps itself (only the pill and «+1» do): fixed on the home, the top
       layer over a drawer (a popover's own box, margin, border and colours undone). Its pieces are fixed too, placed
       against the viewport, as the pill always was: a viewport that changes size moves them with no layout shift. */
    position: fixed;
    z-index: 6;
    inset: 0;
    width: auto;
    height: auto;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border: 0;
    background: none;
    color: var(--color-ink);
    pointer-events: none;
  }

  /* As wide as the compact pill will be, never shown: the word's fit reads it (no width that's still moving). */
  .order-pill__probe {
    position: absolute;
    top: 0;
    left: 0;
    width: var(--pill-w-c);
    height: 0;
    visibility: hidden;
    pointer-events: none;
  }

  /* With «+1» beside it, the pair shares the slot. */
  .order-pill[data-more] {
    --pill-w-c: calc(var(--pill-slot) - var(--pill-more));
  }

  /* The light beams behind a pickup waiting at the bar (the Quina celebration's rays, G3), turning slowly, centred on
     the pill (compact, or its alert), behind the home's content and the corners as the your-song light is (z-index −1
     in the player's stacking context: over the night sky, under everything else); they fade in and out with it. Long
     (the user, 4 Dec: "make the beams way longer"): twice the viewport's longer side across, so from the pill near the
     bottom they reach most of the screen's height and past its sides, fading out near the top. One layer, turned by
     `rotate` only (the compositor's), its round mask painted once. The pill's own lengths are repeated here (it sits
     outside the pill's layer): its 58 px and 4 px drop, the 84 px alert and its rise. */
  .order-pill-beams {
    --rays-strength: 34%;
    --rays-step: 7deg;
    --rays-inner: 3%;
    --rays-outer: 72%;
    --beams-at: calc(100% - env(safe-area-inset-bottom, 0px) - 1.25rem - 4px - 58px / 2);
    position: fixed;
    z-index: -1;
    left: 50%;
    top: var(--beams-at);
    width: 200vmax;
    aspect-ratio: 1;
    translate: -50% -50%;
    pointer-events: none;
  }

  /* Over the alert, the beams centre on it (it's lifted above the corners: OrderPill's --pill-rise). */
  .order-pill-beams[data-expanded] {
    translate: -50% calc(-50% + (58px - 84px) / 2 - (var(--player-corner, 14rem) / 2 - 0.75rem + 0.5rem - 1.25rem - 4px));
  }

  /* The pill. Its box's top-left never moves (left 50 %, a fixed top: no layout shift); `translate` centres it (−50 %
     of its own width, whatever the width is on this frame) and lifts the alert. */
  .order-pill__piece {
    position: fixed;
    left: 50%;
    top: calc(100% - env(safe-area-inset-bottom, 0px) - 1.25rem - var(--pill-drop) - var(--pill-h-c));
    box-sizing: border-box;
    width: var(--pill-w-c);
    height: var(--pill-h-c);
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow: hidden;
    isolation: isolate;
    translate: -50% 0;
    border: var(--pill-border) solid var(--color-line, var(--color-ink));
    border-radius: var(--pill-radius);
    background: var(--palette-solid);
    color: var(--palette-contrast);
    font: inherit;
    text-align: start;
    cursor: pointer;
    pointer-events: auto;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    /* its hard drop, its 3D edge in the fill's own dark shade (R2), and the shine along its top: paint only */
    box-shadow:
      0 var(--pill-drop) 0 var(--color-shadow),
      inset 0 calc(-1 * var(--pill-edge)) 0 var(--palette-edge),
      inset 0 3px 0 rgb(255 255 255 / 0.35);
    transition:
      background-color 300ms var(--ease-out),
      box-shadow var(--dur-press-up) var(--ease-out);
  }

  /* R3's stripes over the fill while the bar works on it, clipped to the face (the piece clips them). */
  .order-pill__pattern {
    --ds-radius: var(--pill-radius);
    --ds-border: var(--pill-border);
    z-index: -1;
  }

  /* With «+1» beside it, the pair is centred: the pill moves left by half the disc and its gap. */
  .order-pill[data-more] .order-pill__piece {
    translate: calc(-50% - var(--pill-more) / 2) 0;
  }

  /* The alert: the column's width, 84 px tall, lifted over the corner discs (translate: its growth and the rise). */
  .order-pill[data-expanded] .order-pill__piece {
    width: var(--pill-w-x);
    height: var(--pill-h-x);
    translate: -50% calc(var(--pill-h-c) - var(--pill-h-x) - var(--pill-rise));
  }

  /* A satisfying press (R4): it sinks onto its drop and its edge thins; it springs back. */
  .order-pill__piece:active {
    transform: translateY(calc(var(--pill-drop) - 1px));
    box-shadow:
      0 1px 0 var(--color-shadow),
      inset 0 calc(-0.35 * var(--pill-edge)) 0 var(--palette-edge),
      inset 0 3px 0 rgb(255 255 255 / 0.12);
  }

  /* An event's shine: a band of light sweeps across the fill once, left to right (`order-pill-beat`). */
  .order-pill__shine {
    position: absolute;
    z-index: 0;
    inset: 0;
    background: linear-gradient(100deg, transparent 30%, rgb(255 255 255 / 0.55) 50%, transparent 70%) no-repeat;
    background-size: 60% 100%;
    background-position: -100% 0;
    opacity: 0;
    pointer-events: none;
  }

  /* The disc: laid out at the alert's size (64 px) at the face's top-left; compact, scaled to 44 px with the same inset
     from the face's top, bottom and start; the alert moves it to its own equal insets. */
  .order-pill__disc {
    position: absolute;
    z-index: 1;
    top: 0;
    left: 0;
    display: grid;
    transform-origin: 0 0;
    scale: calc(var(--pill-disc-c) / var(--pill-disc));
    translate: var(--pill-inset-c) var(--pill-inset-c);
  }

  .order-pill[data-expanded] .order-pill__disc {
    scale: 1;
    translate: var(--pill-inset-x) var(--pill-inset-x);
  }

  /* The halo: while an alert that asks for the player still sounds, a soft ring leaves the disc every 1.6 s (only with
     motion allowed; it never moves anything else, and stops the moment they look or the repeats end). */
  .order-pill__disc::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 3px solid var(--color-snow);
    border-radius: 50%;
    opacity: 0;
    pointer-events: none;
  }

  /* More alerts wait behind this one: a small paper «+1» on the sticker's lower end edge. */
  .order-pill__waiting {
    position: absolute;
    right: -4px;
    bottom: -2px;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    min-width: 24px;
    height: 24px;
    padding: 0 4px 1px;
    border: 2px solid var(--color-ink);
    border-radius: 12px;
    background: var(--color-snow);
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: 0.875rem;
    font-weight: var(--font-weight-strong);
    line-height: 1;
    text-transform: uppercase;
  }

  /* Too narrow for both: the sticker steps out (it fades and shrinks where it is), and the word moves over to take its
     room. The alert always has room for it. */
  .order-pill:not([data-expanded]) .order-pill__piece[data-tight] .order-pill__disc {
    opacity: 0;
    scale: calc(0.6 * var(--pill-disc-c) / var(--pill-disc));
  }

  /* The status word: Nunito, bold, the fill's contrast colour, centred in the compact middle (between the disc and the
     number), on the whole face's height; it steps down to fit (`fit`). Laid out there for good: the alert fades it. */
  .order-pill__word {
    --pill-word-at: calc(var(--pill-inset-c) + var(--pill-disc-c) + var(--pill-gap-c));
    position: absolute;
    z-index: 1;
    top: 0;
    left: var(--pill-word-at);
    display: grid;
    place-items: center;
    box-sizing: border-box;
    width: calc(var(--pill-w-c) - 2 * var(--pill-border) - var(--pill-word-at) - var(--pill-gap-c) - var(--pill-number) - var(--pill-end-c));
    height: calc(var(--pill-h-c) - 2 * var(--pill-border));
    font-family: var(--font-body);
    font-size: 0.9375rem;
    font-weight: 900;
    line-height: 1.1;
    white-space: nowrap;
    letter-spacing: 0.01em;
    transition: opacity 120ms linear;
  }

  /* Tight: the word starts where the disc did, wider by the disc's room (translate: its place never changes). */
  .order-pill:not([data-expanded]) .order-pill__piece[data-tight] .order-pill__word {
    width: calc(var(--pill-w-c) - 2 * var(--pill-border) - var(--pill-end-c) - var(--pill-gap-c) - var(--pill-number) - var(--pill-end-c));
    translate: calc(var(--pill-end-c) - var(--pill-word-at)) 0;
  }

  .order-pill__word:global([data-fit='m']) {
    font-size: 0.8125rem;
  }

  .order-pill__word:global([data-fit='s']) {
    font-size: 0.75rem;
    letter-spacing: 0;
  }

  .order-pill__word:global([data-fit='xs']) {
    font-size: 0.6875rem;
    letter-spacing: -0.01em;
  }

  /* Nothing fits (a 360 px phone with «+1» beside the pill): the word goes and the number sits in the middle. */
  .order-pill__word:global([data-fit='none']) {
    visibility: hidden;
  }

  .order-pill[data-expanded] .order-pill__word {
    opacity: 0;
  }

  /* The number: Londrina, the order's own figure, white with the ink outline on the colour; right-aligned in its fixed
     box, laid out at the face's start and moved by translate to the end (compact and alert alike), centred on the face's
     height. */
  .order-pill__number {
    position: absolute;
    z-index: 1;
    top: 0;
    left: 0;
    display: grid;
    align-items: center;
    justify-items: end;
    width: var(--pill-number);
    height: calc(var(--pill-h-c) - 2 * var(--pill-border));
    translate: calc(var(--pill-w-c) - 2 * var(--pill-border) - var(--pill-number) - var(--pill-end-c)) 0;
    font-family: var(--font-display);
    font-size: 1.625rem;
    font-weight: var(--font-weight-strong);
    line-height: 1;
    text-transform: uppercase;
    letter-spacing: 0.02em;
    white-space: nowrap;
    color: var(--color-snow);
    -webkit-text-stroke: 4px var(--color-ink);
    paint-order: stroke fill;
  }

  .order-pill:not([data-expanded]) .order-pill__piece:has(.order-pill__word[data-fit='none']) .order-pill__number {
    justify-items: center;
    translate: calc((var(--pill-w-c) - 2 * var(--pill-border) - var(--pill-number)) / 2) 0;
  }

  .order-pill[data-expanded] .order-pill__number {
    translate: calc(var(--pill-w-x) - 2 * var(--pill-border) - var(--pill-number) - var(--pill-end-x)) calc((var(--pill-h-x) - var(--pill-h-c)) / 2);
  }

  /* The alert's words: laid out at the alert's width from the start (a fixed length: they never re-wrap as it grows),
     unseen until half the grow has run, then they fade in; they fade out first as it folds. Nunito: Londrina is the
     number's. */
  .order-pill__words {
    --pill-words-at: calc(var(--pill-inset-x) + var(--pill-disc) + var(--pill-gap-x));
    position: absolute;
    z-index: 1;
    top: 0;
    left: var(--pill-words-at);
    height: calc(var(--pill-h-x) - 2 * var(--pill-border));
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    width: calc(var(--pill-w-x) - 2 * var(--pill-border) - var(--pill-words-at) - var(--pill-gap-x) - var(--pill-number) - var(--pill-end-x));
    opacity: 0;
    transition: opacity 80ms linear;
  }

  .order-pill[data-expanded] .order-pill__words {
    opacity: 1;
    transition: opacity 160ms var(--ease-out);
  }

  .order-pill__headline {
    font-size: var(--text-md);
    font-weight: var(--font-weight-strong);
    line-height: 1.15;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }

  .order-pill__sub {
    font-size: var(--text-sm);
    font-weight: 700;
    line-height: 1.2;
    text-wrap: pretty;
    opacity: 0.92;
  }

  /* «+1»: a detached 32 px paper disc beside the pill, 6 px from it, the two centred together in the slot. */
  .order-pill__more {
    position: fixed;
    left: 50%;
    top: calc(100% - env(safe-area-inset-bottom, 0px) - 1.25rem - var(--pill-drop) - (var(--pill-h-c) + 32px) / 2);
    box-sizing: border-box;
    width: 32px;
    height: 32px;
    min-height: 0;
    margin: 0;
    padding: 0;
    translate: calc(var(--pill-w-c) / 2 - var(--pill-more) / 2 + 6px) 0;
    border: var(--pill-border) solid var(--color-line, var(--color-ink));
    border-radius: 50%;
    background: var(--color-snow);
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: 1rem;
    font-weight: var(--font-weight-strong);
    line-height: 1;
    text-transform: uppercase;
    cursor: pointer;
    pointer-events: auto;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    box-shadow:
      0 3px 0 var(--color-shadow),
      inset 0 -3px 0 var(--color-snow-edge);
    transition: opacity 160ms var(--ease-out);
  }

  /* Its hit area is 44 × 44 (the ordering floor), beyond the 32 px disc. */
  .order-pill__more::before {
    content: '';
    position: absolute;
    inset: -6px;
    border-radius: 50%;
  }

  .order-pill__more:active {
    transform: translateY(2px);
    box-shadow:
      0 1px 0 var(--color-shadow),
      inset 0 -1px 0 var(--color-snow-edge);
  }

  /* While the alert is open the disc steps back: the alert is about one order. */
  .order-pill[data-expanded] .order-pill__more {
    opacity: 0;
    pointer-events: none;
  }

  .order-pill__more-piece {
    display: block;
  }

  /* ---- motion (UX.md § 5.2's table; only with motion allowed) ------------------------------------------------------ */
  @media (prefers-reduced-motion: no-preference) {
    /* order-pill-fold: back to compact, 260 ms, no overshoot, once the words have gone (80 ms). The compact width
       changing with «+1» coming or going moves the same way. */
    :global(.player[data-motion='full']) .order-pill__piece {
      transition:
        width var(--pill-fold) var(--ease-out) 80ms,
        height var(--pill-fold) var(--ease-out) 80ms,
        translate var(--pill-fold) var(--ease-out) 80ms,
        background-color 300ms var(--ease-out),
        transform var(--dur-press-up) var(--ease-bounce),
        box-shadow var(--dur-press-up) var(--ease-out);
    }

    :global(.player[data-motion='full']) .order-pill__piece:active {
      transition-duration: var(--pill-fold), var(--pill-fold), var(--pill-fold), 300ms, var(--dur-press), var(--dur-press);
      transition-timing-function: var(--ease-out);
    }

    :global(.player[data-motion='full']) .order-pill__disc {
      transition:
        scale var(--pill-fold) var(--ease-out) 80ms,
        translate var(--pill-fold) var(--ease-out) 80ms;
    }

    :global(.player[data-motion='full']) :is(.order-pill__number, .order-pill__word) {
      transition:
        translate var(--pill-fold) var(--ease-out) 80ms,
        opacity 120ms linear;
    }

    :global(.player[data-motion='full']) .order-pill__more {
      transition:
        opacity 160ms var(--ease-out),
        translate var(--pill-fold) var(--ease-out);
    }

    /* order-pill-grow: one shape resizing, 380 ms on a gentle spring; the sticker grows in place, the number slides to
       the end, the word fades out and the alert's words fade in after half of it. */
    :global(.player[data-motion='full']) .order-pill[data-expanded] .order-pill__piece {
      transition:
        width var(--pill-grow) var(--pill-spring),
        height var(--pill-grow) var(--pill-spring),
        translate var(--pill-grow) var(--pill-spring),
        background-color 300ms var(--ease-out),
        transform var(--dur-press-up) var(--ease-bounce),
        box-shadow var(--dur-press-up) var(--ease-out);
    }

    :global(.player[data-motion='full']) .order-pill[data-expanded] .order-pill__disc {
      transition:
        scale var(--pill-grow) var(--pill-spring),
        translate var(--pill-grow) var(--pill-spring);
    }

    :global(.player[data-motion='full']) .order-pill[data-expanded] .order-pill__number {
      transition: translate var(--pill-grow) var(--pill-spring);
    }

    :global(.player[data-motion='full']) .order-pill[data-expanded] .order-pill__words {
      transition: opacity 180ms var(--ease-out) calc(var(--pill-grow) / 2);
    }

    /* order-pill-ringing: the halo leaves the disc while the alert's sound repeats (after the grow has landed). */
    :global(.player[data-motion='full']) .order-pill__piece[data-ringing] .order-pill__disc::after {
      animation: order-pill-halo 1.6s var(--ease-out) var(--pill-grow) infinite;
    }

    /* The waiting «+1» pops onto the sticker. */
    :global(.player[data-motion='full']) .order-pill__waiting {
      animation: order-pill-pop 280ms var(--ease-bounce) var(--pill-grow) backwards;
    }

    /* order-pill-beat's shine: one sweep, 700 ms. */
    :global(.player[data-motion='full']) .order-pill__shine {
      animation: order-pill-shine 700ms var(--ease-out) both;
    }

    /* order-pill-beams: the rays turn, one turn in 24 s, while the pickup waits; they follow the pill as it grows. */
    :global(.player[data-motion='full']) .order-pill-beams {
      transition: translate 380ms linear(0, 0.18 6%, 0.5 15%, 0.78 25%, 0.94 36%, 1.02 47%, 1.03 55%, 1.01 68%, 1);
      animation: order-pill-beams 24s linear infinite;
    }
  }

  @keyframes order-pill-halo {
    from {
      opacity: 0.85;
      scale: 1;
    }

    to {
      opacity: 0;
      scale: 1.16;
    }
  }

  @keyframes order-pill-pop {
    from {
      scale: 0;
    }
  }

  @keyframes order-pill-shine {
    0% {
      opacity: 1;
      background-position: -100% 0;
    }

    100% {
      opacity: 1;
      background-position: 250% 0;
    }
  }

  @keyframes order-pill-beams {
    to {
      rotate: 1turn;
    }
  }
  }
</style>
