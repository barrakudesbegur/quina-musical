<script lang="ts" generics="T extends string">
  // Two (or a few) views under a SegmentedControl in tabs mode, inside one drawer: Info's «Premis | Horari» and the bar's
  // «Menú | Comandes» (UX.md § 2.2, § 2.3). Each view stays mounted (its state kept for the visit) and keeps its scroll
  // in the drawer's one scroller. A change turns the page like `prizes-step` (ANIMATIONS.md `info-tab`, `bar-tab`): the
  // new view slides in 24 px from the side of the tab chosen as the old one slides 24 px out the other way, crossfading
  // (240 ms, --ease-out); the thumb slides on its own (segment-slide). Reduced motion crossfades (160 ms). The tabs
  // stick to the top of the drawer's content, and say their height as --tab-panels-tabs so what sticks under them
  // (the menu's category chips) can sit below.
  import type { Snippet } from 'svelte';
  import { tick, untrack } from 'svelte';
  import type { SegmentOption } from '../../../../packages/ui/components/control-types.ts';
  import SegmentedControl from '../../../../packages/ui/components/SegmentedControl.svelte';
  import { motionAllowed, motionToken } from '../../../../packages/ui/motion/allowed.ts';

  interface Props {
    /** The tabs (a SegmentedControl's options: a label, and an icon before it where one is given). */
    tabs: readonly (SegmentOption & { readonly id: T })[];
    value: T;
    onchange: (tab: T) => void;
    /** The tabs' group name. */
    label: string;
    /** The tabs' and panels' ids start with it. */
    idPrefix: string;
    panel: Snippet<[T]>;
    'data-testid'?: string;
  }

  let { tabs, value, onchange, label, idPrefix, panel, 'data-testid': testid }: Props = $props();

  const SLIDE_PX = 24;
  const SLIDE_MS = 240;
  const FADE_MS = 160;

  let root: HTMLDivElement | undefined = $state();
  let head: HTMLDivElement | undefined = $state();
  /** The view on screen (it follows `value`, with its turn). */
  let shown: T = $state(untrack(() => value));
  /** The view going away, shown until its slide ends. */
  let outgoing: T | null = $state(null);
  /** Each view's scroll while another shows, and the views' elements: not reactive. */
  const scrolls: Partial<Record<T, number>> = {};
  const panels: Partial<Record<T, HTMLElement>> = {};
  let running: Animation[] = [];
  let generation = 0;
  let headHeight = $state(0);

  $effect(() => {
    const el = head;
    if (el === undefined) return;
    const observer = new ResizeObserver(() => {
      headHeight = el.offsetHeight;
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  });

  function register(node: HTMLElement, id: T): { destroy(): void } {
    panels[id] = node;
    return {
      destroy() {
        if (panels[id] === node) panels[id] = undefined;
      },
    };
  }

  function scrollerOf(el: Element | undefined): HTMLElement | null {
    let here = el?.parentElement ?? null;
    while (here !== null) {
      const { overflowY } = getComputedStyle(here);
      if (overflowY === 'auto' || overflowY === 'scroll') return here;
      here = here.parentElement;
    }
    return null;
  }

  // A tab chosen here, or a change from the parent (a round tapped in Horari opens Premis): the views turn.
  $effect(() => {
    const next = value;
    untrack(() => void turn(next));
  });

  async function turn(next: T): Promise<void> {
    const from = shown;
    if (next === from) return;
    const mine = ++generation;
    for (const animation of running) animation.cancel();
    running = [];
    const scroller = scrollerOf(root);
    const fromScroll = scroller?.scrollTop ?? 0;
    scrolls[from] = fromScroll;
    outgoing = from;
    shown = next;
    await tick();
    if (mine !== generation) return;
    const incoming = panels[next];
    const old = panels[from];
    if (scroller === null || root === undefined || incoming === undefined || old === undefined) {
      outgoing = null;
      return;
    }
    scroller.scrollTop = scrolls[next] ?? 0;
    const shift = scroller.scrollTop - fromScroll;
    const forward = tabs.findIndex((t) => t.id === next) > tabs.findIndex((t) => t.id === from);
    const reduced = !motionAllowed(root);
    const easing = motionToken(root, '--ease-out', 'cubic-bezier(0.2, 0.8, 0.2, 1)');
    const away = forward ? -SLIDE_PX : SLIDE_PX;
    const timing: KeyframeAnimationOptions = { duration: reduced ? FADE_MS : SLIDE_MS, easing: reduced ? 'linear' : easing, fill: 'both' };
    running = [
      incoming.animate(
        [
          { opacity: 0, transform: `translateX(${String(reduced ? 0 : -away)}px)` },
          { opacity: 1, transform: 'none' },
        ],
        timing,
      ),
      old.animate(
        [
          { opacity: 1, transform: `translate(0, ${String(shift)}px)` },
          { opacity: 0, transform: `translate(${String(reduced ? 0 : away)}px, ${String(shift)}px)` },
        ],
        timing,
      ),
    ];
    await Promise.allSettled(running.map((animation) => animation.finished));
    if (mine !== generation) return;
    for (const animation of running) animation.cancel();
    running = [];
    outgoing = null;
  }
</script>

<div class="tab-panels" bind:this={root} data-moving={outgoing === null ? undefined : 'true'} style:--tab-panels-tabs="{headHeight}px" data-testid={testid}>
  <div class="tab-panels__tabs" bind:this={head}>
    <SegmentedControl options={tabs} value={shown} {label} semantics="tabs" {idPrefix} onchange={onchange} />
  </div>
  <div class="tab-panels__views">
    {#each tabs as tab (tab.id)}
      <div
        class="tab-panels__view"
        role="tabpanel"
        id="{idPrefix}-panel-{tab.id}"
        aria-labelledby="{idPrefix}-{tab.id}"
        hidden={tab.id !== shown && tab.id !== outgoing}
        inert={tab.id !== shown}
        use:register={tab.id}
      >
        {@render panel(tab.id)}
      </div>
    {/each}
  </div>
</div>

<style>
  @layer app {
  .tab-panels {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }

  /* The tabs stay at the top of the drawer's content, on the sheet's colour, as the views scroll under them. */
  .tab-panels__tabs {
    position: sticky;
    z-index: 2;
    top: 0;
    margin-inline: calc(-1 * var(--space-4));
    padding: var(--space-1) var(--space-4) var(--space-2);
    background: var(--sheet-bg, var(--color-bg));
  }

  .tab-panels__views {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .tab-panels__view {
    grid-area: 1 / 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: var(--space-4);
    min-width: 0;
  }

  .tab-panels__view[hidden] {
    display: none;
  }

  .tab-panels[data-moving] .tab-panels__views {
    overflow: clip;
  }
  }
</style>
