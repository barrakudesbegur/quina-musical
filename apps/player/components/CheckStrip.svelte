<script lang="ts">
  // The Check's ribbon (ANIMATIONS.md `check`; D315, D316, D334, D340): one generic ribbon, the same on every phone,
  // under the drum and never over it. AraHome places it in the drum's box, so it rides with the drum's collapse and
  // sticks under the strip. Plain words on the left, the card's number on the right: «Comprovant», then «Línia
  // incorrecta!» (red), «Línia correcta!», «Quina correcta!» or «Tenim desgraciat!» (green); how long each stays is
  // logic/ribbon.ts's. Its face lines up with the boxes above and below it; the tails hang outside them (player.css).
  import type { PlayerApp } from '../model.svelte.ts';
  import { S } from '../strings.ts';

  let { app, el = $bindable() }: { app: PlayerApp; el?: HTMLElement } = $props();
  const ribbon = $derived(app.ribbon);
  const words = $derived(
    !ribbon ? '' : ribbon.result === 'pending' ? S.checking : ribbon.result === 'valid' ? S.checkValid[ribbon.kind] : S.checkInvalid[ribbon.kind],
  );
</script>

{#if ribbon}
  <section class="check-strip" bind:this={el} data-anim="check" data-state={ribbon.result} aria-live="polite">
    <!-- One line: new words rise in (the result on the cue); the number stays. -->
    <p class="check-strip__line">
      {#key words}<span class="check-strip__text check-strip__words">{words}</span>{/key}
      <span class="check-strip__text check-strip__num">{S.cardNumber(ribbon.cardId)}</span>
    </p>
  </section>
{/if}
