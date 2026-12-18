<script lang="ts">
  // «Amb què pagaràs?» («Opcional»; 18 Dec, comandes 142fbdc, both apps; UX.md § 4.5, § 4.7;
  // logic/handover-payment.ts): in «Efectiu»'s panel, in the Cistella and on a cash order's page until it's paid. One
  // tile per note (5, 10, 20, 50 €, long) and per coin (0,50, 1, 2 €, round), then «Ho tinc just»: a tap adds one, «×2»
  // inside the tile; a small «−» on its corner takes one back (a 44 px target). One line under them: why it's asked
  // («Així et portem el canvi.»), then the change: «Portes 40 €: et tornem 7,50 €», «Just, sense canvi», «Falten 2,50 €»
  // (in the warning colour). Nothing is picked first; empty is fine. Only the total goes (`cashCents`); the order page
  // saves it 700 ms after the last tap (`onchange` gives every change at once, the caller decides when to send):
  // <CashPicker amountCents={1250} count={…} onchange={(count) => …} />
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

{#snippet tile(piece: CashPiece)}
  {@const n = count.exact ? 0 : (count.counts[piece] ?? 0)}
  {@const amount = cashAmount(piece)}
  <div class="cash-picker__slot" data-kind={isNote(piece) ? 'note' : 'coin'} data-piece={piece}>
    <button
      type="button"
      class="cash-picker__tile ds-pushable"
      aria-label={O.cashAdd(amount, n)}
      data-touch="tab"
      data-count={n > 0 ? n : undefined}
      onclick={() => {
        add(piece);
      }}
    >
      <span class="cash-picker__face ds-piece">{amount}{#if n > 0}<span class="cash-picker__count" aria-hidden="true">×{n}</span>{/if}</span>
    </button>
    {#if n > 0}
      <button
        type="button"
        class="cash-picker__less"
        aria-label={O.cashRemove(amount)}
        data-touch="tab"
        onclick={() => {
          remove(piece);
        }}>−</button
      >
    {/if}
  </div>
{/snippet}

<section class="cash-picker" aria-labelledby="{uid}-title {uid}-tag" data-testid="cash-picker">
  <p class="cash-picker__title"><span id="{uid}-title">{O.cashTitle}</span> <span class="cash-picker__tag" id="{uid}-tag">{O.cashOptional}</span></p>
  <div class="cash-picker__tiles" use:tick={'button'}>
    <div class="cash-picker__row cash-picker__row--notes">
      {#each notes as piece (piece)}{@render tile(piece)}{/each}
    </div>
    <div class="cash-picker__row cash-picker__row--coins">
      {#each coins as piece (piece)}{@render tile(piece)}{/each}
      <button type="button" class="cash-picker__exact ds-pushable" aria-pressed={count.exact} data-touch="tab" data-testid="cash-exact" onclick={exact}>
        <span class="cash-picker__face ds-piece">{O.cashExact}</span>
      </button>
    </div>
  </div>
  <p class="cash-picker__line" aria-live="polite" data-testid="cash-line" data-why={line === null || undefined} data-short={short || undefined}>{line ?? O.cashWhy}</p>
</section>

<style>
  @layer app {
    .cash-picker {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      --ds-radius: var(--radius-md);
      --ds-border: var(--line-width);
      --ds-drop: 3px;
      --ds-edge: 4px;
      --ds-shine: 2px;
    }

    .cash-picker__tiles {
      display: grid;
      gap: var(--space-3);
      padding-top: var(--space-2);
    }

    /* The notes in one row of four, the coins round beside «Ho tinc just». */
    .cash-picker__row {
      display: grid;
      gap: var(--space-2);
      align-items: center;
    }

    .cash-picker__row--notes {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .cash-picker__row--coins {
      grid-template-columns: repeat(3, auto) minmax(0, 1fr);
    }

    .cash-picker__slot {
      position: relative;
      display: grid;
    }

    .cash-picker__tile,
    .cash-picker__exact {
      display: grid;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }

    .cash-picker__face {
      display: grid;
      place-items: center;
      min-height: 3rem;
      padding-inline: var(--space-1);
      --ds-edge-color: var(--color-navy-edge);
      background: var(--color-navy);
      color: var(--color-snow);
      font-family: var(--font-body);
      font-size: 1rem;
      font-weight: 900;
      white-space: nowrap;
      transition: background-color 120ms var(--ease-out), color 120ms var(--ease-out);
    }

    /* A coin: a round tile, as a coin. */
    .cash-picker__slot[data-kind='coin'] {
      --ds-radius: 50%;
    }

    .cash-picker__slot[data-kind='coin'] .cash-picker__face {
      inline-size: 3.25rem;
      block-size: 3.25rem;
      padding: 0;
      font-size: 0.875rem;
    }

    /* Some of it said: the DS's "chosen" gold, as a picked card. */
    .cash-picker__tile[data-count] > .cash-picker__face,
    .cash-picker__exact[aria-pressed='true'] > .cash-picker__face {
      --ds-edge-color: var(--color-gold-edge);
      background: var(--color-gold);
      color: var(--color-ink);
    }

    .cash-picker__exact {
      justify-self: end;
    }

    .cash-picker__exact > .cash-picker__face {
      padding-inline: var(--space-3);
      font-size: 0.875rem;
    }

    /* «×2» inside the tile, beside its value. */
    .cash-picker__count {
      margin-inline-start: 0.25em;
      font-size: 0.8125em;
      font-weight: 900;
    }

    .cash-picker__face:has(.cash-picker__count) {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .cash-picker__slot[data-kind='coin'] .cash-picker__face:has(.cash-picker__count) {
      flex-direction: column;
      line-height: 1.05;
    }

    .cash-picker__slot[data-kind='coin'] .cash-picker__count {
      margin: 0;
    }

    .cash-picker__title {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      color: var(--color-text);
      font-size: var(--text-sm);
      font-weight: 800;
    }

    .cash-picker__tag {
      padding: 0.125rem var(--space-2);
      border-radius: 999px;
      background: color-mix(in oklab, var(--color-snow) 16%, transparent);
      color: var(--color-text-muted);
      font-size: 0.75rem;
      font-weight: 800;
    }

    /* «−»: a small round button on the tile's lower corner, still a 44 px target round it. */
    .cash-picker__less {
      position: absolute;
      inset-block-end: -0.625rem;
      inset-inline-start: -0.5rem;
      display: grid;
      place-items: center;
      inline-size: 1.5rem;
      block-size: 1.5rem;
      min-inline-size: 0;
      min-block-size: 0;
      box-sizing: border-box;
      padding: 0;
      border: var(--line-width) solid var(--color-ink);
      border-radius: 50%;
      background: var(--color-snow);
      color: var(--color-ink);
      font: 900 1rem/1 var(--font-body);
      cursor: pointer;
    }

    .cash-picker__less::after {
      content: '';
      position: absolute;
      inset: -0.625rem;
    }

    .cash-picker__line {
      margin: var(--space-2) 0 0;
      min-block-size: 1.5em;
      padding-inline: var(--space-1);
      color: var(--color-text);
      font-size: var(--text-sm);
      font-weight: 800;
    }

    .cash-picker__line[data-why] {
      color: var(--color-text-muted);
      font-weight: 700;
    }

    /* Too little: the warning colour. */
    .cash-picker__line[data-short] {
      color: var(--color-orange, #ff8a00);
    }
  }
</style>
