<!--
  G4 · SponsorSticker: one sponsor as its sticker (D309), the prepared file as it is (D328), at the size its list gives
  it (its natural size × the list's one zoom, D336: sticker-zoom.ts), with the ninos' hard drop shadow; a sponsor with
  no logo yet gets its name on a white sticker. The file is the one logo-sticker.ts read (its JPEG XL where the
  browser reads it, else the PNG), so it comes from the cache: one fetch per sticker. Given `onclick` it is a button (the phone's list: a tap opens it larger) with the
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
    /** The face's inline style (the view transition's name while it morphs). */
    imgStyle?: string;
    element?: HTMLElement;
  } = $props();
  const w = $derived(Math.max(1, Math.round(size.width)));
  const h = $derived(Math.max(1, Math.round(size.height)));
</script>

{#snippet face()}
  {#if sticker}
    <!-- the format the browser already read (logo-sticker.ts): from its cache -->
    <img class="sponsor-sticker__img" src={sticker.src} alt={onclick ? '' : sponsor.name} width={w} height={h} decoding="async" draggable="false" style={imgStyle} />
  {:else}
    <span class="sponsor-sticker__name" {@attach (plate) => keepFitted(plate, plate.firstElementChild as HTMLElement)} role={onclick ? undefined : 'img'} aria-label={onclick ? undefined : sponsor.name} style="width:{w}px;height:{h}px;--h:{h}px;{imgStyle ?? ''}"><span aria-hidden="true">{sponsor.name}</span></span>
  {/if}
{/snippet}

{#if onclick}
  <button bind:this={element} type="button" class="sponsor-sticker" data-touch="small" aria-label={label ?? sponsor.name} {onclick}>{@render face()}</button>
{:else}
  <span bind:this={element} class="sponsor-sticker">{@render face()}</span>
{/if}
