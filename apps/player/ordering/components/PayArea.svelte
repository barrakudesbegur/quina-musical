<script lang="ts">
  // The pay area (UX.md § 4.5's footer, § 7, § 8): the total with VAT (it ticks), the legal lines, the payment's
  // failure, and the action: the wallet's button (Stripe's Express Checkout Element: Apple Pay, Google Pay) with «Paga
  // amb targeta» under it, or the order button («Demana i paga 7,50 €», «Demana · 2,50 €», «Torna-ho a provar · 3,00 €»,
  // or why it can't be tapped now), and «Deixa-ho estar» for an order left unpaid. The Cistella's sticky footer, and
  // the body of PayOrder on an order's page. Its motion: `wallet-in`, `pay-button` (press, busy, ✓ done, the refused
  // shake and red ring), `total-tick`, `ordering-resumed`'s pop.
  import { untrack, type Snippet } from 'svelte';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import type { PublicEvent } from '../../../../packages/comandes/index.ts';
  import { touchPress } from '../../../../packages/ui/sounds/touch.ts';
  import { ORDER } from '../actions.ts';
  import { tick } from '../haptics.ts';
  import { failureText, type PayAction } from '../logic/checkout.ts';
  import { euro } from '../logic/money.ts';
  import type { PayFlow } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';
  import LegalLines from './LegalLines.svelte';

  interface Props {
    flow: PayFlow;
    action: PayAction;
    totalCents: number;
    event: PublicEvent | null;
    /** The wallet's slot is wanted (paying now with card payments on). */
    walletWanted: boolean;
    /** «Deixa-ho estar» shows (an order placed and left unpaid). */
    letGo: boolean;
    /** Bumped when ordering is open again: the button pops (`ordering-resumed`). */
    resumed: number;
    onorder: () => void;
    onletgo: () => void;
    /** The card form, when the pay area holds it itself (an order's page). */
    card?: Snippet | undefined;
  }

  let { flow, action, totalCents, event, walletWanted, letGo, resumed, onorder, onletgo, card }: Props = $props();

  let buttonBox: HTMLDivElement | undefined = $state();
  let ring = $state(false);
  const failure = $derived(flow.stripeState === 'failed' ? O.payLoadFailed : flow.failure === null ? null : failureText(flow.failure));
  const walletKnown = $derived(flow.wallet === 'applePay' || flow.wallet === 'googlePay');

  // A refusal or a failed payment: the button shakes once and wears the red ring for 1.2 s, with the refused thud
  // (`pay-button`'s refused face; the buzz is the flow's).
  let seenRefusals = 0;
  $effect(() => {
    const count = flow.refusals;
    if (count === seenRefusals) return;
    seenRefusals = count;
    untrack(() => {
      touchPress('refused');
      ring = true;
      const el = buttonBox?.querySelector('button');
      if (el === undefined || el === null) return;
      el.removeAttribute('data-anim');
      requestAnimationFrame(() => {
        el.setAttribute('data-anim', 'refused-tap');
      });
    });
    const off = setTimeout(() => {
      ring = false;
      buttonBox?.querySelector('button')?.removeAttribute('data-anim');
    }, 1200);
    return () => {
      clearTimeout(off);
      ring = false;
    };
  });

  // Ordering open again: the button lights up with a pop.
  let seenResumed = 0;
  let pop = $state(false);
  $effect(() => {
    if (resumed === seenResumed) return;
    seenResumed = resumed;
    pop = true;
    const off = setTimeout(() => (pop = false), 400);
    return () => {
      clearTimeout(off);
    };
  });

  const preset = $derived(action.kind === 'go' && action.sub !== null ? ORDER.orderLater : ORDER.pay);
</script>

<div class="pay-area">
  <p class="pay-area__total">
    <span class="pay-area__total-label">{O.total} · {O.vatIncluded}</span>
    <RollingNumber value={euro(totalCents)} size="m" />
  </p>
  <LegalLines {event} />
  {#if failure !== null}
    <p class="pay-area__failure" role="alert">{failure}</p>
  {/if}
  {@render card?.()}
  {#if walletWanted && flow.stripeState === 'ready'}
    <div class="pay-area__wallet" hidden={action.kind !== 'wallet'} data-shown={walletKnown || undefined} data-testid="wallet">
      <div class="pay-area__wallet-slot" {@attach flow.attachWallet}></div>
    </div>
  {/if}
  {#if action.kind === 'wallet'}
    <div class="pay-area__by-card" data-shown={walletKnown || undefined}>
      <TextLink label={O.payByCard} onclick={() => { flow.openCard(); }} />
    </div>
  {:else}
    <div class="pay-area__button" data-pop={pop || undefined} bind:this={buttonBox} use:tick>
      <Button
        {...preset}
        label={action.label}
        sub={action.kind === 'go' ? action.sub : null}
        icon={action.kind === 'done' ? 'check' : null}
        disabled={action.kind === 'blocked'}
        busy={action.kind === 'busy'}
        ring={ring ? 'red' : null}
        data-done={action.kind === 'done' || undefined}
        data-testid="order-button"
        onclick={() => {
          if (action.kind === 'go' || action.kind === 'reload') onorder();
        }}
      />
    </div>
  {/if}
  {#if letGo}
    <div class="pay-area__let-go">
      <TextLink label={O.letItGo} color="red" onclick={onletgo} />
    </div>
  {/if}
</div>

<style>
  @layer app {
    .pay-area {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
    }

    /* As the Cistella's sticky footer it never takes more than about half the screen: the rest scrolls inside it. On an
       order's page (PayOrder) it's part of the page, which scrolls as a whole: capped there, it scrolled inside itself
       and cut the pay button's edge. */
    :global(.sheet__footer) .pay-area {
      max-block-size: 45dvh;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .pay-area__total {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-3);
      margin: 0;
      font-weight: 900;
    }

    .pay-area__total-label {
      font-size: 1rem;
      text-wrap: balance;
    }

    .pay-area__failure {
      margin: 0;
      color: var(--color-danger-on-night);
      font-weight: 800;
      font-size: 0.9375rem;
      text-wrap: pretty;
    }

    /* wallet-in: the wallet's button keeps its 48 px (and 8 px of clear space) while Stripe decides, hidden; then it
       fades in and rises 4 px, and «Paga amb targeta» follows 60 ms later. */
    .pay-area__wallet {
      min-block-size: 48px;
      padding-block: 8px;
      visibility: hidden;
      opacity: 0;

      &[data-shown] {
        visibility: visible;
        opacity: 1;
      }
    }

    .pay-area__by-card {
      justify-self: center;
      opacity: 0;

      &[data-shown] {
        opacity: 1;
      }
    }

    .pay-area__button :global(.button) {
      inline-size: 100%;
    }

    .pay-area__let-go {
      justify-self: center;
    }

    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) .pay-area__wallet[data-shown] {
        animation: pay-area-rise 200ms var(--ease-out) backwards;
      }

      :global(.player[data-motion='full']) .pay-area__by-card[data-shown] {
        animation: pay-area-rise 200ms var(--ease-out) 60ms backwards;
      }

      /* pay-button's done face: a white ✓ stamps on (2 → 1 from −12°) as the label turns to «Pagada». */
      :global(.player[data-motion='full']) .pay-area__button :global([data-done] .button__icon) {
        animation: pay-area-check 300ms var(--ease-bounce);
      }

      /* ordering-resumed: the button lights up with a pop. */
      :global(.player[data-motion='full']) .pay-area__button[data-pop] {
        animation: pay-area-pop 240ms var(--ease-bounce);
      }
    }

    /* Reduced motion: the wallet and the ✓ fade in. */
    @media (prefers-reduced-motion: reduce) {
      .pay-area__wallet[data-shown],
      .pay-area__by-card[data-shown] {
        transition: opacity 160ms;
      }
    }

    @keyframes pay-area-rise {
      from {
        opacity: 0;
        translate: 0 4px;
      }
    }

    @keyframes pay-area-check {
      from {
        scale: 2;
        rotate: -12deg;
        opacity: 0;
      }
    }

    @keyframes pay-area-pop {
      from {
        scale: 1.06;
      }
    }
  }
</style>
