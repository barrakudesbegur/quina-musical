<script lang="ts">
  // «Com pagues?» (UX.md § 4.5, § 7.1): one slim row of picture cards (4 Dec, the user: "the com pagues options feel
  // too fat/big. can we use a more elegant UI?"): Apple Pay and Google Pay, each only where its element said it works
  // on this phone, with the brand's own mark as its only visible name (Apple: "If any other payment option description
  // includes an icon or logo, you must use the Apple Pay mark graphic"; Google: "Use only the Google Pay mark that's
  // provided"), then «Targeta» and «En rebre-ho» with their line icons, as Stripe's own Payment Element lays its
  // methods out in tabs. While a wallet hasn't answered, a still dashed card keeps its place, so nothing jumps when it
  // comes (`method-in`). Under the card minimum the wallets don't show (Apple: "Don't … make it appear unavailable")
  // and «Targeta» is disabled. One quiet line under the row says what the pick or a disabled card needs saying
  // («Pagues en efectiu o amb targeta quan t'ho donin.», «Ja en tens una per pagar»), and when no wallet shows,
  // «Per què no surt Apple Pay ni Google Pay?» opens the why, with what Stripe said on this phone (D22).
  import ChoiceCards, { type ChoiceCard } from '../../../../packages/ui/components/ChoiceCards.svelte';
  import {
    methodLabel,
    offeredMethods,
    walletsSaid,
    walletPending,
    WALLET_KINDS,
    type PayChoice,
    type PayMethod,
    type WalletAnswers,
    type WalletAvailability,
  } from '../logic/pay-method.ts';
  import { O } from '../strings.ts';

  interface Props {
    wallets: WalletAvailability;
    answers: WalletAnswers;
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

  let { wallets, answers, picked, minimumNote, later, now, labelledby, onpick }: Props = $props();

  const LOGOS = {
    applePay: { src: new URL('../assets/apple-pay-mark.svg', import.meta.url).href, width: 165.52, height: 105.97 },
    googlePay: { src: new URL('../assets/google-pay-mark.svg', import.meta.url).href, width: 752, height: 400 },
  } as const;

  const uid = $props.id();
  const waiting = $derived(now && minimumNote === null && walletPending(wallets));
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
    const cards: ChoiceCard<PayChoice>[] = [];
    // The wallets in their order, a still card for one still answering.
    for (const kind of WALLET_KINDS) {
      if (waiting && wallets[kind] === 'unknown') cards.push({ id: kind, label: methodLabel(kind), pending: true });
      else if (methods.includes(kind)) cards.push(cardOf(kind));
    }
    if (methods.includes('card')) cards.push(cardOf('card'));
    if (later !== null) cards.push({ id: 'later', label: O.payLater, picture: { kind: 'icon', icon: 'banknote-coin' }, disabled: later.note !== null });
    return cards;
  });

  /** The quiet line under the row: a disabled card's reason first, else what the pick means. */
  const caption = $derived(minimumNote ?? later?.note ?? (picked === 'later' ? O.payLaterSub : null));
  /** No wallet here (both answered no, card payments on): the why, with what Stripe said. */
  const said = $derived(now && minimumNote === null && wallets.applePay === 'no' && wallets.googlePay === 'no' ? walletsSaid(answers) : null);
</script>

<div class="pay-methods" data-testid="pay-methods">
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
  {#if said !== null}
    <details class="pay-methods__why" data-testid="pay-why">
      <summary data-touch="small">{O.payWhy}</summary>
      <p>{O.payWhyText}</p>
      <p class="pay-methods__said">{said}</p>
    </details>
  {/if}
</div>

<style>
  @layer app {
    .pay-methods {
      display: grid;
      gap: var(--space-2);
    }

    /* The marks keep their own colours; on the picked gold they still read (Apple's and Google's marks are
       black-bordered, made for any ground). */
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

    .pay-methods__why {
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 700;
      line-height: 1.4;
    }

    .pay-methods__why summary {
      cursor: pointer;
      font-weight: 800;
      text-decoration: underline;
      text-decoration-thickness: 0.1em;
      text-underline-offset: 0.18em;
    }

    .pay-methods__why summary:focus-visible {
      outline: 3px solid var(--color-focus);
      outline-offset: var(--ring-gap);
      border-radius: var(--radius-sm);
    }

    /* Its press: the words dip 2 px, as a TextLink's. */
    @media (prefers-reduced-motion: no-preference) {
      .pay-methods__why summary:active {
        translate: 0 2px;
      }
    }

    .pay-methods__why p {
      margin: var(--space-1) 0 0;
      text-wrap: pretty;
    }

    .pay-methods__said {
      font-variant-numeric: tabular-nums;
    }
  }
</style>
