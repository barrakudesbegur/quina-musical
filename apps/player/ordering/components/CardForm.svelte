<script lang="ts">
  // The card form (UX.md § 7.2): Stripe's Payment Element in its own box under «Com pagues?», with our Catalan label
  // outside Stripe's iframe and «El pagament el fa Stripe. No guardem la targeta.» under it. Shown while «Targeta» is
  // picked in «Com pagues?» (the default where no wallet works); it fades in (`card-form-in`). While Stripe.js loads,
  // the box keeps its height, still. A tap on the order button with the card's details incomplete or wrong, or a card
  // refused, brings it into view and focuses it (`card-fix`; 4 Dec, the user: "when i click paga, if there's a mistake
  // it should scroll to the wrong inputs (for example wrong card)"): a smooth scroll to the middle of the screen (at once
  // with reduced motion), then Stripe's field takes the focus (Stripe marks the wrong one itself).
  import { untrack } from 'svelte';
  import SectionTitle from '../../../../packages/ui/components/SectionTitle.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import type { PayFlow } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    flow: PayFlow;
  }

  let { flow }: Props = $props();
  const uid = $props.id();
  let section: HTMLElement | undefined = $state();
  /** About a smooth scroll's length: the focus waits for it (`card-fix`). */
  const SCROLL_MS = 450;

  let seen = untrack(() => flow.cardAttention);
  $effect(() => {
    const now = flow.cardAttention;
    if (now === seen) return;
    seen = now;
    const el = section;
    if (el === undefined) return;
    const smooth = motionAllowed(el);
    el.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
    // Stripe's field takes the focus once the scroll has settled (a focus mid-scroll jumps it there at once; Safari 18
    // has no `scrollend`, so a wait the length of a smooth scroll).
    if (!smooth) {
      flow.focusCard();
      return;
    }
    const timer = setTimeout(() => {
      flow.focusCard();
    }, SCROLL_MS);
    return () => {
      clearTimeout(timer);
    };
  });
</script>

<section class="card-form" aria-labelledby="{uid}-title" data-testid="card-form" bind:this={section}>
  <SectionTitle id="{uid}-title" label={O.cardTitle} />
  {#if flow.stripeState === 'ready'}
    <div class="card-form__slot" {@attach flow.attachCard}></div>
  {:else}
    <div class="card-form__slot" data-waiting aria-hidden="true"></div>
  {/if}
  <p class="card-form__note">{O.stripeNote}</p>
</section>

<style>
  @layer app {
    .card-form {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
    }

    /* While Stripe.js loads, a still box about the card form's height (no shimmer: the drum owns motion). */
    .card-form__slot[data-waiting] {
      min-block-size: 12rem;
      border: var(--line-width) dashed var(--color-divider);
      border-radius: var(--radius-md);
    }

    .card-form__note {
      margin: 0;
      color: var(--color-text-muted);
      font-size: 0.8125rem;
      font-weight: 700;
      text-wrap: pretty;
    }

    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) .card-form {
        animation: card-form-in 200ms var(--ease-out);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .card-form {
        animation: card-form-fade 160ms;
      }
    }

    :global(.player[data-motion='reduced']) .card-form {
      animation: card-form-fade 160ms;
    }

    @keyframes card-form-in {
      from {
        opacity: 0;
        translate: 0 4px;
      }
    }

    @keyframes card-form-fade {
      from {
        opacity: 0;
      }
    }
  }
</style>
