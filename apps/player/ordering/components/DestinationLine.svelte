<script lang="ts">
  // The Cistella's location line (UX.md § 4.5; Q12's (a), D499): where the player is, under the picked card of «Com t'ho
  // donem?». Under «Te la portem» where the order goes: «A la taula B3 · Canvia ›», a typed place (two lines at most);
  // under «A la barra» where a member brings it if the player doesn't come (D497): «Si no vens, te la portem» as a
  // quiet kicker over «A la taula B3 · Canvia ›» (so the table never ends in an ellipsis at 360 px), its name the whole
  // sentence; «Tria on ets ›» with nowhere saved, under either. A tap opens the table map over the bar drawer
  // («On t'ho portem?»). The line moves to the card picked (the Cistella's `destination-move`).
  // While the map covers the bar drawer its words wait, then roll to the new ones as the map starts to leave
  // (`table-saved`, 120 ms later). The order button tapped with nowhere saved rings it red for 1 s (`ring`, as
  // `choice-pick`'s missing pick). Built on the press resource (R4), the navy piece with its own dark edge; its pin is
  // the line icon `map-pin`.
  import { untrack } from 'svelte';
  import RollingText from '../../../../packages/ui/components/RollingText.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { drawerCover } from '../../components/drawer-cover.ts';
  import { O } from '../strings.ts';

  interface Props {
    /** The words: the table, the place, or «Tria on ets». */
    text: string;
    /** A quiet line over them («Si no vens, te la portem»), or null. */
    kicker?: string | null;
    /** The button's name when the words alone don't say it (the whole sentence with a kicker). */
    label?: string | undefined;
    /** Nowhere saved: no «Canvia», only the chevron. */
    empty: boolean;
    /** The missing pick's red ring. */
    ring: boolean;
    onopen: () => void;
    element?: HTMLButtonElement | undefined;
  }

  let { text, kicker = null, label, empty, ring, onopen, element = $bindable() }: Props = $props();

  /** `table-saved`: the roll starts this long after the map starts to leave. */
  const ROLL_DELAY_MS = 120;
  const cover = drawerCover();
  let held = untrack(() => text);
  const words = $derived.by(() => {
    if (!cover.covered) held = text;
    return held;
  });
</script>

<button
  bind:this={element}
  type="button"
  class="destination ds-pushable"
  data-empty={empty || undefined}
  data-ring={ring ? 'red' : undefined}
  data-touch="small"
  aria-haspopup="dialog"
  aria-label={label}
  data-testid="destination-line"
  onclick={onopen}
>
  <span class="destination__piece ds-piece">
    <span class="destination__pin" aria-hidden="true"><Icon name="map-pin" /></span>
    <span class="destination__text">
      {#if kicker !== null}<span class="destination__kicker">{kicker}</span>{/if}
      <RollingText value={words} lines={2} delay={ROLL_DELAY_MS} />
    </span>
    <span class="destination__change">
      {#if !empty}<span class="destination__change-words">{O.edit}</span>{/if}
      <Icon name="chevron-right" />
    </span>
  </span>
</button>

<style>
  @layer app {
    .destination {
      --ds-radius: var(--radius-md);
      --ds-border: var(--line-width);
      --ds-drop: 3px;
      --ds-edge: 4px;
      --ds-shine: 2px;
      --ds-edge-color: var(--color-navy-edge);
      /* lined up with the card's words, under its radio */
      margin-inline-start: 2.5rem;
    }

    .destination__piece {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      min-height: 52px;
      padding: 6px 10px calc(6px + var(--ds-edge)) 12px;
      background: var(--color-navy);
      color: var(--color-snow);
    }

    .destination__pin {
      display: inline-flex;
      color: var(--color-gold);
    }

    .destination__pin :global(.icon) {
      width: 1.375rem;
      height: 1.375rem;
    }

    .destination__text {
      min-width: 0;
      font-weight: 900;
      text-align: start;
    }

    /* «Si no vens, te la portem», over the table: the text face, quiet (UX.md § 1.8: no Londrina in small text). */
    .destination__kicker {
      display: block;
      color: var(--color-text-soft);
      font-size: var(--text-sm);
      font-weight: 700;
      /* Its words break only after the comma (no-break spaces): «Si no vens, / te la portem» when it must wrap. */
      text-wrap: balance;
    }

    .destination__change {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      color: var(--color-text-soft);
      font-size: var(--text-sm);
      font-weight: 900;
    }

    .destination__change-words {
      text-decoration: underline;
      text-decoration-thickness: 0.1em;
      text-underline-offset: 0.18em;
    }

    .destination__change :global(.icon) {
      width: 1rem;
      height: 1rem;
    }
  }
</style>
