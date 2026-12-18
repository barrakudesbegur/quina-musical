<!--
  B21 · MoneyToken (D635, «Com pagues?», the user's pick C, 18 Dec): a banknote or a coin drawn in the game's
  illustration look (flat fills, the ink outline, a sticker's hard drop), tapped to say what cash you'll bring. It
  replaces comandes's ECB-coloured notes and gold and silver coins (D632), whose colours it takes only as a reference:
  the palette's own fills, so they sit with everything else on the sheet.
  Props say what it draws: `shape` (note | coin), `color` (the fill: grey, red, cyan, orange, green, gold, silver),
  `rim` (a coin's outer ring in another metal: gold | silver | null), `value` and `unit` (the big figure and the small
  unit on its right, notes and coins alike: «20» «€», «2» «€», «50» «c»), `count`, and the words for screen readers `label` (the
  add button's whole name, the count in it: «20 €, 2. Afegir-ne un»), `removeLabel`; `onadd`, `onremove`.
  How a count shows, without moving anything round it: one more copy of the token peeks out behind it for each one
  added (up to two), a «×N» paper badge on its top-end corner (the × in the body face, the figure in Londrina's regular cut), and a «−» on its top-start corner; the badge and the «−»
  hang over the top corners only (room for them is the row's top padding), never into a neighbour's, so nothing shifts when they appear.
  Motion: `money-add` (the copy behind slides out from under it, 220 ms, --ease-bounce), the badge's pop-in and
  shrink-away (presence.ts); reduced motion: they show at once. The press: the token sinks onto its drop (R4's travel,
  no 3D edge, since it is a thing you put down, not a button), the `chipAdd` / `chipRemove` sounds and the haptic tick.
-->
<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import { popIn, shrinkAway } from '../motion/presence.ts';
  import './money-token.css';

  interface Props {
    shape?: 'note' | 'coin';
    color: 'grey' | 'red' | 'cyan' | 'orange' | 'green' | 'gold' | 'silver';
    rim?: 'gold' | 'silver' | null;
    value: string;
    unit: string;
    count?: number;
    label: string;
    removeLabel: string;
    onadd?: () => void;
    onremove?: () => void;
    class?: string;
  }

  let { shape = 'note', color, rim = null, value, unit, count = 0, label, removeLabel, onadd, onremove, class: className = '' }: Props = $props();
  const copies = $derived(Math.min(2, Math.max(0, count - 1)));
</script>

<div class="money-token {className}" data-shape={shape} data-rim={rim ?? undefined} data-counted={count > 0 || undefined} style:--copies={copies}>
  {#each { length: copies } as _, i (i)}
    <span class="money-token__copy" data-color={color} data-rim={rim ?? undefined} style:--i={i + 1} aria-hidden="true"></span>
  {/each}
  <button
    type="button"
    class="money-token__add ds-pushable"
    data-color={color}
    data-rim={rim ?? undefined}
    data-touch="chipAdd"
    aria-label={label}
    onclick={() => onadd?.()}
  >
    <span class="money-token__piece ds-piece">
      {#if shape === 'note'}<span class="money-token__frame" aria-hidden="true"></span>{/if}
      {#if rim}<span class="money-token__core" aria-hidden="true"></span>{/if}
      <span class="money-token__words" aria-hidden="true"><span class="money-token__value">{value}</span><span class="money-token__unit">{unit}</span></span>
    </span>
  </button>
  {#if count > 0}
    <span class="money-token__count" aria-hidden="true" in:popIn out:shrinkAway><span class="money-token__times">×</span><span class="money-token__n">{count}</span></span>
    <button type="button" class="money-token__remove" data-touch="chipRemove" aria-label={removeLabel} onclick={() => onremove?.()} in:popIn out:shrinkAway>
      <span class="money-token__remove-disc"><Icon name="minus" alone /></span>
    </button>
  {/if}
</div>
