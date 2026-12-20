<!-- Float beside the active fader. Keep the same buttons mounted as the rack moves. -->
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
  const progress = $derived(`${place.number}/${place.count}`);
  const note = $derived(muted ? ' · Automàtic apagat' : '');
  let next = $state<HTMLButtonElement>();
  let frame: HTMLDivElement, panel: HTMLDivElement;
  let docked = $state(false);

  function activeRow() {
    return body.querySelector<HTMLElement>('[data-playing][data-ch]');
  }

  export function reveal() {
    const row = activeRow();
    if (!row) return;
    const rect = row.getBoundingClientRect(), view = body.getBoundingClientRect();
    if (rect.top >= view.top + 6 && rect.bottom <= view.bottom - 6) return;
    row.scrollIntoView({
      block: view.height < 240 ? 'start' : 'center',
      inline: 'nearest', behavior: prefersReducedMotion.current ? 'instant' : 'smooth',
    });
  }

  function position(animate = false) {
    const row = activeRow();
    if (!row) return;
    const rect = row.getBoundingClientRect(), view = body.getBoundingClientRect();
    const h = panel.offsetHeight, w = panel.offsetWidth;
    const top = rect.top - view.top, bottom = rect.bottom - view.top;
    const x = Math.max(6, Math.min(view.width - w - 6, rect.left - view.left + (rect.width - w) / 2));
    const focus = document.activeElement;
    const active = focus && body.contains(focus) && focus.matches(':focus-visible') ? focus.getBoundingClientRect() : null;
    const coversFocus = (y: number) => active && active.left < view.left + x + w && active.right > view.left + x &&
      active.bottom > view.top + y - 6 && active.top < view.top + y + h + 6;

    // Leave room for the point, shadow and the fader's own highlight.
    const above = top - h - 16, below = bottom + 14;
    const outside = top < -1 || bottom > view.height + 1;
    const flip = above >= 4 && (below + h + 8 > view.height || coversFocus(below));
    let y = outside ? (top < 0 ? 6 : view.height - h - 8) : flip ? above : below;
    y = Math.max(4, Math.min(y, view.height - h - 8));
    let edge = outside;
    if (active && coversFocus(y)) {
      edge = true;
      y = active.top < view.top + view.height / 2 ? view.height - h - 8 : 6;
    }
    docked = edge;
    frame.style.top = body.offsetTop + 'px';
    panel.dataset.side = edge ? 'edge' : flip ? 'above' : 'below';
    const target = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0px)`;
    if (target === panel.style.transform) return;
    const origin = animate && panel.style.transform ? getComputedStyle(panel).transform : null;
    for (const animation of panel.getAnimations()) if (animation.id === 'channel') animation.cancel();
    panel.style.transform = target;
    if (origin && !prefersReducedMotion.current)
      panel.animate([{ transform: origin }, { transform: target }], { id: 'channel', duration: 220, easing: 'cubic-bezier(.22,.74,.18,1)' });
  }

  onMount(() => {
    const focus = document.activeElement;
    if (!focus || focus === document.body || !body.contains(focus)) next?.focus();
    const follow = () => position();
    const resize = new ResizeObserver(entries => {
      if (entries.some(entry => entry.target === body)) reveal();
      follow();
    });
    resize.observe(body);
    resize.observe(panel);
    body.addEventListener('focusin', follow);
    body.addEventListener('scroll', follow, { passive: true });
    return () => {
      resize.disconnect();
      body.removeEventListener('focusin', follow);
      body.removeEventListener('scroll', follow);
    };
  });

  $effect(() => {
    // The rack can change shape while the same channel is active (e.g. the Spotify section opens).
    let current = true;
    const layout = new ResizeObserver(() => position());
    if (step && body) void tick().then(() => {
      if (!current) return;
      position(true);
      reveal();
      for (const block of body.querySelectorAll('.block')) layout.observe(block);
    });
    return () => {
      current = false;
      layout.disconnect();
    };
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
<div class="check-frame" bind:this={frame} data-anim="channel">
  <div class="transport" role="group" aria-label="Prova de so" bind:this={panel}>
    <span class="visually-hidden" aria-live="polite" aria-atomic="true">{S.soundTest.plays[step]} · {place.number} de {place.count}{note}</span>
    <div class="transport-row">
      <button type="button" class="step-index" onclick={reveal} aria-label={progress + ' · Mostra el canal ' + S.volumes.keys[step].label}
        title={S.soundTest.plays[step]}>
        {progress}
      </button>
      <IconButton icon="chevron-left" size="s" color="snow" label="Anterior" aria-keyshortcuts="ArrowLeft"
        disabled={!enabled || !place.prev} onclick={() => select(place.prev)} />
      <IconButton bind:element={next} icon="chevron-right" size="s" color="gold" label="Següent" aria-keyshortcuts="ArrowRight Enter"
        aria-disabled={!enabled || !place.next} onclick={() => select(place.next)} />
      <MiniButton color="red" size="s" label="Atura" icon="stop" disabled={!enabled} onclick={() => onkind(null)} />
    </div>
    {#if docked || muted}
      <span class="transport-note">{S.volumes.keys[step].label}{note}</span>
    {/if}
  </div>
</div>
