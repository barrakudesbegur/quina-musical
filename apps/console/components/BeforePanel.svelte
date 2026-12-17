<!--
  Before the night, at the doors: when it starts, and a switch between the announcements to make
  (Announcements; the user, 17 Dec 2026) and the first round's prizes, so each fits with little or no scrolling. No tabs at the doors (the
  user, 4 Dec 2026: "Before starting the night, remove the tabs panel"): in landscape the panel takes the rest of the
  column, its prizes scrolling inside it, as the Break's do (D464). «Inici previst: 6:00 pm» and how long until it (the
  user, 4 Dec 2026: "the time until the quina starts"): whole minutes rounded up, as the Break's ring counts them, «Ara»
  at it, and once past, how late, in the Drift chip's words and colour («+3 min»; logic/doors.ts). The doors' voices that
  counted down here went on 5 Dec 2026: the presenters say those lines themselves.
-->
<script lang="ts">
  import Panel from '../../../packages/ui/components/Panel.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import { formatClock } from '../../../packages/rules/time.ts';
  import { getConsole } from '../context.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { startCountdown } from '../logic/doors.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';
  import PrizeList from './PrizeList.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import { DOORS } from '../script-text.ts';
  import Announcements from './Announcements.svelte';

  const model = getConsole();
  const uid = $props.id();
  let view = $state<'announce' | 'prizes'>('announce');
  const startAt = $derived(model.plan?.schedule.startAtMs ?? null);
  const start = $derived(startAt ? startCountdown(startAt, model.show.now) : null);
</script>

<Panel class="before-panel" title={S.before.title}>
  {#if startAt && start}
    <p class="before-panel__line" data-testid="doors-start">
      <Icon name="clock" />
      <span>{S.before.startAt} <strong>{formatClock(startAt)}</strong></span>
      {#if start.kind === 'late'}
        <Chip size="s" color="red" variant="solid" label={S.before.startLate(start.drift)} />
      {:else}
        <span class="before-panel__in" data-state={start.kind}>{start.kind === 'now' ? S.before.startNow : S.before.startIn(start.minutes)}</span>
      {/if}
    </p>
  {/if}
  <SegmentedControl
    size="s"
    semantics="tabs"
    idPrefix="{uid}-view"
    label={DOORS.label}
    options={[{ id: 'announce', label: DOORS.announce, icon: 'bell' }, { id: 'prizes', label: S.interval.prizes(S.round(roundAt(model.plan, 1), model.plan)), icon: 'gift' }]}
    value={view}
    onchange={(id) => (view = id)}
  />
  <div class="read-out" role="tabpanel" aria-labelledby="{uid}-view-{view}" data-moment="doors">
    {#if view === 'announce'}<Announcements upcoming />{:else}<PrizeList round={1} />{/if}
  </div>
</Panel>

<style>
  @layer app {
  /* A line of the doors: its icon, its words, and at its end how long until it */
  .before-panel__line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    margin: 0;
    font-weight: 700;
    text-wrap: pretty;
  }

  .before-panel__line strong {
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }

  .before-panel__in {
    color: var(--panel-muted);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .before-panel__in[data-state='now'] {
    color: var(--color-text);
    font-weight: 900;
  }
  }
</style>
