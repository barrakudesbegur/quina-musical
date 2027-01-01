<!-- The banner announces the dropped connection once. This fallback stays over the disabled controls
     without moving focus out of the guide, a settings dialog or a winner's draft. -->
<script lang="ts">
  import PaperCard from '../../../packages/ui/components/PaperCard.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import { getConsole, getWii } from '../context.ts';
  import { S } from '../strings.ts';

  const model = getConsole();
  const wii = getWii();
  const uid = $props.id();
  // The number typed into a disconnected tablet stays local. A Wii press cannot confirm it.
  const keypad = $derived(!!(model.pad || model.finalePad));
  const remote = $derived(!keypad && wii.remoteUnconfirmed);
</script>

<PaperCard layout="row" class="disconnected-controls" aria-labelledby={uid}>
  <div class="fallback" data-remote={remote || undefined}>
    <span class="symbol"><Icon name={remote ? 'wii-remote' : 'wifi-off'} alone /></span>
    <div>
      <h2 id={uid}>{remote ? S.offline.remote : S.offline.controls}</h2>
      <p>{remote ? S.offline.condition : model.show.connected ? S.offline.check : keypad ? S.offline.keypad : S.offline.mac}</p>
    </div>
  </div>
</PaperCard>

<style>
  @layer app {
    .fallback {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }

    .symbol {
      display: grid;
      place-items: center;
      flex: none;
      width: 3.75rem;
      aspect-ratio: 1;
      background: var(--color-red-bright);
      border: var(--line-width) solid var(--color-ink);
      border-radius: var(--radius-pill);
    }

    [data-remote] .symbol {
      background: var(--color-cyan);
    }

    .symbol :global(.icon) {
      width: 70%;
      height: 70%;
    }

    h2 {
      font: 950 1.5rem/1.07 var(--font-body);
      text-wrap: balance;
    }

    p {
      margin: var(--space-1) 0 0;
      font: 750 1.15rem/1.2 var(--font-body);
      color: var(--paper-muted);
      text-wrap: pretty;
    }

    @media (width < 62rem) {
      .fallback { gap: var(--space-2); }
      .symbol { width: 3rem; }
      h2 { font-size: 1.2rem; }
      p { font-size: 1rem; }
    }

    @media (width < 23rem) {
      .symbol { width: 2.5rem; }
      h2 { font-size: 1.0625rem; }
      p { font-size: .9375rem; }
    }
  }
</style>
