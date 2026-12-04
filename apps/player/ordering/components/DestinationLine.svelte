<script lang="ts">
  // The Cistella's location line (UX.md § 4.5; D499): where the player is, under its own title «On et trobem?» (4 Dec,
  // the user: "the location now doesnt need to be indented, nor a label for then a la barra is picked … where are you
  // sitting or where can we find you"), whichever way it's handed over: «A la taula B3 · Canvia ›», a typed place (two
  // lines at most), or «Tria on ets ›» with nowhere saved. A tap opens the table map over the bar drawer
  // («On et trobem?»).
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
    /** Nowhere saved: no «Canvia», only the chevron. */
    empty: boolean;
    /** The missing pick's red ring. */
    ring: boolean;
    onopen: () => void;
    element?: HTMLButtonElement | undefined;
  }

  let { text, empty, ring, onopen, element = $bindable() }: Props = $props();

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
  data-testid="destination-line"
  onclick={onopen}
>
  <span class="destination__piece ds-piece">
    <span class="destination__pin" aria-hidden="true"><Icon name="map-pin" /></span>
    <span class="destination__text">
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
    }

    .destination__piece {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      min-height: 52px;
      /* the 3D edge is paint over the bottom, not room: the content is centred on the whole face (the user, 4 Dec: "that element should not be part of the layout") */
      padding: 6px 10px 6px 12px;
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
