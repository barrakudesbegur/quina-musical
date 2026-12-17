<!--
  CardTurn (card-turn.css): a normal card turning over, each side with its printed heading. Props: `turn`
  (data/card-turn.ts), `class`. Decorative: the words beside it say it. The projector's: card-turn.ts.
-->
<script lang="ts">
  import type { CardTurn } from '../data/card-turn.ts';
  import { CARD_TURN_CELLS } from './card-turn.ts';

  let { turn, class: extra = '' }: { turn: CardTurn; class?: string } = $props();
</script>

<div class="card-turn {extra}" style:--type-color={turn.color} aria-hidden="true">
  <div class="card-turn__card">
    {#each [['from', turn.from], ['to', turn.to]] as [face, heading] (face)}
      <div class="card-turn__face" data-face={face}>
        <div class="card-turn__heading">{heading}</div>
        <div class="card-turn__cells">
          {#each { length: CARD_TURN_CELLS }, i (i)}<div class="card-turn__cell"></div>{/each}
        </div>
      </div>
    {/each}
  </div>
</div>
