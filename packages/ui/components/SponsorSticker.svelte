<!--
  G4 · SponsorSticker: one sponsor as its sticker (D309), the prepared file as it is (D328), at the size its list gives
  it (its natural size × the list's one zoom, D336: sticker-zoom.ts), with the ninos' hard drop shadow; a sponsor with
  no logo yet gets its name on a white sticker. The file is the one logo-sticker.ts read (its JPEG XL where the
  browser reads it, else the PNG), so it comes from the cache: one fetch per sticker. The file may be read but not yet
  decoded (logo-sticker.ts logoFile): its box is already at its size and shows a quiet placeholder until its <img> has
  decoded, then the sticker fades in over it (ANIMATIONS.md › logo-reveal); one decoded in its first frames (a list
  mounted again) shows at once. Given `onclick` it is a button (the phone's list: a tap opens it larger) with the
  small-button sound; otherwise a still sticker. Entry: sponsor-sticker.css.
-->
<script lang="ts">
  import type { LogoSticker } from './logo-sticker.ts';
  import type { SponsorLogo } from './sponsor-types.ts';
  import type { StickerSize } from './sticker-zoom.ts';
  import { keepFitted } from './fit-text.ts';
  import './sponsor-sticker.css';

  let {
    sponsor,
    sticker,
    size,
    label = null,
    onclick = null,
    focusable = true,
    imgStyle = undefined,
    element = $bindable(),
  }: {
    sponsor: SponsorLogo;
    /** Its file as read (logo-sticker.ts), or null: the name sticker. */
    sticker: LogoSticker | null;
    /** Its size on screen, px. */
    size: StickerSize;
    /** The button's accessible name (it says what a tap does); the image's alt is the sponsor's name. */
    label?: string | null;
    onclick?: ((event: MouseEvent) => void) | null;
    /** Off: a copy of a sticker the list already has (SponsorLoop): it takes taps, never the keyboard's focus. */
    focusable?: boolean;
    /** The face's inline style (the view transition's name while it morphs). */
    imgStyle?: string;
    element?: HTMLElement;
  } = $props();
  const w = $derived(Math.max(1, Math.round(size.width)));
  const h = $derived(Math.max(1, Math.round(size.height)));

  /** Decoded this soon after it was drawn, the sticker shows at once: it was ready (a list mounted again), not arriving. */
  const AT_ONCE_MS = 50;
  /** How the file's sticker shows: not yet (its placeholder), at once, or fading in. */
  let reveal = $state<'at-once' | 'fade' | null>(null);

  /** Shows the sticker once its <img> has decoded (a file that can't be decoded shows what the browser draws). */
  function revealWhenDecoded(img: HTMLImageElement): () => void {
    const start = performance.now();
    let live = true;
    reveal = null;
    void img
      .decode()
      .catch(() => {})
      .then(() => {
        if (live) reveal = performance.now() - start < AT_ONCE_MS ? 'at-once' : 'fade';
      });
    return () => {
      live = false;
    };
  }
</script>

{#snippet face()}
  {#if sticker}
    <!-- the format the browser already read (logo-sticker.ts): from its cache -->
    {#key sticker.src}
      <img class="sponsor-sticker__img" src={sticker.src} alt={onclick ? '' : sponsor.name} width={w} height={h} decoding="async" draggable="false" style={imgStyle} data-reveal={reveal ?? undefined} {@attach revealWhenDecoded} />
    {/key}
  {:else}
    <span class="sponsor-sticker__name" {@attach (plate) => keepFitted(plate, plate.firstElementChild as HTMLElement)} role={onclick ? undefined : 'img'} aria-label={onclick ? undefined : sponsor.name} style="width:{w}px;height:{h}px;--h:{h}px;{imgStyle ?? ''}"><span aria-hidden="true">{sponsor.name}</span></span>
  {/if}
{/snippet}

{#if onclick}
  <button bind:this={element} type="button" class="sponsor-sticker" data-touch="small" data-waiting={(sticker && !reveal) || undefined} aria-label={label ?? sponsor.name} tabindex={focusable ? undefined : -1} {onclick}>{@render face()}</button>
{:else}
  <span bind:this={element} class="sponsor-sticker" data-waiting={(sticker && !reveal) || undefined}>{@render face()}</span>
{/if}
