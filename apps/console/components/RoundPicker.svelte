<script lang="ts">
  import type { RoundKind } from '@quina/protocol';
  import RoundMark from '../../../packages/ui/components/RoundMark.svelte';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';

  const model = getConsole();
  let { rounds, number, disabled = false, reselect = false, onpick }: {
    rounds: readonly { number: number; kind: RoundKind }[];
    number?: number;
    disabled?: boolean;
    /** A jump index can return to the same round after a manual scroll. */
    reselect?: boolean;
    onpick: (n: number) => void;
  } = $props();
</script>

<div class="rounds" role="group" aria-label="Ronda" style:--count={Math.max(rounds.length, 1)}>
  {#each rounds as r (r.number)}
    {@const name = S.roundShort(r, model.plan)}
    <button type="button" {disabled} aria-pressed={r.number === number} aria-label={name} title={name}
      onclick={() => { if (reselect || r.number !== number) onpick(r.number); }}>
      {#if r.kind === 'normal'}{name.replace(/^Quina\s+/i, '')}{:else}<RoundMark kind={r.kind} />{/if}
    </button>
  {/each}
</div>
