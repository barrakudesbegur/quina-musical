<!-- A persistent transport, not a dismissible menu. It never steals focus from a level control.
     Off screen, the transport docks at the edge facing the active channel. -->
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
  let frame: HTMLDivElement, marker: HTMLDivElement, panel: HTMLDivElement;
  let docked = $state(false);
  let row: HTMLElement | null = null;
  let raf = 0;

  function move(el: HTMLElement, x: number, y: number, animate: boolean) {
    const target = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
    const origin = animate ? getComputedStyle(el).transform : '';
    el.style.transform = target;
    for (const a of el.getAnimations()) if (a.id === 'channel') a.cancel();
    if (animate && !prefersReducedMotion.current && origin !== 'none') {
      el.animate([{ transform: origin }, { transform: target }], {
        id: 'channel', duration: 300, easing: 'cubic-bezier(.22,.74,.18,1)',
      });
    }
  }

  function position(animate: boolean) {
    if (!row?.isConnected || !frame?.isConnected) return;
    const rect = row.getBoundingClientRect();
    const view = body.getBoundingClientRect();
    const h = panel.offsetHeight, w = panel.offsetWidth;
    const top = rect.top - view.top, bottom = rect.bottom - view.top;
    const x = Math.max(6, Math.min(view.width - w - 6, rect.left - view.left + (rect.width - w) / 2));
    const focus = document.activeElement;
    const active = focus && body.contains(focus) && focus.matches(':focus-visible') ? focus.getBoundingClientRect() : null;
    const coversFocus = active && active.left < view.left + x + w && active.right > view.left + x &&
      active.bottom > rect.bottom + 8 && active.top < rect.bottom + h + 16;
    const above = (coversFocus || bottom + h + 18 > view.height) && top >= h + 18;
    const outside = top < -1 || bottom > view.height + 1;
    let y = outside ? (top < 0 ? 6 : view.height - h - 8) : above ? top - h - 14 : bottom + 12;
    if (active && outside && active.bottom > view.top + y && active.top < view.top + y + h)
      y = active.top < view.top + view.height / 2 ? view.height - h - 8 : 6;
    docked = outside;
    frame.style.top = body.offsetTop + 'px';
    marker.style.width = rect.width + 16 + 'px';
    marker.style.height = rect.height + 'px';
    panel.dataset.side = outside ? 'edge' : above ? 'above' : 'below';
    move(marker, rect.left - view.left - 8, top, animate);
    move(panel, x, Math.max(4, Math.min(y, view.height - h - 8)), animate);
  }
  function follow() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => position(false));
  }
  export function reveal() {
    if (!row) return;
    const r = row.getBoundingClientRect(), view = body.getBoundingClientRect();
    if (r.top < view.top + 6 || r.bottom > view.bottom - 6 || view.height < 210)
      row.scrollIntoView({ block: view.height < 210 ? 'start' : 'center', inline: 'nearest', behavior: prefersReducedMotion.current ? 'instant' : 'smooth' });
  }
  onMount(() => {
    if (document.activeElement === document.body || !document.activeElement)
      panel.querySelector<HTMLButtonElement>('.step-index')?.focus({ preventScroll: true });
    body.addEventListener('focusin', follow);
    return () => body.removeEventListener('focusin', follow);
  });

  $effect(() => {
    const name = step, scroller = body;
    let active = true;
    let first = true;
    const watch = new ResizeObserver(() => {
      if (!first) follow();
      first = false;
    });
    // The rack is rearranged across tablet breakpoints. Observe the actual row in its new column.
    const tree = new MutationObserver(() => {
      if (row?.isConnected) return;
      row = scroller.querySelector<HTMLElement>('[data-ch="' + name + '"]');
      if (row) watch.observe(row);
      follow();
    });
    void tick().then(() => {
      if (!active) return;
      row = scroller.querySelector<HTMLElement>('[data-ch="' + name + '"]');
      if (!row) return;
      position(true);
      reveal();
      for (const el of [scroller, row, panel, ...scroller.querySelectorAll('.block')]) watch.observe(el);
      tree.observe(scroller, { childList: true, subtree: true });
      scroller.addEventListener('scroll', follow, { passive: true });
    });
    return () => {
      active = false;
      watch.disconnect();
      tree.disconnect();
      scroller.removeEventListener('scroll', follow);
      cancelAnimationFrame(raf);
    };
  });

  function select(kind: SoundTestKind | null) {
    if (kind) onkind(kind);
  }
</script>

<div class="check-frame" bind:this={frame} data-anim="channel">
  <div class="check-marker" bind:this={marker}></div>
  <div class="transport" role="group" aria-label="Prova de so" bind:this={panel}>
    <span class="visually-hidden" aria-live="polite">{S.soundTest.plays[step]} · {place?.number} de {place?.count}</span>
    <div class="transport-row">
      <button type="button" class="step-index" onclick={reveal} aria-label={'Mostra el canal ' + S.volumes.keys[step].label}
        title={S.soundTest.plays[step]}>
        {place?.number}/{place?.count}
      </button>
      <IconButton icon="chevron-left" size="s" color="snow" label="Anterior" disabled={!enabled || !place?.prev} onclick={() => select(place?.prev ?? null)} />
      <IconButton icon="chevron-right" size="s" color="gold" label="Següent" disabled={!enabled || !place?.next} onclick={() => select(place?.next ?? null)} />
      <MiniButton color="red" size="s" label="Atura" icon="stop" disabled={!enabled} onclick={() => onkind(null)} />
    </div>
    {#if docked || muted}<span class="transport-note">{S.volumes.keys[step].label}{muted ? ' · Automàtic apagat' : ''}</span>{/if}
  </div>
</div>
