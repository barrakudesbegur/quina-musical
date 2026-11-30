<!--
  H2 · StickerImage: an illustration from a URL (comandes's stickers: an ink drawing with its white die-cut rim, nothing
  behind it), with the UI's soft drop under it (comandes: "a soft drop shadow … is drawn by the UI, never in the SVG";
  apps/player/ordering/COMPONENTS.md). Props say what it draws: `src` (the file; a new one crossfades in, `sticker-swap`),
  `size` (xs 40, s 56, m 96, l 160 px square), `tilt` (degrees: a hand-placed look in lists), `drop` (the static soft
  drop, `--sticker-image-drop`; never animated), `loading` (lazy by default: below the fold it waits). Decorative
  (`alt=""`): its name is always next to it. A fixed box, so nothing shifts as it loads. `element` binds its box: the one
  `flyTo` clones for `add-fly`. Motion (ANIMATIONS.md › Ordering `sticker-swap`): once the new file is decoded, the old
  sticker fades out as the new one fades in, in the same box (sticker-stack.ts keeps the layers; the CSS fades them).
  An opacity fade, so reduced motion keeps it.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { stickerPick, stickerReady, stickerSettled, stickerStack, type StickerLayer } from './sticker-stack.ts';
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

  let stack = $state.raw(untrack(() => stickerStack(src)));

  $effect.pre(() => {
    const next = src;
    stack = stickerPick(untrack(() => stack), next);
  });

  /** A pending layer fades in once its file is decoded (a file that fails to load swaps in too: the latest pick wins). */
  function whenDecoded(layer: StickerLayer) {
    return (img: HTMLImageElement): void => {
      if (layer.phase !== 'pending') return;
      void img
        .decode()
        .catch(() => undefined)
        .then(() => {
          stack = stickerReady(stack, layer.id);
        });
    };
  }
</script>

<span bind:this={element} class="sticker-image {className}" data-size={size} data-drop={drop || undefined} data-anim="sticker-swap" style:--sticker-tilt="{tilt}deg">
  {#each stack.layers as layer (layer.id)}
    <img
      class="sticker-image__img"
      src={layer.src}
      alt=""
      {loading}
      decoding="async"
      draggable="false"
      data-phase={layer.phase}
      {@attach whenDecoded(layer)}
      onanimationend={() => (stack = stickerSettled(stack, layer.id))}
    />
  {/each}
</span>
