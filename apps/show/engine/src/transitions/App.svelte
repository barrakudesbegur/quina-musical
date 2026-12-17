<!--
  The transition playground (the user, 17 Dec 2026: "it would be helpful to also have a playground/tools for transitions,
  so i can test the hooks between songs and transition type"). A pair of songs, the hook of each, a type or the show's own
  pick, the Phase and the Pace: every change plays what the show would play, by the show's own engine (lab.ts).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { PHASE_NAMES, type PhaseName } from '@quina/protocol';
  import SegmentedControl from '../../../../../packages/ui/components/SegmentedControl.svelte';
  import { actionFor, releaseFocus, type KeyAction } from '../audition/keys.ts';
  import KeyButton from '../audition/KeyButton.svelte';
  import { colorsOf, computePeaks, type Colors } from '../audition/pictures.ts';
  import { drawTry } from './picture.ts';
  import { PACES, PlaygroundSession, type Asked, type Pace } from './session.svelte.ts';
  import SongPicker from './SongPicker.svelte';
  import { PHASE_WORDS, TYPES, planWords, whyImpossible } from './types.ts';

  const s = new PlaygroundSession();
  // For the browser tests and the console, as the show page's `mixer`.
  (window as Window & { playground?: PlaygroundSession }).playground = s;

  const ACTIONS: readonly KeyAction[] = [
    { key: ' ', run: s.toggle },
    { key: 'r', run: () => void s.play(true) },
    { key: 'v', run: () => void s.play() },
    { key: 'arrowdown', run: () => s.stepType(1) },
    { key: 'arrowup', run: () => s.stepType(-1) },
    { key: 's', run: s.swap },
    { key: 'b', run: s.randomB },
    { key: 'n', run: s.goOn },
    { key: 'arrowleft', run: () => s.stepHook('b', -1) },
    { key: 'arrowright', run: () => s.stepHook('b', 1) },
    { key: 'arrowleft', shift: true, run: () => s.stepHook('a', -1) },
    { key: 'arrowright', shift: true, run: () => s.stepHook('a', 1) },
    ...PHASE_NAMES.map((phase, i) => ({ key: String(i + 1), run: () => s.setPhase(phase) })),
  ];

  const aPeaks = $derived(s.a ? computePeaks(s.a.buffer) : null);
  const bPeaks = $derived(s.b ? computePeaks(s.b.buffer) : null);
  const words = $derived(s.played ? planWords(s.played.playing.plan) : []);
  const chosen = $derived(TYPES.find((t) => t.id === s.asked));
  const chance = (share: number) => (share === 0 ? `never in ${PHASE_WORDS[s.phase]}` : share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`);

  let canvas: HTMLCanvasElement | undefined = $state();
  let colors: Colors | null = null;
  let handle = 0;
  function frame(): void {
    if (canvas && s.played && aPeaks && bPeaks) {
      colors ??= colorsOf(canvas);
      drawTry(canvas, { playing: s.played.playing, a: aPeaks, b: bPeaks, now: s.playing ? s.lab.clock.audible() : Infinity }, colors);
    }
    handle = requestAnimationFrame(frame);
  }

  onMount(() => {
    window.name = 'transitions';
    s.start().catch((error: unknown) => {
      s.working = null;
      s.error = error instanceof Error ? error.message : String(error);
    });
    handle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(handle);
  });

  function onkeydown(event: KeyboardEvent): void {
    if (['Shift', 'Alt', 'Control', 'Meta', 'Tab'].includes(event.key)) return;
    if (!s.awake && s.a && s.b && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      return s.wake();
    }
    const action = event.repeat ? null : actionFor(event, ACTIONS);
    if (!action) return;
    event.preventDefault();
    action();
  }

  function scrollToChosen(node: HTMLElement, on: boolean): { update: (on: boolean) => void } {
    const show = (yes: boolean) => yes && node.scrollIntoView({ block: 'nearest' });
    show(on);
    return { update: show };
  }
</script>

<svelte:window {onkeydown} onclick={releaseFocus} />

{#snippet typeRow(id: Asked, name: string, heard: string)}
  {@const impossible = id !== 'show' && s.facts ? whyImpossible(id, s.facts) : null}
  <li>
    <button type="button" class="type" aria-current={s.asked === id || undefined} data-impossible={impossible ? '' : undefined} title={impossible ?? undefined} onclick={() => s.ask(id)} use:scrollToChosen={s.asked === id} data-testid="type-{id}">
      <span class="type__name">{name}</span>
      {#if id !== 'show'}<span class="type__chance">{impossible ? 'not this pair' : s.chances ? chance(s.chances.get(id) ?? 0) : ''}</span>{/if}
      <span class="type__heard">{heard}</span>
    </button>
  </li>
{/snippet}

<div class="tool" data-density="console">
  <header class="tool__bar">
    <h1 class="tool__title">Transitions</h1>
    <span class="tool__saving" role="status" data-testid="working">{s.working ?? (s.playing ? 'Playing' : 'Stopped')}</span>
    <nav class="tool__links" aria-label="Tools"><a href="audition.html" target="hooks">Review the hooks</a></nav>
  </header>

  <div class="tool__columns">
    <aside class="song-list" aria-label="Transition types">
      <div class="review__row">
        <KeyButton label="Type" keys="↑" shortcut="ArrowUp" onclick={() => s.stepType(-1)} />
        <KeyButton label="Type" keys="↓" shortcut="ArrowDown" onclick={() => s.stepType(1)} data-testid="next-type" />
      </div>
      <ul class="song-list__rows">
        {@render typeRow('show', 'What the show would pick', `As it draws it in ${PHASE_WORDS[s.phase]}: the % beside each type.`)}
        {#each TYPES as t (t.id)}{@render typeRow(t.id, t.name, t.heard)}{/each}
      </ul>
    </aside>

    <main class="review">
      {#if s.error}<p class="tool__alert" role="alert">{s.error}</p>{/if}
      <div class="sides">
        <SongPicker side="a" title="A, the song playing" deck={s.a} rows={s.rows} keys={['⇧ ←', '⇧ →']} onsong={(id) => s.choose('a', id)} onhook={(i) => s.chooseHook('a', i)} onstep={(n) => s.stepHook('a', n)} />
        <SongPicker side="b" title="B, the next song" deck={s.b} rows={s.rows} keys={['←', '→']} onsong={(id) => s.choose('b', id)} onhook={(i) => s.chooseHook('b', i)} onstep={(n) => s.stepHook('b', n)} />
      </div>

      <section class="review__row" aria-label="The pair">
        <KeyButton label="Swap A and B" keys="S" shortcut="S" icon="swap" onclick={s.swap} data-testid="swap" />
        <KeyButton label="Another B" keys="B" shortcut="B" icon="shuffle" onclick={s.randomB} data-testid="random-b" />
        <KeyButton label="Go on from B" keys="N" shortcut="N" icon="skip" title="B becomes the song playing, and another song comes" onclick={s.goOn} data-testid="go-on" />
      </section>

      <section class="settings" aria-label="The moment of the round">
        <div class="group">
          <h3 class="group__title" id="phase-title">Phase <kbd class="key">1</kbd>–<kbd class="key">4</kbd></h3>
          <SegmentedControl labelledby="phase-title" size="xs" sound={null} value={s.phase} options={PHASE_NAMES.map((id) => ({ id, label: PHASE_WORDS[id] }))} onchange={(id: PhaseName) => s.setPhase(id)} data-testid="phase" />
        </div>
        <div class="group">
          <h3 class="group__title" id="pace-title">Pace, seconds a song</h3>
          <SegmentedControl labelledby="pace-title" size="xs" sound={null} value={String(s.pace)} options={PACES.map((p) => ({ id: String(p), label: String(p) }))} onchange={(id: string) => s.setPace(Number(id) as Pace)} data-testid="pace" />
        </div>
        <div class="group">
          <h3 class="group__title" id="lead-title">Hear A</h3>
          <SegmentedControl labelledby="lead-title" size="xs" sound={null} value={s.lead} options={[{ id: 'short', label: 'Its last seconds' }, { id: 'whole', label: 'From its hook' }]} onchange={(id: 'short' | 'whole') => s.setLead(id)} />
        </div>
      </section>

      <section class="review__row" aria-label="Listen">
        <KeyButton label={s.playing ? 'Stop' : 'Play'} keys="Space" shortcut="Space" color="green" size="s" icon={s.playing ? 'pause' : 'play'} busy={s.working != null} onclick={s.toggle} data-testid="play" />
        <KeyButton label="Same again" keys="R" shortcut="R" size="s" icon="restart" disabled={!s.played} title="Exactly the same transition" onclick={() => void s.play(true)} data-testid="again" />
        <KeyButton label="Another take" keys="V" shortcut="V" size="s" icon="cycle" title="The same pair and type, drawn again: the engine varies each one" onclick={() => void s.play()} data-testid="take" />
        <KeyButton label="Drum’s ticks" icon="drum" pressed={s.ticks} color={s.ticks ? 'cyan' : 'navy'} onclick={() => s.setTicks(!s.ticks)} />
        <label class="volume">Volume <input type="range" min="0" max="100" step="5" value={s.volume} oninput={(e) => s.setVolume(Number(e.currentTarget.value))} /></label>
      </section>

      {#if s.played}
        <section class="result" aria-live="polite" data-testid="result">
          <h2 class="review__title" data-testid="recipe">{s.played.playing.plan.recipeName}</h2>
          {#if s.played.fellBack}<p class="result__why" data-testid="why">{s.played.fellBack}</p>{:else if s.played.take.asked == null}<p>The show’s pick.</p>{/if}
        </section>
      {:else if chosen}
        <p>{chosen.heard}</p>
      {/if}
      <section class="pictures" aria-label="What played">
        <canvas bind:this={canvas} class="pictures__try"></canvas>
        <dl class="result__facts" data-testid="facts">
          {#each words as { label, value } (label)}<div><dt>{label}</dt><dd>{value}</dd></div>{/each}
        </dl>
      </section>
    </main>
  </div>

  {#if s.a && s.b && !s.awake}
    <div class="wake"><KeyButton label="Start listening" keys="any key" color="green" size="s" icon="play" onclick={() => s.wake()} data-testid="wake" /></div>
  {/if}
</div>
