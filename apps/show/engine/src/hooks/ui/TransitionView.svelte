<script lang="ts">
  // The transition as a small video editor: the outgoing song and the new one at the volume they're really heard, what
  // the engine does to each, the effects and the drum, on one clock.
  import type { Block } from '../../transitions/blocks.ts';
  import { rowsOf } from '../../transitions/blocks.ts';
  import type { Tap } from '../../transitions/heard.ts';
  import { QUEUE_SIZE } from '../../transitions/queue.ts';
  import { lookOf } from '../looks.ts';
  import { drawBars, heightOf, meanOver, surfaceOf } from '../peaks.ts';
  import { nameOf, type EditorSession } from '../session.svelte.ts';
  import { MAX_LEAD_IN_SEC, setLeadIn } from '../slots.ts';
  import { startDrag } from './drag.ts';
  import SlotIcon from './SlotIcon.svelte';
  import { RECIPES } from '../../plan/recipes.ts';

  let { session }: { session: EditorSession } = $props();
  let width = $state(1);
  let canvasA = $state<HTMLCanvasElement>();
  let canvasB = $state<HTMLCanvasElement>();
  let canvasFx = $state<HTMLCanvasElement>();
  let heights = $state({ a: 0, b: 0, fx: 0 });
  let dragging = $state(false);

  const take = $derived(session.take);
  const target = $derived(session.target);
  const look = $derived(lookOf(target?.slot ?? 'best'));
  const leadIn = $derived(target ? session.leadInOf(target) : 0);
  const secPerPx = $derived(take ? (take.to - take.from) / Math.max(1, width) : 1);
  const x = (sec: number): number => (take ? (sec - take.from) / secPerPx : 0);
  const { queued } = $derived(session);

  /** The blocks of a track, each with the row it's on. Names are never cut: a short block leaves room for its own. */
  const track = (name: Block['track']): { block: Block; row: number }[] => {
    const from = take?.from ?? 0; // one that started before the first second heard is drawn from there
    const blocks = take?.blocks.filter((b) => b.track === name && b.to > from).map((b) => ({ ...b, from: Math.max(from, b.from) })) ?? [];
    const rows = rowsOf(blocks, (b) => (b.name.length * 6 + 14) * secPerPx);
    return blocks.map((block, i) => ({ block, row: rows[i] }));
  };
  const tracks = $derived({ a: track('a'), b: track('b'), fx: track('fx') });
  const rowCount = (list: { row: number }[]): number => Math.max(0, ...list.map((b) => b.row + 1));
  /** Each track's share of the height: room for its rows of blocks, and as much again for every wave. */
  const share = (list: { row: number }[], wave: number): string => `minmax(0, ${wave + 17 * rowCount(list)}fr)`;
  const heightsOf = $derived(`${share(tracks.a, 50)} ${share(tracks.b, 50)} ${share(tracks.fx, 32)} 18px`);

  $effect(() => {
    void [width, heights.a, heights.b, heights.fx];
    const heard = take?.heard;
    const level = (tap: Tap) => (a: number, b: number): number => (heard && take ? heightOf(meanOver(heard[tap], heard.perSec, a - take.from, b - take.from), loudest) : 0);
    // One scale for both songs, so the louder one looks it.
    const loudest = heard ? Math.max(1e-6, ...(['a', 'b', 'bLayers'] as const).map((tap) => heard[tap].reduce((m, v) => Math.max(m, v), 0))) : 1;
    const draw = (canvas: HTMLCanvasElement | undefined, layers: [Tap, string][]): void => {
      const surface = canvas && surfaceOf(canvas);
      if (!surface || !take) return;
      for (const [tap, color] of layers) drawBars(surface, take.from, take.to, { top: 0, bottom: surface.height }, color, level(tap));
    };
    draw(canvasA, [['aTail', '#3f4859'], ['a', '#8795ad']]);
    draw(canvasB, [['b', look.color], ['bLayers', '#eef3fb']]);
    draw(canvasFx, [['fx', '#6d5a8c']]);
  });

  function press(e: PointerEvent & { currentTarget: HTMLElement }): void {
    if (e.button === 0 && take) session.seekTake(take.from + (e.clientX - e.currentTarget.getBoundingClientRect().left) * secPerPx);
  }

  function dragLeadIn(e: PointerEvent): void {
    if (!target) return;
    const { slot } = target;
    const start = leadIn;
    const over = (then: () => void) => () => {
      dragging = false;
      then();
    };
    startDrag(e, {
      drop: over(() => session.drop()),
      cancel: over(() => session.cancelDrag()),
      move: (dx) => {
        dragging = true;
        session.preview((song) => setLeadIn(song, slot, Math.min(MAX_LEAD_IN_SEC, start - dx * secPerPx)));
      },
    });
  }

  /** What the queue has to say when nothing plays for it. */
  const status = $derived.by(() => {
    if (queued.problem) return `No transition: ${queued.problem}`;
    if (queued.waiting) return queued.waiting === 'again' ? 'Playing it again as soon as it’s ready…' : 'Playing one as soon as it’s ready…';
    if (queued.heardIsOld) return queued.freshReady ? 'The hook changed: R plays this one with the change' : 'The hook changed: getting this one ready again…';
    return '';
  });
</script>

{#snippet blocks(list: { block: Block; row: number }[])}
  <div class="blocks" style:--rows={rowCount(list)}>
    {#each list as { block, row } (block)}
      <span class="block" title={block.name} style:left="{x(block.from)}px" style:width="{Math.max(3, (block.to - block.from) / secPerPx)}px" style:--row={row}>{block.name}</span>
    {/each}
  </div>
{/snippet}

<section class="transition" aria-label="Transition" style:--c={look.color}>
  <div class="head">
    {#if take}
      <h2>{RECIPES[take.plan.recipe].name}</h2>
      <p class="feel">{RECIPES[take.plan.recipe].feel ?? ''}</p>
      {#if session.blocked}<p class="blocked">Blocked here</p>{/if}
    {:else}
      <h2 class="idle">Transitions</h2>
      <p class="feel">into <SlotIcon slot={target?.slot ?? 'best'} hollow={target?.provisional} size={11} /> {look.name}</p>
    {/if}
    <p class="status" role="status">{status}</p>
    {#if target?.avoid.length}
      <p class="avoid">Blocked into {look.name}:
        {#each target.avoid as type (type)}<button onclick={() => session.setBlocked(type, false)} title="Allow it again">{nameOf(type)} <span aria-hidden="true">×</span></button>{/each}
      </p>
    {/if}
    <span class="pips" role="img" aria-label="{queued.ready} ready" title="{queued.ready} of {QUEUE_SIZE} ready">{#each { length: QUEUE_SIZE }, i}<i class:on={i < queued.ready}></i>{/each}</span>
    <button class="go" onclick={session.copy} disabled={!take} title="Copy this transition, to paste it in a message"><kbd>C</kbd> {session.copied ? 'Copied' : 'Copy'}</button>
    <button class="go" onclick={session.next}><kbd>T</kbd> Next</button>
    <button class="go" onclick={session.again} disabled={!take} class:fresh={queued.freshReady}><kbd>R</kbd> Again</button>
  </div>

  <div class="tracks" style:--lanes={heightsOf}>
    <div class="labels">
      <span class="a">{take ? take.a.title : 'Last song'}</span>
      <span class="b">{session.open?.row.title ?? ''}</span>
      <span class="fx">Effects</span>
      <span class="drum">Drum</span>
    </div>
    <div class="lanes" bind:clientWidth={width} role="group" aria-label="Transition timeline" onpointerdown={press}>
      <div class="lane a"><canvas bind:this={canvasA} bind:clientHeight={heights.a}></canvas>{@render blocks(tracks.a)}</div>
      <div class="lane b"><canvas bind:this={canvasB} bind:clientHeight={heights.b}></canvas>{@render blocks(tracks.b)}
        {#if take && target}
          <div class="lead-in" class:suggested={target.leadInSec == null} style:left="{x(take.plan.T - leadIn)}px" style:width="{leadIn / secPerPx}px"></div>
          <button class="edge" style:left="{x(take.plan.T - leadIn)}px" aria-label="Lead-in, {leadIn.toFixed(2)} seconds"
            title={target.leadInSec == null ? 'Suggested lead-in: drag to set it' : 'Drag to change the lead-in, double-click for the suggested one'}
            onpointerdown={dragLeadIn} ondblclick={() => session.setLeadIn(target.slot, null)}><output>{leadIn.toFixed(dragging ? 2 : 1)} s</output></button>
        {/if}
      </div>
      <div class="lane fx"><canvas bind:this={canvasFx} bind:clientHeight={heights.fx}></canvas>{@render blocks(tracks.fx)}</div>
      <div class="lane drum">
        {#if take}
          {@const spins = Math.max(take.from, take.plan.spinStart)}
          <div class="spin" style:left="{x(spins)}px" style:width="{(take.plan.T - spins) / secPerPx}px"></div>
          {#each take.ticks as tick, i (i)}{#if tick.when >= take.from}<i style:left="{x(tick.when)}px"></i>{/if}{/each}
        {/if}
      </div>
      {#if take}
        <div class="landing" style:left="{x(take.plan.T)}px"><SlotIcon slot={target?.slot ?? 'best'} hollow={target?.provisional} size={12} /></div>
        <div class="playhead" class:idle={session.mode !== 'transition'} style:left="{x(session.takeHead)}px"></div>
      {:else}
        <p class="empty">Press <kbd>T</kbd> to hear one</p>
      {/if}
    </div>
  </div>
</section>
