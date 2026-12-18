<!-- «Historial» (D631): the plans saves replaced in the cloud (GET /api/plan/history), newest first, with when, who
     and how many rounds and prizes. «Recupera» (tap twice) saves one again as a new version based on the current
     one, so the cloud keeps the current plan in the history and the restore itself can be undone. Cloud only. -->
<script lang="ts">
  import type { PlanHistoryItem } from '../../../packages/ui/data/cloud-plan.ts';
  import type { PlanSession } from '../state/plan-session.svelte.ts';
  import { S } from '../strings.ts';

  let { session }: { session: PlanSession } = $props();

  let items = $state.raw<PlanHistoryItem[] | null>(null);
  let failed = $state(false);
  let confirming = $state<number | null>(null);
  let busy = $state(false);
  let message = $state<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const when = new Intl.DateTimeFormat('ca', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const who = (by: string | null): string => (by === null ? S.history.unknown : by === 'laptop' || by === 'link' ? S.history.laptop : (by.split('@')[0] ?? by));

  async function load() {
    failed = false;
    const got = await session.store.history();
    if (got.ok) items = got.history;
    else failed = true;
  }

  // Again after each save (a moment later, so an editing burst asks once): the replaced plan may be a new row.
  $effect(() => {
    void session.savedJson;
    const timer = setTimeout(load, items === null ? 0 : 1500);
    return () => clearTimeout(timer);
  });

  async function restore(item: PlanHistoryItem) {
    if (confirming !== item.savedAtMs) {
      confirming = item.savedAtMs;
      return;
    }
    confirming = null;
    busy = true;
    const got = await session.store.historyPlan(item.savedAtMs);
    busy = false;
    const label = when.format(item.savedAtMs);
    if (!got.ok) message = { kind: 'error', text: S.history.restoreFailed(got.detail) };
    else message = session.restore(got.plan, item.savedAtMs) ? { kind: 'ok', text: S.history.restored(label) } : { kind: 'ok', text: S.history.same };
  }
</script>

<section class="panel surface plan-history" aria-labelledby="history-title">
  <h2 class="panel__title" id="history-title">{S.history.title}</h2>
  <p class="panel__help">{S.history.help}</p>
  <div aria-live="polite">
    {#if message}<p class="notice notice--{message.kind}">{message.text}</p>{/if}
  </div>
  {#if failed}
    <p class="notice notice--error" role="alert">{S.history.failed}</p>
    <div class="panel__actions"><button type="button" onclick={load}>{S.history.retry}</button></div>
  {:else if items === null}
    <p class="panel__help" role="status">{S.history.loading}</p>
  {:else if items.length === 0}
    <p class="panel__help">{S.history.empty}</p>
  {:else}
    <table class="plan-history__table">
      <thead>
        <tr><th scope="col">{S.history.when}</th><th scope="col">{S.history.who}</th><th scope="col">{S.history.what}</th><th scope="col"><span class="visually-hidden">{S.history.restore}</span></th></tr>
      </thead>
      <tbody>
        {#each items as item (item.savedAtMs)}
          {@const label = when.format(item.savedAtMs)}
          <tr>
            <td><time datetime={new Date(item.savedAtMs).toISOString()}>{label}</time></td>
            <td>{who(item.by)}</td>
            <td>{S.history.counts(item.rounds, item.prizes)}</td>
            <td class="plan-history__action">
              <button
                type="button"
                data-color={confirming === item.savedAtMs ? 'red' : undefined}
                disabled={busy || session.stale || session.external !== null}
                onclick={() => restore(item)}
                onblur={() => confirming === item.savedAtMs && (confirming = null)}
                aria-label={confirming === item.savedAtMs ? S.history.confirm : S.history.restoreLabel(label)}
              >{confirming === item.savedAtMs ? S.history.confirm : S.history.restore}</button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>

<style>
  @layer app {
  .plan-history__table {
    inline-size: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  .plan-history__table th,
  .plan-history__table td {
    padding: var(--space-1) var(--space-2);
    text-align: start;
    border-block-end: 1px solid var(--color-line);
  }
  .plan-history__table th {
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .plan-history__action {
    text-align: end;
  }
  }
</style>
