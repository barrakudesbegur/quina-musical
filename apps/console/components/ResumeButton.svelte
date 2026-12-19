<!-- One way out of Pausa everywhere, including the intro where there is no Parlem. -->
<script lang="ts">
  import { formatCountdown } from '../../../packages/rules/time.ts';
  import Button from '../../../packages/ui/components/Button.svelte';
  import ElapsedPill from '../../../packages/ui/components/ElapsedPill.svelte';
  import { ACTIONS, asDefault } from '../actions.ts';
  import { getConsole } from '../context.ts';
  import { elapsedSec } from '../logic/countdown.ts';
  import { S } from '../strings.ts';

  let { testId = 'end-pause' }: { testId?: string } = $props();
  const uid = $props.id();
  const model = getConsole();
  const pause = $derived(model.show.flow.pause);
</script>

{#if pause}
  {@const clock = formatCountdown(elapsedSec(pause.sinceMs, model.show.now))}
  <Button
    {...asDefault(ACTIONS.pauseEnd, model.defaultAction?.control === 'endPause')}
    data-testid={testId}
    aria-describedby="{uid}-elapsed"
    disabled={!model.can('pause') || model.holdLock('talk') !== null}
    onclick={() => model.act('pause', { on: false })}
  >
    <ElapsedPill text={clock} />
    <span class="visually-hidden" id="{uid}-elapsed">{S.pause.elapsed(clock)}</span>
  </Button>
{/if}
