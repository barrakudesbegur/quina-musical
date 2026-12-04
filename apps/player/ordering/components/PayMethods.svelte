<script lang="ts">
  // «Com pagues?» (UX.md § 4.5, § 7.1): one slim row of picture cards (4 Dec, the user: "the com pagues options feel
  // too fat/big. can we use a more elegant UI?"): Apple Pay and Google Pay, each only once its element said it works
  // on this phone, with the brand's own mark as its only visible name (Apple: "If any other payment option description
  // includes an icon or logo, you must use the Apple Pay mark graphic"; Google: "Use only the Google Pay mark that's
  // provided"), then «Targeta» and «En rebre-ho» with their line icons, as Stripe's own Payment Element lays its
  // methods out in tabs. Only the methods known to work are drawn: a wallet that doesn't work here leaves no trace (the
  // user, 4 Dec: "the user should nt event know it is an option if he doesnt get it"). The row is drawn once, when every
  // wallet has answered (`method-in`): until then it holds its place, its known cards there but unseen, so no card
  // pushes in later and the page below never moves (5 s at most: then it shows what it knows, and a late wallet still
  // joins). Under the card minimum the wallets don't show (Apple: "Don't … make it
  // appear unavailable") and «Targeta» is disabled. One quiet line under the row says what the pick or a disabled card
  // needs saying («Pagues en efectiu o amb targeta quan t'ho donin.», «Ja en tens una per pagar»).
  import ChoiceCards, { type ChoiceCard } from '../../../../packages/ui/components/ChoiceCards.svelte';
  import { methodLabel, offeredMethods, type PayChoice, type PayMethod, type WalletAvailability } from '../logic/pay-method.ts';
  import { WALLET_WAIT_MS } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    wallets: WalletAvailability;
    /** Every wallet has answered, or none can (logic/pay-method.ts `walletsSettled`): the row can be drawn. */
    settled: boolean;
    /** The card shown picked (null: none yet: the wallets still answering). */
    picked: PayChoice | null;
    /** Paying now is under the card minimum: «Targeta» disabled with this reason, and no wallet shown. */
    minimumNote: string | null;
    /** «En rebre-ho»: offered (`note`: why it can't be picked now, or null), or null: not offered. */
    later: { readonly note: string | null } | null;
    /** The pay-now methods are offered (card payments on). */
    now: boolean;
    labelledby: string;
    onpick: (choice: PayChoice) => void;
  }

  let { wallets, settled, picked, minimumNote, later, now, labelledby, onpick }: Props = $props();

  const LOGOS = {
    applePay: { src: new URL('../assets/apple-pay-mark.svg', import.meta.url).href, width: 165.52, height: 105.97 },
    googlePay: { src: new URL('../assets/google-pay-mark.svg', import.meta.url).href, width: 752, height: 400 },
  } as const;

  const uid = $props.id();
  /** The pay-now methods drawn: the wallets that said yes, then the card (only the card under the minimum). */
  const methods = $derived<readonly PayMethod[]>(!now ? [] : minimumNote === null ? offeredMethods(wallets) : ['card']);

  function cardOf(method: PayMethod): ChoiceCard<PayChoice> {
    switch (method) {
      case 'applePay':
      case 'googlePay':
        return { id: method, label: methodLabel(method), labelHidden: true, picture: { kind: 'logo', ...LOGOS[method] } };
      case 'card':
        return { id: 'card', label: methodLabel('card'), picture: { kind: 'icon', icon: 'card-pay' }, disabled: minimumNote !== null };
      default:
        return method satisfies never;
    }
  }

  const options = $derived.by((): ChoiceCard<PayChoice>[] => {
    const cards = methods.map(cardOf);
    if (later !== null) cards.push({ id: 'later', label: O.payLater, picture: { kind: 'icon', icon: 'banknote-coin' }, disabled: later.note !== null });
    return cards;
  });

  // The row waits for the wallets only while they could show (paying now, over the minimum), and never longer than the
  // flow waits for an element that doesn't answer.
  let waitedOut = $state(false);
  const waiting = $derived(now && minimumNote === null && !settled);
  $effect(() => {
    if (!waiting) return;
    const off = setTimeout(() => (waitedOut = true), WALLET_WAIT_MS);
    return () => {
      clearTimeout(off);
    };
  });
  const held = $derived(waiting && !waitedOut);

  /** The quiet line under the row: a disabled card's reason first, else what the pick means. */
  const caption = $derived(minimumNote ?? later?.note ?? (picked === 'later' ? O.payLaterSub : null));
</script>

<div class="pay-methods" data-testid="pay-methods" data-held={held || undefined} aria-busy={held || undefined} inert={held}>
  <ChoiceCards
    {options}
    value={picked === null ? [] : [picked]}
    layout="row"
    {labelledby}
    describedby={caption === null ? undefined : `${uid}-caption`}
    onchange={(ids: PayChoice[]) => {
      const choice = ids.at(-1);
      if (choice !== undefined) onpick(choice);
    }}
  />
  {#if caption !== null}
    <p class="pay-methods__caption" id="{uid}-caption" data-note={(minimumNote ?? later?.note ?? null) !== null || undefined} data-testid="pay-methods-caption">{caption}</p>
  {/if}
</div>

<style>
  @layer app {
    .pay-methods {
      display: grid;
      gap: var(--space-2);
    }

    /* method-in: held, the row keeps its place unseen; drawn, it comes in at once (a fade in full motion). */
    .pay-methods[data-held] {
      visibility: hidden;
    }

    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) .pay-methods:not([data-held]) {
        animation: pay-methods-in 160ms var(--ease-out);
      }
    }

    @keyframes pay-methods-in {
      from {
        opacity: 0;
      }
    }

    /* The marks keep their own colours; on the picked gold they still read (both marks are outlined, made for any
       ground). */
    .pay-methods :global(.choice-cards__logo) {
      height: 1.625rem;
    }

    .pay-methods__caption {
      margin: 0;
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 800;
      text-wrap: pretty;
    }

    .pay-methods__caption[data-note] {
      color: var(--color-danger-on-night);
    }
  }
</style>
