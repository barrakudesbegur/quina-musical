<script lang="ts">
  // The card form (UX.md § 7.2): Stripe's Payment Element in its own box under «Com pagues?», with our Catalan label
  // outside Stripe's iframe and «El pagament el fa Stripe. No guardem la targeta.» under it. Shown while «Targeta» is
  // picked in «Com pagues?» (the default where no wallet works); it fades in (`card-form-in`). While Stripe.js loads,
  // the box keeps its height, still.
  import type { PayFlow } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    flow: PayFlow;
  }

  let { flow }: Props = $props();
  const uid = $props.id();
</script>

<section class="card-form" aria-labelledby="{uid}-title" data-testid="card-form">
  <h3 class="card-form__title" id="{uid}-title">{O.cardTitle}</h3>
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

    .card-form__title {
      margin: 0;
      font-size: 0.9375rem;
      font-weight: 900;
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
