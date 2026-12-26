<!--
  The Scribble's marker arrow on its own (scribble.css): the Scribble draws one beside its words; a note that points at
  several things places its own, inside a `.scribble-set` (the player's EmptyCards). Never read out.

  `shape`: where it goes. `up`, `down`, `left`, `down-left` and `down-right` are the Scribble's `point`; `short-left` and
  `short-right` are its two corners', small, for a tight row; `drop` falls a little to the left, from words to what is
  right under them; `round-right` goes down round the right of one thing and back to the one under it.
-->
<script lang="ts" module>
  /** Each arrow's box, line and head (the head drawn after the line), in px. */
  const ARROWS = {
    up: { w: 64, h: 84, line: 'M6 72 C 30 74 44 58 44 38 C 44 28 44 20 44 10', head: 'M33 22 L44 8 L55 22' },
    down: { w: 64, h: 64, line: 'M6 20 C 30 13 44 25 44 40 C 44 45 44 49 44 52', head: 'M33 41 L44 55 L55 41' },
    left: { w: 96, h: 56, line: 'M88 4 C 86 30 58 42 12 30', head: 'M23 18 L8 30 L22 43' },
    'down-left': { w: 60, h: 56, line: 'M52 6 C 30 8 14 22 12 46', head: 'M3 36 L12 48 L22 37' },
    'down-right': { w: 60, h: 56, line: 'M8 6 C 30 8 46 22 48 46', head: 'M57 36 L48 48 L38 37' },
    'short-left': { w: 32, h: 36, line: 'M29 4 C 17 5 11 13 11 28', head: 'M4 21 L11 30 L19 22' },
    'short-right': { w: 32, h: 36, line: 'M3 4 C 15 5 21 13 21 28', head: 'M28 21 L21 30 L13 22' },
    drop: { w: 40, h: 40, line: 'M33 3 C 20 7 14 17 14 31', head: 'M4 23 L14 34 L25 24' },
    'round-right': { w: 52, h: 172, line: 'M3 4 C 28 5 46 26 47 72 C 48 120 44 152 29 155', head: 'M38 143 L25 156 L41 167' },
  } as const;
  export type ScribbleShape = keyof typeof ARROWS;
</script>

<script lang="ts">
  import './scribble.css';

  let { shape, class: className = '' }: { shape: ScribbleShape; class?: string } = $props();
  const arrow = $derived(ARROWS[shape]);
</script>

<svg class="scribble__arrow {className}" width={arrow.w} height={arrow.h} viewBox="0 0 {arrow.w} {arrow.h}" aria-hidden="true" focusable="false">
  <path class="scribble__line" d={arrow.line} pathLength="100" />
  <path class="scribble__head" d={arrow.head} pathLength="100" />
</svg>
