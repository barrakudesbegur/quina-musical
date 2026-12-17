<script lang="ts">
  // Leaving for the bank's page (P6; UX.md § 7.5; mockup b1; ANIMATIONS.md › Ordering `bank-veil`): the moment between
  // the tap and Redsys's page, over everything (a modal dialog: the top layer, above the drawer), so nothing under it
  // can be tapped twice: a gold disc with the lock («Obrint la pàgina del banc…») or the phone («Obrint Bizum…»: Redsys's
  // page on Bizum), and the amount. It stays until the page goes, whatever is pressed (Esc or
  // Android's back don't take it off); the browser's Back brings the page without it (PayFlow `wake`). PayArea mounts it
  // while `flow.leaving`. Its name is its words, so a screen reader says them as it opens.
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { O } from '../strings.ts';

  interface Props {
    /** Redsys's page on Bizum, else the bank's own. */
    bizum: boolean;
    /** «12,50 €». */
    amount: string;
  }

  let { bizum, amount }: Props = $props();
  const title = $derived(bizum ? O.bizumLeaving : O.bankLeaving);

  /** Over the drawer's own layer: opened after it. */
  function cover(node: HTMLDialogElement): void {
    node.showModal();
  }
</script>

<dialog
  class="bank-leaving"
  aria-label={title}
  data-testid="bank-leaving"
  data-bizum={bizum || undefined}
  oncancel={(event) => {
    event.preventDefault();
  }}
  {@attach cover}
>
  <span class="bank-leaving__disc" aria-hidden="true"><Icon name={bizum ? 'phone' : 'lock'} alone /></span>
  <span class="bank-leaving__title">{title}</span>
  <span class="bank-leaving__amount">{amount}</span>
</dialog>

<style>
  @layer app {
    .bank-leaving {
      position: fixed;
      inset: 0;
      box-sizing: border-box;
      inline-size: 100%;
      block-size: 100%;
      max-inline-size: none;
      max-block-size: none;
      margin: 0;
      padding: var(--space-5);
      border: 0;
      background: var(--color-night-deep);
      color: var(--color-text);
      text-align: center;
    }

    .bank-leaving::backdrop {
      background: none;
    }

    .bank-leaving[open] {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--space-4);
    }

    .bank-leaving__disc {
      display: grid;
      place-items: center;
      inline-size: 7rem;
      block-size: 7rem;
      border-radius: 50%;
      background: var(--color-gold);
      box-shadow: 0 6px 0 var(--color-gold-edge);
      color: var(--color-ink);
    }

    .bank-leaving__disc :global(.icon) {
      inline-size: 3.25rem;
      block-size: 3.25rem;
    }

    .bank-leaving__title {
      font-family: var(--font-display);
      font-size: 2.25rem;
      font-weight: 900;
      line-height: 1.05;
      text-transform: uppercase;
      text-wrap: balance;
    }

    .bank-leaving__amount {
      color: var(--color-text-muted);
      font-size: var(--text-lg);
      font-weight: 900;
    }

    /* bank-veil: it fades in over 160 ms, always. */
    .bank-leaving[open] {
      animation: bank-leaving-fade 160ms var(--ease-out) backwards;
    }

    @media (prefers-reduced-motion: no-preference) {
      /* …and in full motion the disc springs in, then breathes slowly until the bank's page is there. */
      :global(.player[data-motion='full']) .bank-leaving__disc {
        animation:
          bank-leaving-in 300ms var(--ease-bounce) backwards,
          bank-leaving-pulse 1200ms ease-in-out 300ms infinite;
      }
    }

    @keyframes bank-leaving-fade {
      from {
        opacity: 0;
      }
    }

    @keyframes bank-leaving-in {
      from {
        scale: 0.6;
      }
    }

    @keyframes bank-leaving-pulse {
      50% {
        scale: 1.06;
      }
    }
  }
</style>
