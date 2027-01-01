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
  // Keep the entry sequence. A finalist already on stage isn't part of this device's unsent list.
  const entries = $derived.by(() => {
    const saved = model.pad?.chips.map(chip => chip.cardId) ?? model.finalePad?.added ?? [];
    const digits = model.pad?.digits || model.finalePad?.digits;
    return [...saved.map(S.numpad.chip), ...(digits ? ['#' + digits] : [])];
  });
  const hint = $derived.by(() => {
    if (model.showAbsent) return S.offline.check;
    if (keypad) return entries.length > 1 ? S.offline.keypadMany : S.offline.keypad;
    return remote ? S.offline.remote : S.offline.laptop;
  });
</script>

<PaperCard layout="row" class="disconnected-controls" aria-labelledby={uid}>
  <div class="fallback">
    <span class="symbol"><Icon name={remote ? 'wii-remote' : 'laptop'} alone /></span>
    <div>
      <h2 id={uid}>
        {#if model.showAbsent}
          {S.offline.showAbsent}
        {:else}
          <span class="wide">{S.offline.controls}</span>
          <span class="compact">{S.offline.compact}</span>
        {/if}
      </h2>
      {#if entries.length}
        <p class="entries"><span class="visually-hidden">{S.offline.unsent} </span>{entries.join(' · ')}</p>
      {/if}
      <p>{hint}</p>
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
      background: var(--color-cyan);
      border: var(--line-width) solid var(--color-ink);
      border-radius: var(--radius-pill);
    }

    .symbol :global(.icon) {
      width: 70%;
      height: 70%;
    }

    h2 {
      font: 950 1.5rem/1.07 var(--font-body);
      text-wrap: balance;
    }

    .compact { display: none; }

    @media (width < 48rem), (height < 28rem) {
      .wide { display: none; }
      .compact { display: inline; }
    }

    p {
      margin: var(--space-1) 0 0;
      font: 750 1.15rem/1.2 var(--font-body);
      color: var(--paper-muted);
      text-wrap: balance;
    }

    .entries {
      font-weight: 900;
      font-size: 1.25rem;
      color: var(--color-ink);
      font-variant-numeric: tabular-nums;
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
