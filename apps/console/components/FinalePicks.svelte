<!--
  The finalists' pad's standing cards (F76, the user's «i should have the standing up cards handy to tap and autofill.
  maybe they can be above the keypad»), between the number field and the keys. One grid, in number order
  (logic/finale.ts finalePicks): the engine's standing cards (sent from 60 down) and every finalist the pad would send.
  - a card still standing is a MiniButton, «#57»: a tap types its number into the field (`onpick`), and ↵ checks and
    adds it as a typed one (its card shows on the right; hook finale-pad-pick, then finale-pad-card);
  - a finalist is a gold tile with a ✓, never tapped again; one entered on this pad has its × (`onremove`), the
    finale's own finalists leave through «Editar» (D183). The one just added pops, gold-ringed for a moment (`fresh`);
  - full (20 finalists): the standing cards are disabled, as ↵ is;
  - above 60 standing there's no list: only the finalists entered by the keys, and «Quan en quedin 60 o menys…».
  The grid never moves under the finger: a finalist is a card already listed. Where the pad's column has a fixed height
  (landscape) the grid scrolls in its place, with a shadow at an edge that has more; where the column scrolls (upright,
  the phone) it takes its full height.
-->
<script lang="ts">
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import { ICONS } from '../actions.ts';
  import type { FinalePick } from '../logic/finale.ts';
  import { S } from '../strings.ts';

  interface Props {
    picks: readonly FinalePick[];
    /** How many stand (null: no cards in play counted). */
    count: number | null;
    /** The engine listed them (60 or fewer stand); false: it counts them but sends no list, and the note says when. */
    listed: boolean;
    /** The finalist just added (finale-pad-card). */
    fresh?: number | null;
    /** No room for another finalist. */
    full?: boolean;
    onpick: (cardId: number) => void;
    onremove: (cardId: number) => void;
  }

  let { picks, count, listed, fresh = null, full = false, onpick, onremove }: Props = $props();
  const uid = $props.id();
  const F = S.finale;
  const tappable = $derived(picks.some((p) => !p.added));
</script>

<section class="finale-picks" aria-labelledby="{uid}-title" data-testid="finale-picks">
  <div class="claim-pad__head">
    <h3 class="panel__label" id="{uid}-title">{count === null ? S.standing.list : F.picksTitle(count)}</h3>
    {#if tappable}<p class="claim-pad__same">{F.picksHint}</p>{/if}
  </div>
  {#if picks.length}
    <div class="finale-picks__scroller">
      <ul class="finale-picks__grid" aria-labelledby="{uid}-title">
        {#each picks as p (p.cardId)}
          <li class="finale-pick" data-card-id={p.cardId} data-added={p.added || undefined} data-fresh={fresh === p.cardId || undefined} data-anim={fresh === p.cardId ? 'finale-pad-card' : undefined}>
            {#if p.added}
              <span class="finale-pick__added">
                <Icon name="check" />
                <span class="finale-pick__number">{F.chip(p.cardId)}<span class="visually-hidden">, {F.picked}</span></span>
                {#if p.removable}
                  <IconButton {...ICONS.removeChip} label={F.removeChip(p.cardId)} class="claim-chip__remove" onclick={() => onremove(p.cardId)} />
                {/if}
              </span>
            {:else}
              <MiniButton class="finale-pick__card" label={F.chip(p.cardId)} aria-label={F.pick(p.cardId)} data-anim="finale-pad-pick" disabled={full} onclick={() => onpick(p.cardId)} />
            {/if}
          </li>
        {/each}
      </ul>
    </div>
  {/if}
  {#if !listed}<p class="note finale-picks__later">{S.standing.listLater}</p>{/if}
</section>
