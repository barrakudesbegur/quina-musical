<script lang="ts">
  import { getConsole, getWii } from '../context.ts';
  import { WII } from '../config.ts';
  import { S } from '../strings.ts';
  let { compact = false } = $props();
  const wii = getWii();
  const model = getConsole();
  const canPair = $derived(wii.status === 'lost' || wii.status === 'disconnected');
  const low = $derived(wii.batteryLevel !== null && wii.batteryLevel < WII.batteryLow);
</script>

{#if model.stale}
  <div class="remote-feedback" class:guide={compact}>{wii.remoteUnconfirmed ? S.offline.condition : model.show.connected ? S.offline.check : S.offline.mac}</div>
{:else if !wii.anyConnected || low || wii.drops > 0}
  <div class="remote-feedback" role="status" class:guide={compact}>
    {#if !wii.anyConnected}
      {#if canPair}
        <span>Si és el primer cop, obre MacWiiPair al Mac i prem el botó vermell SYNC sota la tapa de les piles.</span>
        <button class="key" onclick={() => void wii.connect()}>Connecta el comandament</button>
      {:else if wii.status === 'unsupported'}
        <span>Segueix amb la tauleta. Per connectar el comandament, obre Quina Musical al Mac.</span>
      {/if}
    {/if}
    {#if low && wii.batteryLevel !== null}<span>{S.wii.battery(wii.batteryLevel)}. {S.wii.batteryLow}</span>{/if}
    {#if wii.drops > 0}<span data-testid="wii-drops">
        {S.wii.drops(wii.drops)}{wii.drops >= WII.dropWarnAt ? '. ' + S.wii.dropsWarn : ''}
      </span>{/if}
  </div>
{/if}
