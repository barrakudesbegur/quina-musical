<!--
  The dashes that run round the song playing now (ANIMATIONS.md `cell-playing`, `card-playing`): on a card's cell
  (CardCell), a tile's (CardTile) and the count of the card that holds it (PlayerCard). A moving dash offset is painted
  again by the page's main thread every frame, all the while a song plays; so the ring is drawn once in each of its
  PHASES places, side by side on a strip, and the strip steps under a window: only the compositor works, a few times a
  second (packages/ui/ANIMATIONS.md › Principles 9). Its measures come from where it is used, as custom properties
  (running-ring.css). It sits in a positioned box.
-->
<script lang="ts" module>
  /** The places of a dash in one period of the ring: running-ring.css counts on the same number. */
  const PHASES = 24;
</script>

<script lang="ts">
  import type { SvelteHTMLElements } from 'svelte/elements';
  import './running-ring.css';

  let { class: className = '', ...rest }: SvelteHTMLElements['span'] = $props();
</script>

<span {...rest} class="running-ring {className}" aria-hidden="true">
  <span class="running-ring__strip">
    <svg focusable="false">
      {#each { length: PHASES }, i (i)}<rect pathLength="100" style:--i={i} />{/each}
    </svg>
  </span>
</span>
