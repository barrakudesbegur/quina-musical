<script lang="ts">
  // «Com pagues?»'s pay-now options (UX.md § 4.5, § 7.1), drawn inside the caller's RadioCardGroup: Apple Pay and
  // Google Pay, each only where its element said it works on this phone, with the brand's own mark and name (Apple:
  // "If any other payment option description includes an icon or logo, you must use the Apple Pay mark graphic";
  // Google: "Use only the Google Pay mark that's provided"), then «Targeta». While a wallet hasn't answered, a still
  // card keeps its place, so nothing jumps when it comes (`method-in`). Under the card minimum the wallets don't show
  // (Apple: "Don't … make it appear unavailable") and «Targeta» says why it can't be picked.
  import type { TransitionConfig } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import RadioCard from '../../../../packages/ui/components/RadioCard.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import { methodLabel, offeredMethods, walletPending, type PayMethod, type WalletAvailability } from '../logic/pay-method.ts';
  import { O } from '../strings.ts';

  interface Props {
    wallets: WalletAvailability;
    /** The method shown picked, while paying now is the choice (null: «En rebre-ho» is, or the wallets are still answering). */
    picked: PayMethod | null;
    /** Paying now is under the card minimum: «Targeta» disabled with this reason, and no wallet shown. */
    minimumNote: string | null;
    onpick: (method: PayMethod) => void;
  }

  let { wallets, picked, minimumNote, onpick }: Props = $props();

  const LOGOS = {
    applePay: { src: new URL('../assets/apple-pay-mark.svg', import.meta.url).href, width: 165.52, height: 105.97 },
    googlePay: { src: new URL('../assets/google-pay-mark.svg', import.meta.url).href, width: 752, height: 400 },
  } as const;

  const methods = $derived(minimumNote === null ? offeredMethods(wallets) : (['card'] as const));
  const waiting = $derived(minimumNote === null && walletPending(wallets));

  /** method-in: a wallet's card fades in and rises 4 px where the still card was. */
  function cardIn(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 0 };
    return { duration: 200, easing: cubicOut, css: (t, u) => `opacity: ${t.toFixed(3)}; translate: 0 ${(4 * u).toFixed(1)}px` };
  }

  /** …and the still card, when no wallet came, folds away (its height to nothing). */
  function waitOut(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 0 };
    const height = node.getBoundingClientRect().height;
    return { duration: 200, easing: cubicOut, css: (t) => `opacity: ${t.toFixed(3)}; block-size: ${(height * t).toFixed(1)}px; overflow: clip` };
  }
</script>

{#if waiting}
  <div class="pay-methods__wait" aria-hidden="true" data-testid="pay-method-wait" out:waitOut></div>
{/if}
{#each methods as method (method)}
  <div class="pay-methods__card" in:cardIn data-testid="pay-method-{method}">
    <RadioCard
      icon={method === 'card' ? 'card-pay' : null}
      logo={method === 'card' ? null : LOGOS[method]}
      label={methodLabel(method)}
      sub={O.payNowSub}
      disabled={method === 'card' && minimumNote !== null}
      note={method === 'card' ? minimumNote : null}
      checked={picked === method}
      onchange={() => {
        onpick(method);
      }}
    />
  </div>
{/each}

<style>
  @layer app {
    .pay-methods__card {
      display: grid;
    }

    /* A still card the size of a RadioCard (its 4 rem and its edge), no shimmer: the drum owns motion. */
    .pay-methods__wait {
      min-block-size: calc(4rem + 5px);
      border: var(--line-width) dashed var(--color-divider);
      border-radius: var(--radius-lg);
    }
  }
</style>
