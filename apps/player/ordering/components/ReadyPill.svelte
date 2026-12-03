<script lang="ts">
  // The ready pill (UX.md § 5.2; ANIMATIONS.md `ready-pill`): an order of this phone is ready (or on its way) and the
  // player hasn't opened it since. On the home, a green floating pill grows out of the «Barra» corner and sits just
  // above it, right-aligned to the column; with a drawer open, the same pill is the drawer's banner under its title
  // (the Sheet's `banner` slot, which slides it down). A tap opens the bar drawer on that order (closing the drawers
  // over it). Its words: «La 23 és llesta!» with «Passa a la barra» or «Te la portaran»; «La 23 és de camí». Only a
  // part ready or on its way (comandes ADR 0010; UX.md § 5.2) names it: «Llest: Birra» with «La 23 · Bikini, després»
  // (a pickup's «La 23 · Passa a la barra»), «De camí: Birra»; it goes once that part is handed over.
  import { cubicIn } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import type { Order } from '../../../../packages/comandes/index.ts';
  import { ORDER } from '../actions.ts';
  import { liveStateOf } from '../logic/orders.ts';
  import { partPill } from '../logic/parts-words.ts';
  import { SHELL_O as O } from '../strings-shell.ts';

  interface Props {
    order: Order;
    /** On the home (floating over the corner), or a drawer's banner. */
    place: 'home' | 'banner';
    onopen: () => void;
  }

  let { order, place, onopen }: Props = $props();

  const number = $derived(order.number ?? null);
  const taken = $derived(liveStateOf(order) === 'onItsWay');
  const part = $derived(partPill(order));
  const label = $derived(part?.label ?? (number === null ? O.orderTitlePending : taken ? O.onTheWayPill(number) : O.readyPill(number)));
  const sub = $derived(part?.sub ?? (taken ? null : order.handover.kind === 'delivery' ? O.pillSubDelivery : O.pillSubPickup));
  const aria = $derived(part?.aria ?? (number === null ? label : O.pillLabel(number)));

  /** On the home it shrinks back into the corner (220 ms, ease-in); a banner goes with the Sheet's own `tuckUp`. */
  function away(node: Element): TransitionConfig {
    if (place === 'banner') return { duration: 0 };
    if (!motionAllowed(node)) return { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
    return {
      duration: 220,
      easing: cubicIn,
      css: (t, u) => `opacity: ${t.toFixed(3)}; scale: ${(0.6 + 0.4 * t).toFixed(3)}; translate: ${(24 * u).toFixed(1)}px ${(40 * u).toFixed(1)}px`,
    };
  }
</script>

<div class="ready-pill" data-place={place} data-part={part !== null || undefined} data-anim="ready-pill" data-testid="ready-pill" out:away|global>
  <Button {...ORDER.readyPill} {label} {sub} aria-label={aria} onclick={onopen} />
</div>

<style>
  @layer app {
  .ready-pill {
    display: flex;
    justify-content: flex-end;
    pointer-events: none;
  }

  .ready-pill :global(.button) {
    width: auto;
    pointer-events: auto;
  }

  /* A part's second line can wrap («T’ho portaran · / Bikini, després»): its lines start with the label's, as Button's
     own rule for a sub says («the two lines start together»), never centred under it. */
  .ready-pill :global(.button__sub) {
    text-align: start;
  }

  /* On the home: above the «Barra» corner, right-aligned to the column (the corner's quarter is half its disc tall,
     less the drop it sits lower by). */
  .ready-pill[data-place='home'] {
    position: fixed;
    z-index: 6;
    inset-inline: max(var(--space-3), calc((100% - var(--player-column, 100%)) / 2 + var(--space-3)));
    bottom: calc(env(safe-area-inset-bottom, 0px) + var(--player-corner, 13rem) / 2 - 0.25rem);
    transform-origin: 100% 100%;
    animation: ready-pill-fade 160ms var(--ease-out) backwards;
  }

  .ready-pill[data-place='banner'] {
    justify-content: stretch;
  }

  .ready-pill[data-place='banner'] :global(.button) {
    width: 100%;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.player[data-motion='full']) .ready-pill[data-place='home'] {
      animation: ready-pill-grow 420ms var(--ease-bounce) backwards;
    }

    :global(.player[data-motion='full']) .ready-pill[data-place='home'] :global(.button .icon) {
      animation: ready-pill-tick 260ms var(--ease-bounce) 160ms backwards;
    }
  }

  @keyframes ready-pill-fade {
    from {
      opacity: 0;
    }
  }

  /* It grows out of the corner: from the corner's centre, smaller, and fades in over its first 120 ms. */
  @keyframes ready-pill-grow {
    from {
      opacity: 0;
      scale: 0.6;
      translate: 24px 40px;
    }

    29% {
      opacity: 1;
    }
  }

  /* Its ✓ stamps once it's in. */
  @keyframes ready-pill-tick {
    from {
      scale: 2;
      rotate: -12deg;
    }
  }
  }
</style>
