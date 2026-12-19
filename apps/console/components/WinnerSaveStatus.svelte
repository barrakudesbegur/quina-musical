<script lang="ts">
  import type { WinnerInfo } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';

  let { winners, compact = false }: { winners: readonly WinnerInfo[]; compact?: boolean } = $props();
  const model = getConsole();
  const states = $derived(winners.map((winner) => model.winnerSaveStatus(winner)));
  const status = $derived(states.includes('offline') ? 'offline' : states.includes('saving') ? 'saving' : states.includes('saved') ? 'saved' : 'empty');
  const text = { empty: '', saving: S.winnerForm.saving, saved: S.winnerForm.saved, offline: S.winnerForm.offline };
</script>

<span class="winner-form__status" role="status" data-status={status} aria-label={status === 'offline' ? text[status] : undefined} title={text[status]}>
  {compact && status === 'offline' ? 'Pendent' : text[status]}
</span>
