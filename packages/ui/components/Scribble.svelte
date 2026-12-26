<!--
  D8 · Scribble: a hand-drawn note, a few words in marker and an arrow to what they are about (components-v2.md § 5,
  D289: the phone's collapsed cards, T3's «Toca per veure'l!»; board Mobil-Plegats-A-Toc). It is a note, never a
  control: it takes no focus and no taps (the thing it points at says what a tap does).

  Props say what it draws: `words`, `point` (where the arrow goes: `up` from words on its left to a spot three
  quarters across the box's width, `down` the same downwards, `left` from words above it to the box's left edge,
  `down-left` and `down-right` from the words' start, beside them, curving down to the box's bottom corner on that side
  (low: it sits just above what it points at): the player's empty
  Historial points them at its two corner buttons, the user's 4 Dec B3),
  `color` (`gold` on the night sky, `ink` on the your-song gold). The arrow's tip stays clear of the box's edge it
  points through, so it never touches what it points at. Motion (ANIMATIONS.md `tile-scribble`): the arrow draws
  itself on, then its head, then the words fade in; reduced motion: it all fades in.
-->
<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import ScribbleArrow from './ScribbleArrow.svelte';
  import './scribble.css';

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'children'> {
    words: string;
    point: 'up' | 'down' | 'left' | 'down-left' | 'down-right';
    color?: 'gold' | 'ink';
    class?: string;
  }

  let { words, point, color = 'gold', class: className = '', ...rest }: Props = $props();
</script>

<div {...rest} class="scribble {className}" data-point={point} data-color={color} role="note">
  <span class="scribble__words">{words}</span>
  <ScribbleArrow shape={point} />
</div>
