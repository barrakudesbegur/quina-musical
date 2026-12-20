<!-- Keep the transport in one place while the rack scrolls to the channel being heard. -->
<script lang="ts">
  import { tick, onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { AutoSounds, SoundTestKind } from '@quina/protocol';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import { soundTestPlace, soundTestAutoOff } from '../logic/sound-test.ts';
  import { S } from '../strings.ts';

  let { body, step, auto, enabled, onkind }: {
    body: HTMLElement;
    step: SoundTestKind;
    auto: Readonly<AutoSounds>;
    enabled: boolean;
    onkind: (step: SoundTestKind | null) => void;
  } = $props();
  const place = $derived(soundTestPlace(step));
  const muted = $derived(soundTestAutoOff(step, auto));
  let next = $state<HTMLButtonElement>();
  let panel: HTMLDivElement;

  export function reveal() {
    body.querySelector<HTMLElement>('[data-playing][data-ch]')?.scrollIntoView({
      block: 'nearest', inline: 'nearest', behavior: prefersReducedMotion.current ? 'instant' : 'smooth',
    });
  }

  onMount(() => {
    const resize = new ResizeObserver(reveal);
    resize.observe(body);
    const focus = document.activeElement;
    if (!focus || focus === document.body || !body.contains(focus)) next?.focus();
    return () => resize.disconnect();
  });
  $effect(() => {
    // Let the rack render its new active channel before measuring it.
    if (step && body) void tick().then(reveal);
  });

  export function audition(kind: SoundTestKind) {
    next?.focus();
    select(kind);
  }

  function select(kind: SoundTestKind | null) {
    if (enabled && kind) onkind(kind);
  }

  function navigate(e: KeyboardEvent) {
    if (!enabled || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const target = e.composedPath()[0];
    if (!(target instanceof HTMLElement)) return;
    // Buttons keep native Enter and Space. Sliders keep all four arrows.
    const free = target === document.body || target === body || target === panel.closest('dialog');
    const transport = panel.contains(target);
    if (e.key === 'Enter' && transport && e.repeat) return e.preventDefault();
    if (e.key === 'Enter' && (free || (body.contains(target) && target.matches('input[type=range]')))) {
      e.preventDefault();
      if (!e.repeat) select(place.next);
    } else if ((free || transport) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const kind = e.key === 'ArrowLeft' ? place.prev : place.next;
      if (!kind) return;
      e.preventDefault();
      if (!e.repeat) select(kind);
    }
  }
</script>

<svelte:window onkeydown={navigate} />
<div class="check-frame" role="group" aria-label="Prova de so" bind:this={panel}>
  <button type="button" class="step-index" onclick={reveal} aria-live="polite" aria-atomic="true">
    <span>{place.number}/{place.count}</span>
    <strong>{S.volumes.keys[step].label}</strong>
    <small>{muted ? 'Automàtic apagat' : S.soundTest.plays[step]}</small>
  </button>
  <div class="transport-row">
    <IconButton icon="chevron-left" size="s" color="snow" label="Anterior" aria-keyshortcuts="ArrowLeft"
      disabled={!enabled || !place.prev} onclick={() => select(place.prev)} />
    <IconButton bind:element={next} icon="chevron-right" size="s" color="gold" label="Següent" aria-keyshortcuts="ArrowRight Enter"
      aria-disabled={!enabled || !place.next} onclick={() => select(place.next)} />
    <MiniButton color="red" size="s" label="Atura" icon="stop" disabled={!enabled} onclick={() => onkind(null)} />
  </div>
  <span class="key-hint">← → · Retorn per avançar</span>
</div>
