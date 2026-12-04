<script lang="ts">
  // The «no one under eighteen» sign (4 Dec, the user: "for the over 18 age items, use No One Under Eighteen circle
  // icon, The number eighteen with a red stroke through it"): comandes's own drawing, copied as it is into the design
  // system's icons (packages/ui/icons/sign-18.svg, comandes 64e6ac4 design/icons/sign-18.svg: a light disc, a red ring,
  // «18» in ink, a red stroke from upper left to lower right), so both apps' marks match; it stays light on either
  // ground. Beside an alcohol item's price or name (the Menú's rows, the product page, the Order page's lines), named
  // «Només per a majors d'edat» for screen readers as comandes's is, and before the Menú's «No venem alcohol a
  // menors.» (decorative there: the words say it). It replaced the «+18» chip. No ID or age-check words ever go with it
  // (the user, 3 Dec: a waiter asks if needed).
  import { O } from '../strings.ts';

  interface Props {
    /** s: beside a row's price or a line's name (1.25 rem); m: beside the product page's name (1.75 rem). */
    size?: 's' | 'm';
    /** The words beside it already say it (the Menú's note): no name of its own. */
    decorative?: boolean;
  }

  let { size = 's', decorative = false }: Props = $props();

  const SIGN = new URL('../../../../packages/ui/icons/sign-18.svg', import.meta.url).href;
</script>

<img class="adults-mark" data-size={size} src={SIGN} width="32" height="32" alt={decorative ? '' : O.adultsOnly} />

<style>
  @layer app {
    .adults-mark {
      display: inline-block;
      flex: none;
      inline-size: 1.25rem;
      block-size: 1.25rem;
      vertical-align: middle;
    }

    .adults-mark[data-size='m'] {
      inline-size: 1.75rem;
      block-size: 1.75rem;
    }
  }
</style>
