<script lang="ts">
  // «Amb què pagaràs?» («opcional»; 18 Dec, comandes 142fbdc, both apps; UX.md § 4.5, § 4.7;
  // logic/handover-payment.ts): in «Efectiu»'s panel, in the Cistella and on a cash order's page until it's paid.
  // comandes's structure (D632) in our look (D635, the user's pick C, 18 Dec): the notes (5, 10, 20, 50 €) and the coins
  // (0,50, 1, 2 €) are MoneyTokens, drawn in the game's illustration look with the palette's fills (grey, red, cyan,
  // orange; the coins gold, and silver and gold as each euro coin is), the figure large with its unit small on its
  // right («20 €», «2 €», «50 c»; never «0,50»; the user: "make the number bigger, and the euro symbol can be on the
  // right small like in the bills"). Plain shapes, never a picture of a real note (Decision ECB/2013/10). A tap adds
  // one: a copy peeks out behind it, «×2» on a paper badge at its top right, a «−» at its top left takes one back.
  // «Ho tinc just» is a toggle button at the coins' end (comandes's BillsPicker; on: gold with the panning stripes). One
  // line under them, no icon: why it's asked («Així et portem el canvi.»), then the change: «Portes 40 €: et tornem
  // 7,50 €», «Just, sense canvi», «Falten 2,50 €» (in the warning colour). Nothing is picked first; empty is fine. Only
  // the total goes (`cashCents`); the order page saves it 700 ms after the last tap (`onchange` gives every change at
  // once, the caller decides when to send):
  // <CashPicker amountCents={1250} count={…} onchange={(count) => …} />
  import Button from '../../../../packages/ui/components/Button.svelte';
  import MoneyToken from '../../../../packages/ui/components/MoneyToken.svelte';
  import { haptic, tick } from '../haptics.ts';
  import { addPiece, CASH_PIECES, cashAmount, cashLine, isNote, removePiece, toggleExact, type CashCount, type CashPiece } from '../logic/handover-payment.ts';
  import { O } from '../strings.ts';

  interface Props {
    /** What's owed: the line's change and «Ho tinc just». */
    amountCents: number;
    count: CashCount;
    onchange: (count: CashCount) => void;
  }

  let { amountCents, count, onchange }: Props = $props();
  const uid = $props.id();
  const line = $derived(cashLine(count, amountCents));
  /** Too little: the line in the warning colour. */
  const short = $derived(line?.startsWith('Falten') === true);
  const notes = CASH_PIECES.filter((piece) => isNote(piece));
  const coins = CASH_PIECES.filter((piece) => !isNote(piece));

  /** Each piece's fill (MoneyToken `color`, `rim`): the ECB's colours only as the reference. */
  const LOOK: Record<CashPiece, { color: 'grey' | 'red' | 'cyan' | 'orange' | 'gold' | 'silver'; rim: 'gold' | 'silver' | null }> = {
    500: { color: 'grey', rim: null },
    1000: { color: 'red', rim: null },
    2000: { color: 'cyan', rim: null },
    5000: { color: 'orange', rim: null },
    50: { color: 'gold', rim: null },
    100: { color: 'silver', rim: 'gold' },
    200: { color: 'gold', rim: 'silver' },
  };

  function add(piece: CashPiece): void {
    haptic('pick');
    onchange(addPiece(count, piece));
  }

  function remove(piece: CashPiece): void {
    haptic('step');
    onchange(removePiece(count, piece));
  }

  function exact(): void {
    haptic('pick');
    onchange(toggleExact(count));
  }
</script>

{#snippet token(piece: CashPiece)}
  {@const n = count.exact ? 0 : (count.counts[piece] ?? 0)}
  {@const amount = cashAmount(piece)}
  {@const note = isNote(piece)}
  <div class="cash-picker__slot" data-kind={note ? 'note' : 'coin'} data-piece={piece}>
    <MoneyToken
      shape={note ? 'note' : 'coin'}
      color={LOOK[piece].color}
      rim={LOOK[piece].rim}
      value={String(piece >= 100 ? piece / 100 : piece)}
      unit={piece >= 100 ? '€' : 'c'}
      count={n}
      label={O.cashAdd(amount, n)}
      removeLabel={O.cashRemove(amount)}
      onadd={() => { add(piece); }}
      onremove={() => { remove(piece); }}
    />
  </div>
{/snippet}

<section class="cash-picker" aria-labelledby="{uid}-title {uid}-tag" data-testid="cash-picker">
  <p class="cash-picker__title"><span id="{uid}-title">{O.cashTitle}</span><span class="cash-picker__tag" id="{uid}-tag">{` · ${O.cashOptional.toLowerCase()}`}</span></p>
  <div class="cash-picker__tiles" use:tick={'button'}>
    <div class="cash-picker__row cash-picker__row--notes">
      {#each notes as piece (piece)}{@render token(piece)}{/each}
    </div>
    <div class="cash-picker__row cash-picker__row--coins">
      {#each coins as piece (piece)}{@render token(piece)}{/each}
      <Button
        class="cash-picker__exact"
        color={count.exact ? 'gold' : 'navy'}
        size="xs"
        label={O.cashExact}
        pressed={count.exact}
        pattern="stripes"
        sound={count.exact ? 'switchOff' : 'switchOn'}
        onclick={exact}
        data-testid="cash-exact"
      />
    </div>
  </div>
  <p class="cash-picker__line" aria-live="polite" data-testid="cash-line" data-why={line === null || undefined} data-short={short || undefined}>{line ?? O.cashWhy}</p>
</section>

<style>
  @layer app {
    .cash-picker {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }

    .cash-picker__title {
      margin: 0;
      color: var(--color-text);
      font-size: var(--text-md);
      font-weight: 900;
      text-wrap: balance;
    }

    .cash-picker__tag {
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 800;
    }

    /* Room above each row for the badges and the «−» that hang over the tokens' top corners. */
    .cash-picker__tiles {
      display: grid;
      gap: var(--space-3);
      padding-top: var(--space-3);
    }

    .cash-picker__row--notes {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: var(--space-3);
    }

    /* The coins, then «Ho tinc just» at the row's end (under it when they don't fit). */
    .cash-picker__row--coins {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      padding-top: var(--space-2);
    }

    .cash-picker__row--coins > .cash-picker__slot {
      flex: none;
    }

    .cash-picker__row--coins :global(.cash-picker__exact) {
      inline-size: max-content;
      margin-inline-start: auto;
    }

    .cash-picker__line {
      min-block-size: 1.5em;
      margin: 0;
      color: var(--color-text);
      font-size: var(--text-sm);
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      text-align: center;
      text-wrap: balance;
    }

    .cash-picker__line[data-why] {
      color: var(--color-text-muted);
      font-weight: 700;
    }

    /* Too little: the warning colour. */
    .cash-picker__line[data-short] {
      color: var(--color-orange);
    }
  }
</style>
