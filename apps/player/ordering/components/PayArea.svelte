<script lang="ts">
  // The pay area (UX.md § 4.5's footer, § 7): only the action (4 Dec, the user: "on the bottom part we dont need to
  // show the total and info about us … the pay button already has the total amount": the total, the VAT and «Qui ven i
  // condicions» are the Cistella's, under the lines), the payment's failure when there is one, and «Deixa-ho estar» for
  // an order left unpaid. The action follows «Com pagues?»'s pick ("each method has its button"): Apple Pay's or Google
  // Pay's own button (each wallet's Express Checkout Element, both kept mounted in one place, one over the other, so
  // each can say whether it works here and a pick never reloads one) with the amount beside it (Stripe's button can't
  // carry our words: "make sure it always shows the amount"), or our order button, whose label always says the amount
  // («Demana i paga 7,50 €», «Demana · 2,50 €», «Torna-ho a provar · 3,00 €»; what's missing on its second line) but
  // once the order is on its way («Pagant», «Pagada»). In the Cistella it's the sheet's footer with the fade behind it
  // (`data-footer='fade'`: no strip, no scroll of its own); PayOrder holds it on an order's page. Its motion: `pay-swap`
  // (the buttons crossfade in place), `pay-button` (press, busy, ✓ done, the refused shake and red ring), `total-tick`
  // (the amount beside a wallet), `ordering-resumed`'s pop.
  import { untrack, type Snippet } from 'svelte';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import { touchPress } from '../../../../packages/ui/sounds/touch.ts';
  import { ORDER } from '../actions.ts';
  import { tick } from '../haptics.ts';
  import { failureText, type PayAction } from '../logic/checkout.ts';
  import { refuse } from './refuse.ts';
  import { WALLET_KINDS } from '../logic/pay-method.ts';
  import type { PayFlow } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    flow: PayFlow;
    action: PayAction;
    /** The wallets' elements are wanted (card payments on): mounted, hidden until picked, to say which work here. */
    walletsWanted: boolean;
    /** «Deixa-ho estar» shows (an order placed and left unpaid). */
    letGo: boolean;
    /** Bumped when ordering is open again: the button pops (`ordering-resumed`). */
    resumed: number;
    onorder: () => void;
    onletgo: () => void;
    /**
     * The order button can't be tapped because a choice above is missing (the Cistella's «Digues on ets»): a tap on it
     * shakes it (`refused-tap`) and calls this, so the page rings what's missing. Null: a disabled tap is the
     * delegate's as usual.
     */
    onmissing?: (() => void) | null;
    /** The card form, when the pay area holds it itself (an order's page). */
    card?: Snippet | undefined;
  }

  let { flow, action, walletsWanted, letGo, resumed, onorder, onletgo, onmissing = null, card }: Props = $props();

  let actionBox: HTMLDivElement | undefined = $state();
  let ring = $state(false);
  const failure = $derived(flow.stripeState === 'failed' ? O.payLoadFailed : flow.failure === null ? null : failureText(flow.failure));
  /** The wallet whose own button is the action now, or null: ours is. */
  const walletShown = $derived(action.kind === 'wallet' ? action.wallet : null);

  // A refusal or a failed payment: the button shown (ours, or the wallet's, which can't wear a ring) shakes once, ours
  // wears the red ring for 1.2 s, with the refused thud (`pay-button`'s refused face; the buzz is the flow's).
  let seenRefusals = 0;
  $effect(() => {
    const count = flow.refusals;
    if (count === seenRefusals) return;
    seenRefusals = count;
    untrack(() => {
      touchPress('refused');
      ring = true;
      const shown = actionBox?.querySelector(':scope > [data-shown]');
      const el = shown?.classList.contains('pay-area__wallet') === true ? shown : shown?.querySelector('button');
      if (el === undefined || el === null) return;
      el.removeAttribute('data-anim');
      requestAnimationFrame(() => {
        el.setAttribute('data-anim', 'refused-tap');
      });
    });
    const off = setTimeout(() => {
      ring = false;
      for (const el of actionBox?.querySelectorAll('[data-anim="refused-tap"]') ?? []) el.removeAttribute('data-anim');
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

<div class="pay-area" data-footer="fade">
  {#if failure !== null}
    <p class="pay-area__failure" role="alert">{failure}</p>
  {/if}
  {@render card?.()}
  <div class="pay-area__action" bind:this={actionBox}>
    {#if walletsWanted && flow.stripeState === 'ready'}
      {#each WALLET_KINDS as kind (kind)}
        <div class="pay-area__wallet" data-shown={walletShown === kind || undefined} inert={walletShown !== kind} data-testid="wallet-{kind}">
          <!-- The amount beside the wallet's own button, which can't say it (the user: "always shows the amount"). -->
          <span class="pay-area__amount" data-testid="wallet-amount" aria-hidden={walletShown !== kind || undefined}
            ><RollingNumber value={action.kind === 'wallet' ? action.amount : ''} size="m" /></span
          >
          <div class="pay-area__wallet-slot" {@attach flow.walletSlots[kind]}></div>
        </div>
      {/each}
    {/if}
    <div class="pay-area__button" data-shown={walletShown === null || undefined} inert={walletShown !== null} data-pop={pop || undefined} use:tick>
      <Button
        {...preset}
        label={action.kind === 'wallet' ? O.orderPay(action.amount) : action.label}
        sub={action.kind === 'go' || action.kind === 'blocked' ? action.sub : null}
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
      {#if action.kind === 'blocked' && onmissing !== null}
        <!-- A tap on the disabled button (which gets no click) is caught here to show what's missing; keyboards reach
             the missing choice itself. -->
        <div
          class="pay-area__catch"
          aria-hidden="true"
          data-testid="order-button-catch"
          onclick={(event) => {
            const button = event.currentTarget.parentElement?.querySelector('button');
            if (button) refuse(button);
            onmissing();
          }}
        ></div>
      {/if}
    </div>
  </div>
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

    .pay-area__failure {
      margin: 0;
      color: var(--color-danger-on-night);
      font-weight: 800;
      font-size: 0.9375rem;
      text-wrap: pretty;
    }

    /* pay-swap: the action's place holds every button, one over the other (the wallets' and ours), so the place keeps
       the tallest one's height and a new pick never moves the page; the picked one fades in, the others out. The
       wallets keep 8 px of clear space round their button (Google: "the minimum clear space of 8 dp on all sides";
       Apple: a tenth of its height). */
    .pay-area__action {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: center;
    }

    .pay-area__action > * {
      grid-area: 1 / 1;
      visibility: hidden;
      opacity: 0;
      transition:
        opacity 120ms var(--ease-in),
        visibility 0s linear 120ms;

      &[data-shown] {
        visibility: visible;
        opacity: 1;
        transition:
          opacity 160ms var(--ease-out) 60ms,
          visibility 0s;
      }
    }

    /* The amount, then the wallet's own button: one row, the button keeping its 8 px of clear space. */
    .pay-area__wallet {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: var(--space-3);
      padding-block: 8px;
    }

    .pay-area__amount {
      color: var(--color-snow);
      font-family: var(--font-display);
      font-size: 1.5rem;
      font-weight: var(--font-weight-strong);
      text-transform: uppercase;
      -webkit-text-stroke: var(--title-stroke-sm, 4px) var(--color-ink);
      paint-order: stroke fill;
      text-shadow: var(--title-drop-sm, 0 3px 0 var(--color-ink));
    }

    .pay-area__button {
      position: relative;
    }

    .pay-area__button :global(.button) {
      inline-size: 100%;
    }

    .pay-area__catch {
      position: absolute;
      inset: 0;
      z-index: 2;
      cursor: not-allowed;
    }

    .pay-area__let-go {
      justify-self: center;
    }

    @media (prefers-reduced-motion: no-preference) {
      /* pay-swap: the button coming in also rises 4 px. */
      :global(.player[data-motion='full']) .pay-area__action > [data-shown] {
        animation: pay-area-rise 160ms var(--ease-out) 60ms backwards;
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

    /* Reduced motion (or the player's motion off): the crossfade stays (opacity only, no travel); the rise is only
       in full motion, above. */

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
