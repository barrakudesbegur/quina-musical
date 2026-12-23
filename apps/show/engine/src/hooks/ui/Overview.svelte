<script lang="ts">
  // The whole song: its level, every hook and mark, and the part the zoomed timeline shows.
  import { peaksOf, drawSongLevel, surfaceOf } from '../peaks.ts';
  import type { EditorSession } from '../session.svelte.ts';
  import { kindOf } from '../slots.ts';
  import { lookOf } from '../looks.ts';
  import SlotIcon from './SlotIcon.svelte';

  let { session }: { session: EditorSession } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let width = $state(0);
  const duration = $derived(session.open?.buffer.duration ?? 1);
  const at = (sec: number): string => `${(sec / duration) * 100}%`;

  $effect(() => {
    void [width, session.filled];
    const surface = canvas && surfaceOf(canvas);
    const buffer = session.open?.buffer;
    if (surface && buffer) drawSongLevel(surface, peaksOf(buffer), 0, buffer.duration, { top: 0, bottom: surface.height }, '#55637a');
  });

  function press(e: PointerEvent & { currentTarget: HTMLElement }): void {
    if (e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    session.seek(((e.clientX - box.left) / box.width) * duration);
  }
</script>

<div class="overview" role="group" aria-label="The whole song" bind:clientWidth={width} onpointerdown={press}>
  <canvas bind:this={canvas}></canvas>
  <div class="window" style:left={at(session.view.from)} style:right={at(duration - session.view.to)}></div>
  {#each session.marks as mark, i (i)}
    <button class="mark" class:selected={session.selection?.kind === 'mark' && session.selection.index === i} style:left={at(mark.sec)} aria-label="Mark {i + 1}"
      onpointerdown={(e) => e.stopPropagation()} onclick={() => session.selectMark(i)}></button>
  {/each}
  {#each session.hooks.values() as hook (hook.slot)}
    <button class="pin" class:selected={session.selection?.kind === 'hook' && session.selection.slot === hook.slot} class:best={kindOf(hook.slot) === 'best'}
      style:left={at(hook.sec)} style:--c={lookOf(hook.slot).color} aria-label={lookOf(hook.slot).name}
      onpointerdown={(e) => e.stopPropagation()} onclick={() => session.selectHook(hook.slot)}><SlotIcon slot={hook.slot} hollow={hook.provisional} size={12} /></button>
  {/each}
  <div class="playhead" style:left={at(session.songHead)}></div>
</div>
