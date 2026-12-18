<script lang="ts">
  // «Amb què pagaràs?» («Opcional»; 18 Dec, comandes 142fbdc, both apps; UX.md § 4.5, § 4.7;
  // logic/handover-payment.ts): in «Efectiu»'s panel, in the Cistella and on a cash order's page until it's paid. The
  // drawing is the button, with no tile round it (D632, comandes c10bae0; the user, 18 Dec): the notes (5, 10, 20, 50 €)
  // as 2:1 rounded rectangles in the ECB's colours (grey, red, blue, orange), symmetric: a lighter bar down each side
  // and the value in the middle in white («20» large, «€» smaller; comandes 585b144); the coins (0,50, 1, 2 €) as 52 px
  // circles, gold and silver as each euro coin is, the value as the coin says it in dark ink («2» over «€», «50» over
  // «cent», never «0,50»). Plain shapes, never a picture of a real note (Decision ECB/2013/10). Then «Ho tinc
  // just». A tap adds one: «×2» on a badge at its top right, a small «−» at its top left takes one back (a 44 px
  // target), and the drawing wears the gold ring. One line under them: why it's asked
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
  {@const note = isNote(piece)}
  <div class="cash-picker__slot" data-kind={note ? 'note' : 'coin'} data-piece={piece} data-count={n > 0 ? n : undefined}>
    <button
      type="button"
      class="cash-picker__piece"
      aria-label={O.cashAdd(amount, n)}
      data-touch="tab"
      onclick={() => {
        add(piece);
      }}
    >
      <span class="cash-picker__art" aria-hidden="true">
        {#if note}<span class="cash-picker__value">{String(piece / 100)}</span><span class="cash-picker__euro">€</span>{:else}<!-- As the coin says it: «2» over «€», «50» over «cent», never «0,50». --><span class="cash-picker__value">{String(piece >= 100 ? piece / 100 : piece)}</span><span class="cash-picker__unit">{piece >= 100 ? '€' : 'cent'}</span>{/if}
      </span>
    </button>
    {#if n > 0}
      <span class="cash-picker__count" aria-hidden="true">×{n}</span>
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
      padding-top: var(--space-3);
    }

    /* The notes in one row of four, the coins beside «Ho tinc just». */
    .cash-picker__row {
      display: grid;
      gap: var(--space-3);
      align-items: center;
    }

    .cash-picker__row--notes {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    /* Room for the coins' badges, which sit over their top edge. */
    .cash-picker__row--coins {
      grid-template-columns: repeat(3, auto) minmax(0, 1fr);
      margin-block-start: var(--space-1);
    }

    .cash-picker__slot {
      position: relative;
      display: grid;
      justify-items: center;
    }

    /* The drawing is the button: no tile round it. */
    .cash-picker__piece {
      display: grid;
      place-items: center;
      inline-size: 100%;
      min-block-size: 44px;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }

    .cash-picker__piece:focus-visible {
      outline: none;
    }

    .cash-picker__piece:focus-visible .cash-picker__art {
      outline: 3px solid var(--color-focus);
      outline-offset: 3px;
    }

    .cash-picker__art {
      position: relative;
      display: flex;
      align-items: center;
      overflow: hidden;
      box-shadow: 0 2px 0 rgb(10 14 38 / 0.45);
      font-weight: 900;
      white-space: nowrap;
    }

    /* Some of it said: the gold ring. */
    .cash-picker__slot[data-count] .cash-picker__art {
      outline: 2.5px solid var(--color-gold);
      outline-offset: 2px;
    }

    /* A note, symmetric (comandes 585b144): its colour, a lighter bar down each side, its value in the middle in white. */
    .cash-picker__slot[data-kind='note'] .cash-picker__art {
      justify-content: center;
      gap: 1px;
      inline-size: 100%;
      max-inline-size: 5.5rem;
      aspect-ratio: 2 / 1;
      box-sizing: border-box;
      border-radius: 6px;
      background: var(--note);
      color: #fff;
    }

    .cash-picker__slot[data-kind='note'] .cash-picker__art::before,
    .cash-picker__slot[data-kind='note'] .cash-picker__art::after {
      content: '';
      position: absolute;
      inset-block: 4px;
      inline-size: 11%;
      border-radius: 3px;
      background: rgb(255 255 255 / 0.28);
    }

    .cash-picker__slot[data-kind='note'] .cash-picker__art::before {
      inset-inline-start: 5px;
    }

    .cash-picker__slot[data-kind='note'] .cash-picker__art::after {
      inset-inline-end: 5px;
    }

    .cash-picker__value {
      position: relative;
      font-size: 1.375rem;
      line-height: 1;
    }

    .cash-picker__euro {
      position: relative;
      font-size: 0.875rem;
    }

    .cash-picker__unit {
      font-size: 0.6875rem;
      font-weight: 800;
      line-height: 1;
    }

    /* The ECB's colours, the same whatever the theme. */
    [data-piece='500'] {
      --note: #6e7681;
    }

    [data-piece='1000'] {
      --note: #c8424f;
    }

    [data-piece='2000'] {
      --note: #2e66b8;
    }

    [data-piece='5000'] {
      --note: #d2691a;
    }

    /* A coin: round, gold and silver as each euro coin is, its value in dark ink. */
    .cash-picker__slot[data-kind='coin'] .cash-picker__art {
      flex-direction: column;
      justify-content: center;
      inline-size: 52px;
      block-size: 52px;
      border-radius: 50%;
      box-shadow:
        0 2px 0 rgb(10 14 38 / 0.45),
        inset 0 -2px 0 rgb(59 45 11 / 0.18);
      color: #3b2d0b;
      line-height: 1;
    }

    [data-piece='200'] .cash-picker__art {
      background: radial-gradient(circle, #e0b64a 0 55%, #c9ccd3 57% 100%);
    }

    [data-piece='100'] .cash-picker__art {
      background: radial-gradient(circle, #c9ccd3 0 55%, #e0b64a 57% 100%);
    }

    [data-piece='50'] .cash-picker__art {
      background: radial-gradient(circle, #e0b64a 0 78%, color-mix(in srgb, #e0b64a 80%, #3b2d0b) 80% 84%, #e0b64a 86% 100%);
    }

    /* «Ho tinc just»: a chip-sized piece, gold when said. */
    .cash-picker__exact {
      display: grid;
      justify-self: end;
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
      padding-inline: var(--space-3);
      --ds-edge-color: var(--color-navy-edge);
      background: var(--color-panel-raised);
      color: var(--color-snow);
      font-family: var(--font-body);
      font-size: 0.875rem;
      font-weight: 900;
      white-space: nowrap;
      transition: background-color 120ms var(--ease-out), color 120ms var(--ease-out);
    }

    .cash-picker__exact[aria-pressed='true'] > .cash-picker__face {
      --ds-edge-color: var(--color-gold-edge);
      background: var(--color-gold);
      color: var(--color-ink);
    }

    /* «×2»: a gold badge at the piece's top right. */
    .cash-picker__count {
      position: absolute;
      inset-block-start: -0.5rem;
      inset-inline-end: -0.25rem;
      padding: 0.125rem 0.4375rem;
      border-radius: 999px;
      background: var(--color-gold);
      color: var(--color-ink);
      font-size: 0.75rem;
      font-weight: 900;
      line-height: 1.2;
      pointer-events: none;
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

    /* «−»: a small round button at the piece's top left, still a 44 px target round it. */
    .cash-picker__less {
      position: absolute;
      inset-block-start: -0.625rem;
      inset-inline-start: -0.25rem;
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
