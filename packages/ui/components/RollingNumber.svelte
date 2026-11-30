<!--
  E7 · RollingNumber: a number, or any short text of digits and symbols («14,00 €», «3»), whose changed characters roll
  like an odometer (apps/player/ordering/COMPONENTS.md; ANIMATIONS.md › Ordering `total-tick`). Props say what it
  draws: `value` (the text, already formatted by the app), `direction` ('auto': up when the number grows, down when it
  shrinks; or forced), `font` ('display': Londrina; 'body': Nunito with tabular figures), `size` (s | m | l). The text is
  real and read whole (a visually hidden copy); the rolling columns are aria-hidden. A width change (one digit more)
  applies at once; only the characters roll, the changed ones right to left, 30 ms apart. Colour, outline and drop
  come from the context (a Button's label look, a line's plain text). Reduced motion: the text changes at once.
-->
<script lang="ts">
  import { rollColumns, type RollColumn, type RollDirection } from './rolling-number.ts';
  import './rolling-number.css';

  interface Props {
    value: string;
    direction?: RollDirection;
    font?: 'display' | 'body';
    size?: 's' | 'm' | 'l';
    class?: string;
  }

  let { value, direction = 'auto', font = 'display', size = 'm', class: className = '' }: Props = $props();

  // The columns showing now: each new value rolls from them (rolling-number.ts); the first shows still.
  let shown: RollColumn[] | null = null;
  const columns = $derived.by(() => {
    shown = rollColumns(shown, value, direction);
    return shown;
  });
</script>

<span class="rolling-number {className}" data-font={font} data-size={size} data-anim="total-tick">
  <span class="visually-hidden">{value}</span>
  <span class="rolling-number__columns" aria-hidden="true">
    {#each columns as column (column.key)}
      <span class="rolling-number__col" data-roll={column.from === null ? undefined : column.dir === 1 ? 'up' : 'down'} style:--roll-order={column.order}>
        {#key column.seq}
          <span class="rolling-number__face">{column.char}</span>
          {#if column.from !== null}<span class="rolling-number__face rolling-number__face--old">{column.from}</span>{/if}
        {/key}
      </span>
    {/each}
  </span>
</span>
