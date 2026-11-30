<!--
  H2 · StickerImage: an illustration from a URL (comandes's stickers: an ink drawing with its white die-cut rim, nothing
  behind it), with the UI's soft drop under it (comandes: "a soft drop shadow … is drawn by the UI, never in the SVG";
  apps/player/ordering/COMPONENTS.md). Props say what it draws: `src` (the file; a new one swaps in, `sticker-swap`),
  `size` (xs 40, s 56, m 96, l 160 px square), `tilt` (degrees: a hand-placed look in lists), `drop` (the static soft
  drop, `--sticker-image-drop`; never animated), `loading` (lazy by default: below the fold it waits). Decorative
  (`alt=""`): its name is always next to it. A fixed box, so nothing shifts as it loads. `element` binds its box: the one
  `flyTo` clones for `add-fly`. Motion (ANIMATIONS.md › Ordering `sticker-swap`): the old sticker spins away as the new
  one is slapped on with the spring. Reduced motion: a 160 ms crossfade.
-->
<script lang="ts">
  import { backOut, cubicIn } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import { motionAllowed } from '../motion/allowed.ts';
  import './sticker-image.css';

  interface Props {
    src: string;
    size?: 'xs' | 's' | 'm' | 'l';
    tilt?: number;
    drop?: boolean;
    loading?: 'lazy' | 'eager';
    class?: string;
    /** Its box: what a flying clone copies (bindable). */
    element?: HTMLSpanElement | undefined;
  }

  let { src, size = 's', tilt = 0, drop = true, loading = 'lazy', class: className = '', element = $bindable() }: Props = $props();

  const fade = (): TransitionConfig => ({ duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` });

  /** sticker-swap, in: the new sticker is slapped on, from 0.6 and 10° with the spring's overshoot (backOut, about
   *  --ease-bounce's 11 %). The first one just shows: a {#key}'s intro plays only on a change. */
  function slapOn(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return fade();
    return {
      duration: 320,
      easing: backOut,
      css: (t) => `scale: ${(0.6 + 0.4 * t).toFixed(3)}; rotate: ${(10 * (1 - t)).toFixed(2)}deg; opacity: ${Math.min(1, t * 3).toFixed(2)}`,
    };
  }

  /** sticker-swap, out: the old sticker spins away, shrinking and fading (140 ms, ease-in). */
  function spinAway(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return fade();
    return { duration: 140, easing: cubicIn, css: (t, u) => `scale: ${(1 - 0.4 * u).toFixed(3)}; rotate: ${(-12 * u).toFixed(2)}deg; opacity: ${t.toFixed(3)}` };
  }
</script>

<span bind:this={element} class="sticker-image {className}" data-size={size} data-drop={drop || undefined} data-anim="sticker-swap" style:--sticker-tilt="{tilt}deg">
  {#key src}
    <img class="sticker-image__img" {src} alt="" {loading} decoding="async" draggable="false" in:slapOn out:spinAway />
  {/key}
</span>
