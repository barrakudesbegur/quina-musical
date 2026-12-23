<script lang="ts">
  // The zoomed timeline: the wave with the voice in it, the bars and beats, and the hooks and marks to drag. A hook is one
  // object: its landing, and the lead-in before it.
  import { drawBars, drawSongLevel, heightOf, meanOver, peaksOf, surfaceOf } from '../peaks.ts';
  import { lookOf } from '../looks.ts';
  import type { EditorSession } from '../session.svelte.ts';
  import { MAX_LEAD_IN_SEC, moveMark, nearest, place, setLeadIn, snap, type PlacedHook } from '../slots.ts';
  import { clockText, lengthOf, panned, rulerStep, wheelNavigation, zoomed } from '../view.ts';
  import { startDrag } from './drag.ts';
  import SlotIcon from './SlotIcon.svelte';

  let { session }: { session: EditorSession } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let width = $state(1);
  /** What is under the pointer, for its readout. */
  let dragging = $state<string | null>(null);
  const RULER_PX = 18;
  /** Room for a mark's «2025 alternate»: closer to the next mark than this, it would be written over it. */
  const WAS_PX = 95;
  /** Quieter than this is the separation's noise, not singing. */
  const SINGS_DB = -40;

  const view = $derived(session.view);
  const secPerPx = $derived(lengthOf(view) / Math.max(1, width));
  const x = (sec: number): number => (sec - view.from) / secPerPx;
  const selectedSlot = $derived(session.selection?.kind === 'hook' ? session.selection.slot : null);
  const selectedMark = $derived(session.selection?.kind === 'mark' ? session.selection.index : null);
  const duration = $derived(session.open?.buffer.duration ?? 1);

  $effect(() => {
    void [width, session.filled];
    const surface = canvas && surfaceOf(canvas);
    const { open, analysis } = session;
    if (!surface || !open || !analysis) return;
    const { g, height, ratio } = surface;
    const { from, to } = view;
    const px = (sec: number): number => Math.round((sec - from) / secPerPx) * ratio;
    const box = { top: RULER_PX * ratio, bottom: height };

    // The bars, every fourth one from the best hook stronger, and the beats while they have room.
    const best = session.hooks.get('best');
    const bestBar = best ? nearest(analysis.downbeats, best.sec) : 0;
    const beatPx = analysis.tempo.barSecMedian / analysis.tempo.beatsPerBar / secPerPx;
    const barPx = beatPx * analysis.tempo.beatsPerBar;
    if (beatPx > 7) {
      g.fillStyle = '#222833';
      for (const beat of analysis.beats) if (beat >= from && beat <= to) g.fillRect(px(beat), box.top, ratio, height);
    }
    for (const [i, bar] of analysis.downbeats.entries()) {
      const phrase = (i - bestBar) % 4 === 0;
      if (bar < from || bar > to || (!phrase && barPx < 7)) continue;
      g.fillStyle = phrase ? '#4a566b' : '#323b4a';
      g.fillRect(px(bar), box.top, ratio, height);
    }

    const peaks = peaksOf(open.buffer);
    drawSongLevel(surface, peaks, from, to, box, '#4c5b74');
    const { levels } = open;
    if (levels) {
      drawBars(surface, from, to, box, '#dfe7f5', (a, b) => {
        const db = meanOver(levels.vocals, 1 / levels.hopSec, a, b);
        return db < SINGS_DB || db === 0 ? 0 : heightOf(10 ** (db / 20), peaks.loudest) * 0.9;
      });
    }

    g.font = `${10 * ratio}px ui-sans-serif, system-ui, sans-serif`;
    g.textBaseline = 'middle';
    const step = rulerStep(secPerPx);
    for (let t = Math.ceil(from / step) * step; t <= to; t += step) {
      g.fillStyle = '#3a4353';
      g.fillRect(px(t), box.top - 5 * ratio, ratio, 5 * ratio);
      g.fillStyle = '#8b97ab';
      g.fillText(clockText(t, step < 1 ? 1 : 0), px(t) + 4 * ratio, (RULER_PX / 2) * ratio);
    }
  });

  const navigate = (node: HTMLElement) => wheelNavigation(node, {
    pan: (fraction) => session.look(panned(session.view, duration, fraction * lengthOf(session.view))),
    zoom: (factor, fraction) => session.look(zoomed(session.view, duration, factor, fraction)),
  });

  function press(e: PointerEvent & { currentTarget: HTMLElement }): void {
    if (e.button === 0) session.seek(view.from + (e.clientX - e.currentTarget.getBoundingClientRect().left) * secPerPx);
  }

  const over = { drop: () => { dragging = null; session.drop(); }, cancel: () => { dragging = null; session.cancelDrag(); } };

  function dragHook(e: PointerEvent, { slot, sec }: PlacedHook): void {
    session.select({ kind: 'hook', slot });
    startDrag(e, {
      ...over,
      move: (dx, m) => {
        dragging = slot;
        session.preview((song) => place(song, slot, sec + dx * secPerPx, { free: m.metaKey }));
      },
    });
  }

  function dragLeadIn(e: PointerEvent, hook: PlacedHook): void {
    const start = session.leadInOf(hook);
    session.select({ kind: 'hook', slot: hook.slot });
    startDrag(e, {
      ...over,
      move: (dx) => {
        dragging = `${hook.slot} lead-in`;
        session.preview((song) => setLeadIn(song, hook.slot, Math.min(MAX_LEAD_IN_SEC, start - dx * secPerPx)));
      },
    });
  }

  function dragMark(e: PointerEvent, index: number, sec: number): void {
    let to = sec;
    startDrag(e, {
      cancel: over.cancel,
      click: () => session.selectMark(index),
      drop: () => {
        dragging = null;
        session.dropMark(to);
      },
      move: (dx, m) => {
        dragging = `mark ${index}`;
        const at = sec + dx * secPerPx;
        session.preview((song) => moveMark(song, index, (to = m.metaKey ? at : snap(song.analysis, at))));
      },
    });
  }
</script>

<div class="timeline" role="group" aria-label="Zoomed timeline" bind:clientWidth={width} onpointerdown={press} {@attach navigate}>
  <canvas bind:this={canvas}></canvas>
  {#each session.marks as mark, i (i)}
    {#if x(mark.sec) > -80 && x(mark.sec) < width + 20}
      <button class="mark" class:selected={selectedMark === i} class:dragging={dragging === `mark ${i}`} style:left="{x(mark.sec)}px" aria-label="Mark {i + 1}"
        onpointerdown={(e) => dragMark(e, i, mark.sec)}>
        {#if mark.was && x(session.marks[i + 1]?.sec ?? Infinity) - x(mark.sec) > WAS_PX}<span class="was">2025 {mark.was}</span>{/if}
      </button>
    {/if}
  {/each}
  {#each session.hooks.values() as hook (hook.slot)}
    {@const look = lookOf(hook.slot)}
    {@const leadIn = session.leadInOf(hook)}
    {@const selected = selectedSlot === hook.slot}
    {#if x(hook.sec) > -80 && x(hook.sec - leadIn) < width + 20}
      <div class="hook" class:selected class:provisional={hook.provisional} style:left="{x(hook.sec)}px" style:--c={look.color}>
        <div class="lead-in" class:suggested={hook.leadInSec == null} style:width="{leadIn / secPerPx}px"></div>
        <button class="edge" style:right="{leadIn / secPerPx}px" aria-label="Lead-in of {look.name}, {leadIn.toFixed(2)} seconds"
          title={hook.leadInSec == null ? 'Suggested lead-in: drag to set it' : 'Drag to change the lead-in, double-click for the suggested one'}
          onpointerdown={(e) => dragLeadIn(e, hook)} ondblclick={() => session.setLeadIn(hook.slot, null)}>
          {#if selected || dragging === `${hook.slot} lead-in`}<output>{leadIn.toFixed(dragging ? 2 : 1)} s</output>{/if}
        </button>
        <button class="landing" aria-label={look.name} onpointerdown={(e) => dragHook(e, hook)}>
          <span class="flag"><SlotIcon slot={hook.slot} hollow={hook.provisional} />{#if dragging === hook.slot}<output>{clockText(hook.sec, 2)}</output>{/if}</span>
        </button>
      </div>
    {/if}
  {/each}
  {#if session.open?.levels}<p class="legend"><i></i>voice</p>{/if}
  <div class="playhead" style:left="{x(session.songHead)}px"></div>
</div>
