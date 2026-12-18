<!--
  B20 · CardFace (D635, «Com pagues?», the user's pick C, 18 Dec): a bank card drawn in the game's illustration look, a
  small paper card with the ink outline and a stripe, the brand's own mark on it in the brand's colours. It replaces
  CardArt's light 46 × 30 face with a soft shadow (comandes's): ours is a sticker of a card, not a photo of one.
  Decorative: the row it sits in says the brand and the digits.
  Props say what it draws: `brand` (visa, mastercard, amex, diners, jcb; anything else: the plain face), `variant`
  (`solid`: the paper card; `dashed`: an empty dashed outline with a ＋, «another card»), `size` (s 40 × 28 | m 48 × 32).
-->
<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import { CARD_BRAND_MARKS } from './card-brands.ts';
  import './card-face.css';

  interface Props {
    brand?: string | null;
    variant?: 'solid' | 'dashed';
    size?: 's' | 'm';
    class?: string;
  }

  let { brand = null, variant = 'solid', size = 'm', class: className = '' }: Props = $props();
  const mark = $derived(brand === null ? undefined : CARD_BRAND_MARKS[brand]);
</script>

<span class="card-face {className}" data-variant={variant} data-size={size} data-brand={brand ?? undefined} style:--card-face-brand={brand === 'amex' ? mark?.hex : undefined} aria-hidden="true">
  {#if variant === 'dashed'}
    <Icon name="plus" alone />
  {:else if brand === 'mastercard'}
    <svg class="card-face__mark" viewBox="0 0 32 20" focusable="false">
      <circle cx="12" cy="10" r="7" fill="#eb001b" />
      <circle cx="20" cy="10" r="7" fill="#f79e1b" />
      <path d="M16 4.255a7 7 0 0 1 0 11.49a7 7 0 0 1 0-11.49z" fill="#ff5f00" />
    </svg>
  {:else if brand === 'amex' && mark}
    <!-- American Express's mark is its blue box with the letters cut out: the face takes its blue and the letters show
         white through a white square behind the box, so no paper shows round it (the user, 18 Dec: "american express
         has white bars around"). The square is inset 0.4 so the blue hides its edges: one reaching the box's edges anti-aliases into a faint light seam down each side (comandes, 67fe448, seen at DPR 2.625). -->
    <svg class="card-face__mark" viewBox="0 0 23.786 24" focusable="false"><rect x="0.4" y="0.4" width="22.986" height="23.2" fill="#fff" /><path d={mark.path} fill={mark.hex} /></svg>
  {:else if mark}
    <svg class="card-face__mark" viewBox="0 0 24 24" focusable="false"><path d={mark.path} fill={mark.hex} /></svg>
  {:else}
    <span class="card-face__chip"></span>
  {/if}
</span>
