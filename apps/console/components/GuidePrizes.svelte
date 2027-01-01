<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import PaperCard from '../../../packages/ui/components/PaperCard.svelte';
  import { roundTitle } from '../../../packages/ui/plan.ts';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';
  import PrizeList from './PrizeList.svelte';
  import RoundPicker from './RoundPicker.svelte';

  let { open, number, onpick }: {
    open: boolean;
    number: number;
    onpick: (n: number) => void;
  } = $props();

  const model = getConsole();
  const rounds = $derived(model.plan?.rounds ?? []);
  const uid = $props.id();
  let cards = $state<HTMLDivElement>();

  // The index is a shortcut, never a filter. Focus immediately so another tap or Tab
  // during the scroll can take over, without a delayed callback pulling focus back.
  function jump(n: number, opening = false) {
    const target = cards?.querySelector<HTMLElement>(`[data-round="${n}"]`);
    if (!target) return;
    if (!opening) onpick(n);
    // Keep arrow navigation within the tab strip when a keyboard user moves through Premis.
    if (!opening || !document.activeElement?.matches('[role="tab"]:focus-visible')) {
      target.focus({ preventScroll: true });
    }
    target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: opening || prefersReducedMotion.current ? 'instant' : 'smooth' });
  }

  // Enter at the current round or the selected winner. New live ticks must never
  // interrupt a presenter reading a different round further down the list.
  $effect(() => {
    if (!open || !rounds.length) return;
    const frame = requestAnimationFrame(() => jump(number, true));
    return () => cancelAnimationFrame(frame);
  });
</script>

<section class="guide-prizes" style:--columns={Math.min(6, Math.ceil(rounds.length / 2))} data-private="true" data-testid="script-prizes">
  {#if rounds.length}
    <RoundPicker {rounds} {number} reselect onpick={jump} />
    <div class="guide-prizes__cards" bind:this={cards}>
      {#each rounds as round (round.number)}
        {@const title = `${uid}-round-${round.number}`}
        <PaperCard
          layout="row"
          data-round={round.number}
          tabindex={-1}
          aria-labelledby={title}
          ring={number === round.number ? 'gold' : null}
        >
          <h2 class="script__title" id={title}>{S.cheatSheet.prizes(roundTitle(round, model.plan))}</h2>
          <PrizeList round={round.number} />
        </PaperCard>
      {/each}
    </div>
  {:else}
    <PrizeList round={number} />
  {/if}
</section>

<style>
  @layer app {
    .guide-prizes {
      display: flex;
      flex-direction: column;
      min-height: 0;
      flex: 1;
      gap: var(--space-3);
      overflow-wrap: anywhere;
    }

    .guide-prizes :global(.rounds) {
      flex: none;
      grid-template-columns: repeat(auto-fit, minmax(44px, 1fr));
    }

    .guide-prizes :global(.rounds button) {
      min-height: 44px;
    }

    .guide-prizes__cards {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-5);
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: var(--space-3);
      scroll-padding-block: var(--space-3);
    }

    .guide-prizes__cards :global(.paper-card) {
      container: prize / inline-size;
      --paper-pad: var(--space-4);
      border-radius: var(--paper-radius);
      --color-text-muted: var(--paper-muted);
    }

    /* Keep the keyboard outline in the gap between the paper and the gold ring.
       Outside that ring the edge of the scroll area would cut it off. */
    .guide-prizes__cards :global(.paper-card:focus-visible) {
      outline-offset: 0;
    }

    @container tabs (width < 40rem) {
      .guide-prizes {
        margin-inline: calc(-1 * var(--space-2));
      }

      .guide-prizes :global(.rounds) {
        grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
        gap: 2px;
      }
    }

    @container tabs (width < 51rem) {
      .guide-prizes__cards {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    /* Preserve the presenter's table at tablet size. On a narrow card the giver and prize
       share the full width of the same row, with the original detail still underneath. */
    .guide-prizes__cards :global(.prize-table .prize-table__giver) {
      width: 42%;
      max-width: none;
    }

    @container prize (width < 30rem) {
      .guide-prizes__cards :global(.prize-list) {
        --read-size: 1.0625rem;
      }

      .guide-prizes__cards :global(.prize-table .prize-table__giver) {
        padding-inline-end: var(--space-2);
      }
    }

    @container prize (width < 26rem) {
      .guide-prizes__cards :global(.paper-card__part) {
        --paper-pad: var(--space-3);
      }

      .guide-prizes__cards :global(.prize-table__row td) {
        display: block;
      }

      .guide-prizes__cards :global(.prize-table .prize-table__giver) {
        width: auto;
        padding: var(--space-1) 0 0;
        font-size: 0.9375rem;
      }

      .guide-prizes__cards :global(.prize-table__prize) {
        padding-block: 0 var(--space-1);
      }
    }
  }
</style>
