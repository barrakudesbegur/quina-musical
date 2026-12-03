<script lang="ts">
  // The live order pill (UX.md § 5.2; logic/pill.ts, logic/pill-alerts.ts): between the corners, in «+ Cartró»'s slot,
  // while an order is live (it replaces «+ Cartró» until no order is: the user, 3 Dec). Compact, it is the order's moment
  // at a glance, as wide and tall as the room between the corner discs allows (the user, 3 Dec: "too small, there's more
  // space to use"): the line's sticker in its status ring at the start, the number in Londrina and one glyph at the end,
  // coloured by the state, no words. For an order's event (`news`) the same shape grows upwards above the corners to the
  // column's width with a headline and a sub-line (`order-pill-grow`): an alert that asks for the player (`sticky`: a
  // pickup ready, the bar's cancel) stays open until they look, its ring pulsing while its sound repeats (`ringing`),
  // with a «+1» on the sticker when more wait (`waiting`); news folds back by itself (`order-pill-fold`). A `<button>`
  // named with the whole sentence that opens the order; with more orders open, a detached «+1» disc beside it opens
  // Comandes.
  //
  // No layout shift, ever (the user's rule): the pill's box is anchored by its top-left (`left: 50%`, a fixed `top`),
  // which never moves; it grows by its own width and height, and `translate` (never layout) centres it and lifts it,
  // with the same easing so the two agree on every frame. Inside, every piece keeps one layout place and moves by
  // `translate` and `scale` only: the disc, the number and its glyph. The words are laid out in their alert place from
  // the start, unseen while compact (the pill clips them). Safari has no `interpolate-size`, so the sizes are fixed
  // lengths: the compact one from the room between the corners, the alert's from the column.
  import { untrack } from 'svelte';
  import { cubicIn } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import type { PillNews, PillView } from '../logic/pill.ts';
  import { moreLabel } from '../logic/pill.ts';
  import PillSticker from './PillSticker.svelte';

  interface Props {
    view: PillView;
    /** The alert's words while it's open, else null (compact). */
    news: PillNews | null;
    /** Other open orders: the «+1» disc (0: none). */
    more: number;
    /** The open alert asks for the player: it stays until they look (no fold on a scroll). */
    sticky?: boolean;
    /** Alerts waiting behind the open one: a «+1» on the sticker (0: none). */
    waiting?: number;
    /** The open alert's sound and buzz still repeat: its ring pulses. */
    ringing?: boolean;
    onopen: () => void;
    onmore: () => void;
    /** The player scrolled the home while an info alert was open: fold it at once. */
    onfold: () => void;
  }

  let { view, news, more, sticky = false, waiting = 0, ringing = false, onopen, onmore, onfold }: Props = $props();

  const expanded = $derived(news !== null);
  /** The last words shown, kept while the alert folds so they fade out instead of vanishing. */
  let words = $state.raw<PillNews | null>(untrack(() => news));
  $effect.pre(() => {
    if (news !== null) words = news;
  });

  let button: HTMLButtonElement | undefined = $state();
  /** The number and its glyph: their width places them at the pill's end (a fixed length to move by). */
  let trailingWidth = $state(0);

  // Reduced motion: no resize; the pill fades in at its new size (160 ms), a crossfade with nothing moving.
  let lastExpanded = untrack(() => expanded);
  $effect(() => {
    const now = expanded;
    if (now === lastExpanded || !button) return;
    lastExpanded = now;
    if (!motionAllowed(button)) button.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  });

  /** order-pill-out: it shrinks back into the slot (220 ms, ease-in); reduced motion, it fades (160 ms). */
  function away(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
    return {
      duration: 220,
      easing: cubicIn,
      css: (t, u) => `opacity: ${t.toFixed(3)}; scale: ${(0.9 + 0.1 * t).toFixed(3)}; transform: translateY(${(0.75 * u).toFixed(3)}rem)`,
    };
  }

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
</script>

<div
  class="order-pill"
  data-expanded={expanded || undefined}
  data-more={more > 0 || undefined}
  style:--pill-trailing="{trailingWidth}px"
>
  <button
    bind:this={button}
    type="button"
    class="order-pill__piece"
    data-testid="order-pill"
    data-anim="order-pill"
    data-expanded={expanded || undefined}
    data-sticky={(expanded && sticky) || undefined}
    data-ringing={(expanded && sticky && ringing) || undefined}
    data-color={view.color}
    data-moment={view.moment}
    data-part={view.part || undefined}
    aria-label={view.label}
    data-touch="floating"
    onclick={onopen}
    out:away|global
  >
    {#key view.orderId}
      <span class="order-pill__disc">
        <PillSticker {view} />
        {#if expanded && sticky && waiting > 0}<span class="order-pill__waiting" data-testid="order-pill-waiting" aria-hidden="true">+{waiting}</span>{/if}
      </span>
      <span class="order-pill__trailing" bind:offsetWidth={trailingWidth} aria-hidden="true">
        <span class="order-pill__number">{view.number}</span>
        {#if view.glyph}<span class="order-pill__glyph" data-glyph={view.glyph}><Icon name={view.glyph} alone /></span>{/if}
      </span>
    {/key}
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
  </button>
  {#if more > 0}
    <button type="button" class="order-pill__more" aria-label={moreLabel(more)} data-touch="floating" data-testid="order-pill-more" onclick={onmore} out:away|global>
      <span class="order-pill__more-piece" aria-hidden="true">+{more}</span>
    </button>
  {/if}
</div>

<style>
  @layer app {
  /* The sizes (UX.md § 5.2). Compact: 58 px tall, as wide as the room between the corner discs at its height with a
     12 px gap to each (the column less the 208 px disc and 0.5rem: 144 px at 360, 174 at 390), at most 12rem; with «+1»
     the pair shares that room (the pill keeps at least its content). The alert: 84 px tall, the column's width less its
     insets, its bottom 0.5rem above the corner discs' tops so they stay visible and tappable. */
  .order-pill {
    --pill-border: var(--line-width);
    --pill-edge: 4px;
    --pill-drop: 4px;
    --pill-h-c: 58px;
    --pill-h-x: 84px;
    --pill-radius: calc(var(--pill-h-c) / 2);
    /* The sticker's paper disc: 64 px laid out (the alert's), scaled to 44 px compact, 2 px inside the face all round. */
    --pill-disc: 64px;
    --pill-disc-c: 44px;
    --pill-inset-c: calc((var(--pill-h-c) - 2 * var(--pill-border) - var(--pill-edge) - var(--pill-disc-c)) / 2);
    --pill-inset-x: calc((var(--pill-h-x) - 2 * var(--pill-border) - var(--pill-edge) - var(--pill-disc)) / 2);
    /* The number and glyph's room from the face's end: as far as the disc's from its start, plus the curve's. */
    --pill-end-c: calc(var(--pill-inset-c) + 0.625rem);
    --pill-end-x: 1rem;
    --pill-slot: min(calc(min(100vw, var(--player-column, 100vw)) - var(--player-corner, 13rem) - 0.5rem), 12rem);
    --pill-more: 38px;
    /* The least the compact pill can be: the disc, a gap, the number and glyph, the end's room, the borders. */
    --pill-w-min: calc(2 * var(--pill-border) + var(--pill-inset-c) + var(--pill-disc-c) + 0.5rem + var(--pill-trailing) + var(--pill-end-c));
    --pill-w-c: max(var(--pill-w-min), var(--pill-slot));
    --pill-w-x: calc(min(100vw, var(--player-column, 100vw)) - 2rem);
    /* How far the alert's bottom sits above the compact pill's: over the corner discs (half their size, less the drop
       they sit lower by), a gap, less the slot's own place. */
    --pill-rise: calc(var(--player-corner, 13rem) / 2 - 0.75rem + 0.5rem - 1.25rem - var(--pill-drop));
    --pill-grow: 380ms;
    --pill-fold: 260ms;
    /* A gentle spring: about 3 % past the end, settled by 70 % (--ease-bounce overshoots 11 %: too far for 230 px). */
    --pill-spring: linear(0, 0.18 6%, 0.5 15%, 0.78 25%, 0.94 36%, 1.02 47%, 1.03 55%, 1.01 68%, 1);
    display: contents;
  }

  /* With «+1» beside it, the pair shares the slot. */
  .order-pill[data-more] {
    --pill-w-c: max(var(--pill-w-min), calc(var(--pill-slot) - var(--pill-more)));
  }

  /* The pill. Its box's top-left never moves (left 50 %, a fixed top: no layout shift); `translate` centres it (−50 %
     of its own width, whatever the width is on this frame) and lifts the alert. */
  .order-pill__piece {
    position: fixed;
    z-index: 6;
    left: 50%;
    top: calc(100% - env(safe-area-inset-bottom, 0px) - 1.25rem - var(--pill-drop) - var(--pill-h-c));
    box-sizing: border-box;
    width: var(--pill-w-c);
    height: var(--pill-h-c);
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow: hidden;
    translate: -50% 0;
    border: var(--pill-border) solid var(--color-line, var(--color-ink));
    border-radius: var(--pill-radius);
    background: var(--palette-solid);
    color: var(--palette-contrast);
    font: inherit;
    text-align: start;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    /* its hard drop, its 3D edge in the fill's own dark shade (R2), and the shine along its top */
    box-shadow:
      0 var(--pill-drop) 0 var(--color-shadow),
      inset 0 calc(-1 * var(--pill-edge)) 0 var(--palette-edge),
      inset 0 3px 0 rgb(255 255 255 / 0.35);
    transition:
      background-color 300ms var(--ease-out),
      box-shadow var(--dur-press-up) var(--ease-out);
    animation: order-pill-fade 160ms var(--ease-out) backwards;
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

  /* The disc: laid out at the alert's size (64 px) at the face's top-left; compact, scaled to 44 px with the same inset
     from the face's top, bottom and start; the alert moves it to its own equal insets. */
  .order-pill__disc {
    position: absolute;
    top: 0;
    left: 0;
    display: grid;
    transform-origin: 0 0;
    scale: calc(var(--pill-disc-c) / var(--pill-disc));
    translate: var(--pill-inset-c) var(--pill-inset-c);
    animation: order-pill-fade 200ms var(--ease-out) backwards;
  }

  .order-pill[data-expanded] .order-pill__disc {
    scale: 1;
    translate: var(--pill-inset-x) var(--pill-inset-x);
  }

  /* The ring rings: while an alert that asks for the player still sounds, a soft halo leaves the disc every 1.6 s (only
     with motion allowed; it never moves anything else, and stops the moment they look or the repeats end). */
  .order-pill__disc::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 3px solid var(--palette-contrast);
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

  /* The number and its glyph: laid out at the face's start, moved by `translate` to its end (compact and alert alike),
     centred on the face's height. */
  .order-pill__trailing {
    position: absolute;
    z-index: 1;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    gap: 3px;
    height: calc(var(--pill-h-c) - 2 * var(--pill-border) - var(--pill-edge));
    white-space: nowrap;
    translate: calc(var(--pill-w-c) - 2 * var(--pill-border) - var(--pill-trailing) - var(--pill-end-c)) 0;
    animation: order-pill-fade 200ms var(--ease-out) backwards;
  }

  .order-pill[data-expanded] .order-pill__trailing {
    translate: calc(var(--pill-w-x) - 2 * var(--pill-border) - var(--pill-trailing) - var(--pill-end-x)) calc((var(--pill-h-x) - var(--pill-h-c)) / 2);
  }

  /* The number: Londrina, the order's own figure; ink on paper, white with the ink outline on a colour. */
  .order-pill__number {
    font-family: var(--font-display);
    font-size: 1.625rem;
    font-weight: var(--font-weight-strong);
    line-height: 1;
    text-transform: uppercase;
    letter-spacing: 0.02em;
    color: var(--color-snow);
    -webkit-text-stroke: 4px var(--color-ink);
    paint-order: stroke fill;
  }

  .order-pill__piece[data-color='snow'] .order-pill__number {
    color: var(--color-ink);
    -webkit-text-stroke: 0;
  }

  .order-pill__glyph {
    display: inline-grid;
    color: var(--color-snow);
    font-size: 1.125rem;
    filter: drop-shadow(0 1.5px 0 var(--color-ink));
  }

  .order-pill__piece[data-color='snow'] .order-pill__glyph {
    color: var(--color-green-edge);
    filter: none;
  }

  /* The alert's words: laid out in their place from the start, after the disc and before the number; unseen until
     half the grow has run, then they fade in; they fade out first as it folds. Nunito: Londrina is the number's. */
  .order-pill__words {
    --pill-words-at: calc(var(--pill-inset-x) + var(--pill-disc) + 0.75rem);
    position: absolute;
    top: 0;
    left: var(--pill-words-at);
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    width: calc(var(--pill-w-x) - 2 * var(--pill-border) - var(--pill-words-at) - var(--pill-trailing) - var(--pill-end-x) - 0.75rem);
    height: calc(var(--pill-h-x) - 2 * var(--pill-border) - var(--pill-edge));
    opacity: 0;
    color: var(--palette-contrast);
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
    z-index: 6;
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
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    box-shadow:
      0 3px 0 var(--color-shadow),
      inset 0 -3px 0 var(--color-snow-edge);
    transition: opacity 160ms var(--ease-out);
    animation: order-pill-fade 160ms var(--ease-out) backwards;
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
    padding-bottom: 2px;
  }

  @keyframes order-pill-fade {
    from {
      opacity: 0;
    }
  }

  /* ---- motion (UX.md § 5.2's table; only with motion allowed) ------------------------------------------------------ */
  @media (prefers-reduced-motion: no-preference) {
    /* order-pill-in: it rises out of the slot as «+ Cartró» does (add-card-float), 220 ms. */
    :global(.player[data-motion='full']) .order-pill__piece,
    :global(.player[data-motion='full']) .order-pill__more {
      animation: order-pill-rise 220ms var(--ease-out) backwards;
    }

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

    :global(.player[data-motion='full']) :is(.order-pill__disc, .order-pill__trailing) {
      transition:
        scale var(--pill-fold) var(--ease-out) 80ms,
        translate var(--pill-fold) var(--ease-out) 80ms;
    }

    :global(.player[data-motion='full']) .order-pill__more {
      transition:
        opacity 160ms var(--ease-out),
        translate var(--pill-fold) var(--ease-out);
    }

    /* order-pill-grow: one shape resizing, 380 ms on a gentle spring; the sticker grows in place, the number slides to
       the end, the words fade in after half of it. */
    :global(.player[data-motion='full']) .order-pill[data-expanded] .order-pill__piece {
      transition:
        width var(--pill-grow) var(--pill-spring),
        height var(--pill-grow) var(--pill-spring),
        translate var(--pill-grow) var(--pill-spring),
        background-color 300ms var(--ease-out),
        transform var(--dur-press-up) var(--ease-bounce),
        box-shadow var(--dur-press-up) var(--ease-out);
    }

    :global(.player[data-motion='full']) .order-pill[data-expanded] :is(.order-pill__disc, .order-pill__trailing) {
      transition:
        scale var(--pill-grow) var(--pill-spring),
        translate var(--pill-grow) var(--pill-spring);
    }

    :global(.player[data-motion='full']) .order-pill[data-expanded] .order-pill__words {
      transition: opacity 180ms var(--ease-out) calc(var(--pill-grow) / 2);
    }

    /* The bell rings once as a pickup's alert lands: the one beat (§ 5.3), then still. */
    :global(.player[data-motion='full']) .order-pill[data-expanded] .order-pill__glyph[data-glyph='bell'] {
      animation: order-pill-ring 520ms var(--ease-out) var(--pill-grow) both;
    }

    /* order-pill-ringing: the halo leaves the disc while the alert's sound repeats (after the grow has landed). */
    :global(.player[data-motion='full']) .order-pill__piece[data-ringing] .order-pill__disc::after {
      animation: order-pill-halo 1.6s var(--ease-out) var(--pill-grow) infinite;
    }

    /* The waiting «+1» pops onto the sticker. */
    :global(.player[data-motion='full']) .order-pill__waiting {
      animation: order-pill-pop 280ms var(--ease-bounce) var(--pill-grow) backwards;
    }
  }

  @keyframes order-pill-rise {
    from {
      opacity: 0;
      scale: 0.9;
      transform: translateY(0.75rem);
    }
  }

  @keyframes order-pill-ring {
    20% {
      rotate: -14deg;
    }

    45% {
      rotate: 12deg;
    }

    70% {
      rotate: -6deg;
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
  }
</style>
