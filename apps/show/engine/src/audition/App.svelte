<!--
  The quick review of the hooks (U56, the user, 17 Dec 2026: "how do i check them? last year i had a page i could listen
  the songs and manage the hooks"). It plays the open song's hook from a few seconds before it; Enter approves it and the
  next song not reviewed yet plays. Every action is a button with its key on it. The rules are review.ts's, the saves
  review-session.svelte.ts's; one song's other settings are on audition-song.html.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import Chip from '../../../../../packages/ui/components/Chip.svelte';
  import Cover from '../../../../../packages/ui/components/Cover.svelte';
  import SegmentedControl from '../../../../../packages/ui/components/SegmentedControl.svelte';
  import { actionFor, releaseFocus, type KeyAction } from './keys.ts';
  import KeyButton from './KeyButton.svelte';
  import { Glide, reducedMotion } from './glide.ts';
  import { closeSpan, colorsOf, peaksOf, drawBars, drawSong, type Colors } from './pictures.ts';
  import { ALTERNATES, barSecAt, candidateState, dragSec, gridShiftSec, landingSec, matches, offsetBeats, offsetWords, type CandidateState, type Filter, type Snap, type SongStatus } from './review.ts';
  import { ALTERNATE_TAG } from '../plan/hook-tags.ts';
  import { ReviewSession } from './review-session.svelte.ts';

  const s = new ReviewSession();
  const STATUS: Record<SongStatus, { label: string; color: 'green' | 'gold' | 'grey' }> = {
    approved: { label: 'Approved', color: 'green' },
    later: { label: 'Later', color: 'gold' },
    todo: { label: 'Not reviewed', color: 'grey' },
    out: { label: 'Out of the show', color: 'grey' },
  };
  /** Each kept candidate's state (GLOSSARY: Best hook, Alternate hook, Reserve hook), as a chip on it; a rejected one is struck through. */
  const KEPT: Record<Exclude<CandidateState, 'rejected' | null>, { label: string; color: 'green' | 'cyan' | 'purple'; variant: 'solid' | 'subtle' }> = {
    best: { label: 'Best', color: 'green', variant: 'solid' },
    alternate: { label: 'Alternate', color: 'cyan', variant: 'solid' },
    reserve: { label: 'Reserve', color: 'purple', variant: 'subtle' },
  };

  const ACTIONS: readonly KeyAction[] = [
    { key: 'enter', run: s.approve },
    { key: 'x', run: s.reject },
    { key: 'n', run: s.later },
    { key: 'm', run: s.mark },
    { key: 'm', shift: true, run: s.switchMark },
    { key: 'z', run: s.undo },
    { key: ' ', run: s.toggle },
    { key: 'r', run: s.replay },
    { key: 'l', run: s.landFromSilence },
    { key: 'c', run: () => s.setMarks(!s.marks) },
    { key: 'arrowleft', run: () => s.stepCandidate(-1) },
    { key: 'arrowright', run: () => s.stepCandidate(1) },
    { key: 'arrowleft', shift: true, run: () => s.nudgeBars(-1) },
    { key: 'arrowright', shift: true, run: () => s.nudgeBars(1) },
    { key: 'arrowleft', alt: true, run: () => s.nudgeBeats(-1) },
    { key: 'arrowright', alt: true, run: () => s.nudgeBeats(1) },
    { key: 'arrowup', run: () => s.step(-1) },
    { key: 'arrowdown', run: () => s.step(1) },
    { key: 'h', run: () => s.hookAt() },
    { key: 'backspace', run: s.resetNudge },
    { key: ',', run: () => s.nudgePickup(-1) },
    { key: '.', run: () => s.nudgePickup(1) },
    { key: 't', run: () => tryIt() },
  ];

  let whole: HTMLCanvasElement | undefined = $state();
  let close: HTMLCanvasElement | undefined = $state();
  let colors: Colors | null = null;
  // A streamed song's peaks come in with its seconds (pictures.ts refreshPeaks): the whole song's picture fills in behind.
  const peaks = $derived(s.song ? peaksOf(s.song.buffer) : null);
  const status = $derived(s.song ? (s.statuses.get(s.song.row.id) ?? 'todo') : null);
  const listed = $derived(s.rows.filter((r) => matches(s.filter, s.statuses.get(r.id) ?? 'todo') || r.id === s.song?.row.id));
  const landsAt = $derived(s.analysis ? landingSec(s.analysis, s.landing) : 0);
  const filters = $derived([
    { id: 'todo' as const, label: `To review ${s.progress.todo}` },
    { id: 'later' as const, label: `Later ${s.progress.later}` },
    { id: 'all' as const, label: `All ${s.rows.length}` },
  ]);

  /** The transition playground with this song landing on this hook, as it is now. */
  const tryUrl = $derived(s.song ? `transitions.html?b=${s.song.row.id}&beat=${s.landing.beat}&pickup=${s.landing.pickupBeats}` : 'transitions.html');
  /** In its own tab, so a hook being moved here stays as it is. */
  const tryIt = () => {
    s.halt();
    window.open(tryUrl, 'transitions');
  };

  /** What «M» and ⇧M do to the candidate heard now. */
  const heard = $derived(s.current ? candidateState(s.override, s.current.id) : null);
  const alternates = $derived(Object.values(s.override.autoHooks ?? {}).filter((d) => d.tag === ALTERNATE_TAG).length);
  const markLabel = $derived(heard === 'alternate' || heard === 'reserve' ? 'Unmark' : alternates < ALTERNATES ? 'Mark alternate' : 'Mark reserve');

  /** The hook's distance from the candidate's own place, in words («+1 beat»). */
  const offsetText = $derived(s.analysis ? offsetWords(s.offset, s.analysis.tempo.beatsPerBar) : '');

  const time = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const beats = (n: number) => (n === 0 ? 'none' : `${n} ${n === 1 ? 'beat' : 'beats'}`);

  // ---------------------------------------------------------------------------------------- the pictures, moving
  // The hook, the bars and the candidates' marker glide to where a key, a click or a drop put them; a new song (or a
  // hook too far to slide to) fades in from the side it comes from. README › "The quick review of the hooks" › Animations.
  const GLIDE_MS = 200;
  const GLIDE_MAX_MS = 320;
  const MARKER_MS = 260;
  /** Where the bars' picture draws the hook (its middle stays on it), the bars' shift, and the whole song's marker. */
  const hookGlide = new Glide();
  const gridGlide = new Glide();
  const markerGlide = new Glide();
  let drawnSong: number | null = null;
  /** The span last drawn, so a click or a drag reads the picture as it was seen. */
  let shown = { from: 0, to: 1 };
  let songHeader: HTMLElement | undefined = $state();

  /** A picture comes in from the side it moves to (`side` −1: from the left), or only fades in with less motion. */
  function arrive(el: Element | undefined, side: number): void {
    if (!el) return;
    const keyframes = reducedMotion() ? [{ opacity: 0.35 }, { opacity: 1 }] : [{ opacity: 0.2, translate: `${side * 28}px 0` }, { opacity: 1, translate: '0 0' }];
    el.animate(keyframes, { duration: reducedMotion() ? 150 : 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }

  /** Point the glides at what the page holds now. */
  function follow(now: number): void {
    const { song, analysis } = s;
    if (!song || !analysis) return;
    const target = live ? live.sec : landsAt;
    const grid = live ? gridGlide.target : gridShiftSec(analysis, s.landing);
    if (drawnSong !== song.row.id) {
      const before = s.rows.findIndex((r) => r.id === drawnSong);
      const side = before < 0 ? 0 : s.rows.findIndex((r) => r.id === song.row.id) < before ? -1 : 1;
      hookGlide.jump(target);
      gridGlide.jump(grid);
      markerGlide.jump(landsAt);
      if (drawnSong != null) [whole, close, songHeader].forEach((el) => arrive(el, side));
      drawnSong = song.row.id;
      return;
    }
    if (live) hookGlide.jump(target); // the wave follows the hand; the bars stay as they are
    else if (target !== hookGlide.target || grid !== gridGlide.target) {
      const distance = Math.abs(target - hookGlide.value(now));
      const bar = barSecAt(analysis, s.landing);
      if (reducedMotion() || distance > 12 * bar) {
        if (distance > 0.01) arrive(close, Math.sign(target - hookGlide.value(now)));
        hookGlide.jump(target);
        gridGlide.jump(grid);
      } else {
        const ms = Math.min(GLIDE_MAX_MS, GLIDE_MS + (distance / bar) * 15);
        hookGlide.go(target, now, ms);
        gridGlide.go(grid, now, ms);
      }
    }
    if (landsAt !== markerGlide.target) {
      if (reducedMotion()) markerGlide.jump(landsAt);
      else markerGlide.go(landsAt, now, MARKER_MS);
    }
  }

  function frame(now: number): void {
    const { song, analysis } = s;
    if (song && analysis && peaks && whole && close) {
      colors ??= colorsOf(whole);
      follow(now);
      const position = live?.moved ? live.sec : s.position(); // while dragged, what is heard is under the hook line
      const hookSec = hookGlide.value(now);
      const barSec = barSecAt(analysis, s.landing);
      shown = closeSpan(hookSec, barSec, position, song.buffer.duration);
      const picture = { analysis, peaks, candidates: song.candidates, current: s.candidate, landing: s.landing, position, hookSec };
      drawSong(whole, { ...picture, hookSec: markerGlide.value(now) }, colors);
      const ghost = live?.moved ? s.snapped(live.sec, live.snap) : null;
      const bpb = analysis.tempo.beatsPerBar;
      drawBars(close, picture, {
        ...shown,
        gridDelta: gridGlide.value(now) - gridShiftSec(analysis, s.landing),
        hookLabel: offsetText ? `Hook ${offsetText}` : 'Hook',
        ghost: ghost && { sec: landingSec(analysis, ghost), label: offsetWords(s.offset + offsetBeats(s.landing, ghost), bpb) || 'Its place' },
      }, (s.landing.pickupBeats * barSec) / bpb, colors);
    }
    handle = requestAnimationFrame(frame);
  }
  let handle = 0;

  // ---------------------------------------------------------------------------------------- dragging the wave
  // Press and drag the bars' picture (or swipe it sideways with two fingers): the wave follows under the hook line, the
  // song is heard in short grains where it passes, and on release the hook lands on the nearest bar line (⌥: the nearest
  // beat) and plays from before it. A click without a drag keeps the click's «hook on the nearest bar».
  const DRAG_PX = 4;
  const GRAIN_MS = 45;
  const WHEEL_IDLE_MS = 250;
  interface Live {
    kind: 'pointer' | 'wheel';
    pointer: number;
    x0: number;
    startSec: number;
    secPerPx: number;
    sec: number;
    moved: boolean;
    snap: Snap;
    grainAt: number;
    grainSec: number;
  }
  let live: Live | null = null;
  let dragging = $state(false);
  /** A drag ends in a click event too: that one is not a click. */
  let dragged = false;
  let wheelTimer: ReturnType<typeof setTimeout> | undefined;

  function begin(kind: Live['kind'], pointer: number, x0: number): Live | null {
    if (!s.song || !s.current || !close) return null;
    return { kind, pointer, x0, startSec: landsAt, secPerPx: (shown.to - shown.from) / close.clientWidth, sec: landsAt, moved: false, snap: 'bar', grainAt: 0, grainSec: landsAt };
  }

  /** The wave under the hook line is now at `sec`: draw it there, and let it be heard. */
  function slide(l: Live, sec: number): void {
    if (!s.song) return;
    if (!l.moved) {
      l.moved = true;
      dragging = true;
      s.halt();
    }
    l.sec = Math.min(s.song.buffer.duration, Math.max(0, sec));
    const now = performance.now();
    if (now - l.grainAt < GRAIN_MS || Math.abs(l.sec - l.grainSec) < 0.004) return;
    // Vinyl: the grain is as fast as the hand, within reason.
    const speed = l.grainAt ? Math.abs(l.sec - l.grainSec) / ((now - l.grainAt) / 1000) : 1;
    s.scrub(l.sec, Math.min(2, Math.max(0.5, speed)));
    l.grainAt = now;
    l.grainSec = l.sec;
  }

  function drop(l: Live): void {
    live = null;
    dragging = false;
    clearTimeout(wheelTimer);
    if (l.moved) s.dropAt(l.sec, l.snap);
  }

  /** The wave back where it was, nothing moved (Esc, or the browser took the pointer). */
  function cancel(): void {
    dragged = live?.moved ?? false;
    live = null;
    dragging = false;
    clearTimeout(wheelTimer);
  }

  function onpointerdown(event: PointerEvent): void {
    dragged = false;
    if (event.button !== 0 || live || !close) return;
    live = begin('pointer', event.pointerId, event.clientX);
    if (live) close.setPointerCapture(event.pointerId);
  }

  function onpointermove(event: PointerEvent): void {
    if (live?.kind !== 'pointer' || event.pointerId !== live.pointer) return;
    const dx = event.clientX - live.x0;
    if (!live.moved && Math.abs(dx) < DRAG_PX) return;
    live.snap = event.altKey ? 'beat' : 'bar';
    slide(live, dragSec(live.startSec, dx, live.secPerPx, Infinity));
  }

  function onpointerup(event: PointerEvent): void {
    if (live?.kind !== 'pointer' || event.pointerId !== live.pointer) return;
    dragged = live.moved;
    live.snap = event.altKey ? 'beat' : 'bar';
    drop(live);
  }

  /** A two-finger swipe sideways on a trackpad (a wheel's sideways turn): the same as a drag, dropped when it stops. */
  function onwheel(event: WheelEvent): void {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || live?.kind === 'pointer') return;
    event.preventDefault(); // nor Chrome's swipe back a page
    live ??= begin('wheel', -1, 0);
    if (!live) return;
    const l = live;
    l.snap = event.altKey ? 'beat' : 'bar';
    slide(l, l.sec + event.deltaX * (event.deltaMode === 1 ? 16 : 1) * l.secPerPx);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => live === l && drop(l), WHEEL_IDLE_MS);
  }

  /** The bars' picture listens to sideways swipes itself, so it can keep them from scrolling or going back a page. */
  function swipes(node: HTMLCanvasElement): { destroy: () => void } {
    node.addEventListener('wheel', onwheel, { passive: false });
    return { destroy: () => node.removeEventListener('wheel', onwheel) };
  }

  onMount(() => {
    window.name = 'hooks'; // the playground's links come back to this tab
    s.start().catch((error: unknown) => (s.error = error instanceof Error ? error.message : String(error)));
    handle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(handle);
  });

  function onkeydown(event: KeyboardEvent): void {
    if (live) {
      // While dragging, ⌥ picks the beats and Esc puts the wave back; no other key.
      live.snap = event.altKey ? 'beat' : 'bar';
      if (event.key === 'Escape') cancel();
      return event.preventDefault();
    }
    if (['Shift', 'Alt', 'Control', 'Meta', 'Tab'].includes(event.key)) return;
    if (!s.awake && s.song && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      return s.wake();
    }
    const action = actionFor(event, ACTIONS, s.undo);
    if (!action) return;
    event.preventDefault();
    // A key held down moves the hook on, but decides once.
    if (!event.repeat || event.key.startsWith('Arrow')) action();
  }

  /** Where across its picture a click fell, 0 to 1. */
  const share = (event: MouseEvent, canvas: HTMLCanvasElement) => (event.clientX - canvas.getBoundingClientRect().left) / canvas.clientWidth;

  function scrollToOpen(node: HTMLElement, open: boolean): { update: (open: boolean) => void } {
    const show = (on: boolean) => on && node.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' });
    show(open);
    return { update: show };
  }
</script>

<svelte:window
  {onkeydown}
  onkeyup={(event) => live && (live.snap = event.altKey ? 'beat' : 'bar')}
  onclick={releaseFocus}
  onbeforeunload={(event) => s.saving > 0 && event.preventDefault()}
/>

<div class="tool" data-density="console">
  <header class="tool__bar">
    <h1 class="tool__title">Hooks</h1>
    <div class="tool__progress">
      <progress class="tool__meter" max={Math.max(1, s.progress.total)} value={s.progress.approved} aria-label="Songs approved"></progress>
      <span data-testid="progress"><strong>{s.progress.approved} of {s.progress.total}</strong> approved{s.progress.later ? ` · ${s.progress.later} for later` : ''}</span>
    </div>
    <span class="tool__saving" data-testid="saving">{s.saving > 0 ? 'Saving…' : s.pending > 0 ? `Pendent de desar (${s.pending})` : 'All saved'}</span>
    <label class="volume">Volume <input type="range" min="0" max="1" step="0.05" value={s.volume} oninput={(e) => s.setVolume(Number(e.currentTarget.value))} /></label>
    <nav class="tool__links" aria-label="Tools">
      <a href={tryUrl} target="transitions" onclick={() => s.halt()}>Transitions</a>
      <a href={s.song ? `audition-song.html?song=${s.song.row.id}` : 'audition-song.html'}>All of this song’s settings</a>
    </nav>
  </header>

  <div class="tool__columns">
    <aside class="song-list" aria-label="Songs">
      <SegmentedControl options={filters} value={s.filter} label="Which songs" size="xs" weights={[1.45, 1, 1]} sound={null} onchange={(id: Filter) => s.setFilter(id)} data-testid="filter" />
      <ul class="song-list__rows">
        {#each listed as row (row.id)}
          {@const state = s.statuses.get(row.id) ?? 'todo'}
          <li>
            <button type="button" class="song-list__row" data-status={state} aria-current={row.id === (s.opening ?? s.song?.row.id) || undefined} onclick={() => s.open(row.id)} use:scrollToOpen={row.id === s.song?.row.id}>
              <Cover songId={row.id} size={36} />
              <span class="song-list__mark" aria-hidden="true">{state === 'approved' ? '✓' : state === 'later' ? '…' : state === 'out' ? '×' : ''}</span>
              <span class="song-list__words"><span class="song-list__title">{row.title}</span><span class="song-list__artist">{row.artist}</span></span>
              <span class="visually-hidden">{STATUS[state].label}</span>
            </button>
          </li>
        {:else}
          <li class="song-list__empty">No songs here.</li>
        {/each}
      </ul>
    </aside>

    <main class="review" aria-busy={s.opening != null}>
      {#if s.error}<p class="tool__alert" role="alert">{s.error}</p>{/if}
      {#if s.song}
        {@const song = s.song}
        <section class="review__song" bind:this={songHeader}>
          <Cover songId={song.row.id} size={84} />
          <div class="review__names">
            <h2 class="review__title" data-testid="title">{song.row.title}</h2>
            <p class="review__artist">{song.row.artist}</p>
          </div>
          {#if status}<Chip label={STATUS[status].label} color={STATUS[status].color} variant="solid" data-testid="status" />{/if}
        </section>

        <section class="pictures" aria-label="The song and its hook">
          <canvas bind:this={whole} class="pictures__whole" title="Click: play from there" onclick={(e) => s.playFrom(share(e, e.currentTarget) * song.analysis.source.durationSec)}></canvas>
          <canvas
            bind:this={close}
            use:swipes
            class="pictures__close"
            data-dragging={dragging || undefined}
            title="Drag: move the hook (it lands on a bar; hold ⌥ for a beat). Click: the hook on the nearest bar"
            {onpointerdown}
            {onpointermove}
            {onpointerup}
            onpointercancel={cancel}
            onlostpointercapture={() => live?.kind === 'pointer' && cancel()}
            onclick={(e) => {
              if (dragged) return void (dragged = false);
              const { from, to } = shown;
              s.hookAt(from + share(e, e.currentTarget) * (to - from));
            }}
            data-testid="bars"
          ></canvas>
          <p class="pictures__words">
            <span data-testid="lands">The hook is at <strong>{time(landsAt)}</strong>{#if offsetText}, {#key offsetText}<strong class="pictures__offset" data-testid="offset">{offsetText}</strong>{/key} from its place{/if}{s.landing.pickupBeats ? `, its pickup ${beats(s.landing.pickupBeats)} before` : ''}.</span>
            Drag the bars to move the hook (it lands on a bar; hold ⌥ for a beat), or click one; click the whole song to play from there.
          </p>
        </section>

        <section class="review__row" aria-label="Candidates">
          <KeyButton label="Previous" keys="←" shortcut="ArrowLeft" onclick={() => s.stepCandidate(-1)} />
          {#each song.candidates as c, i (c.id)}
            {@const state = candidateState(s.override, c.id)}
            <button type="button" class="candidate" data-state={state ?? undefined} aria-pressed={i === s.candidate} onclick={() => s.choose(i)} data-testid="candidate">
              <span class="candidate__number">{i + 1}</span>
              <span class="candidate__words">
                <span class="candidate__time">{time(c.downbeatSec)}</span>
                {#if state === 'rejected'}<span class="candidate__state" data-testid="candidate-state">Rejected</span>
                {:else if state}<Chip label={KEPT[state].label} color={KEPT[state].color} variant={KEPT[state].variant} size="s" data-testid="candidate-state" />{/if}
              </span>
            </button>
          {:else}
            <p>No automatic hooks were found for this song: place it on “All of this song’s settings”.</p>
          {/each}
          <KeyButton label="Next" keys="→" shortcut="ArrowRight" onclick={() => s.stepCandidate(1)} />
        </section>

        <section class="review__row review__row--decide" aria-label="Decide">
          <KeyButton label="Approve" keys="Enter" shortcut="Enter" color="green" size="s" icon="check" disabled={!song.candidates.length} title="This is the hook: save it and play the next song" onclick={s.approve} data-testid="approve" />
          <KeyButton label="Reject" keys="X" shortcut="X" color="red" size="s" icon="close" disabled={!song.candidates.length} title="Not this one: hear the next candidate" onclick={s.reject} data-testid="reject" />
          <KeyButton label="Later" keys="N" shortcut="N" color="gold" size="s" icon="clock" title="Come back to this song later" onclick={s.later} data-testid="later" />
          <KeyButton label="Undo" keys="Z" shortcut="Z" size="s" icon="undo" disabled={!s.decisions.length} title={s.decisions.length ? `Undo: ${s.decisions.at(-1)?.what}` : undefined} onclick={s.undo} data-testid="undo" />
        </section>

        <div class="review__groups">
          <section class="group">
            <h3 class="group__title">Alternate and reserve hooks</h3>
            <div class="group__keys">
              <KeyButton label={markLabel} keys="M" shortcut="M" color="cyan" icon="flag" disabled={!song.candidates.length} title="Another strong moment the song can land on when it comes back, kept where it lands now: a song’s first two marks are alternate hooks, later ones reserve hooks. M on a marked one unmarks it" onclick={s.mark} data-testid="mark" />
              <KeyButton label={heard === 'reserve' ? 'Make alternate' : 'Make reserve'} keys="⇧ M" shortcut="Shift+M" icon="cycle" disabled={heard !== 'alternate' && heard !== 'reserve'} title={`Alternate ↔ reserve. A song keeps ${ALTERNATES} alternate hooks: a reserve made an alternate beside two makes the higher-numbered of them a reserve hook`} onclick={s.switchMark} data-testid="switch-mark" />
            </div>
          </section>
          <section class="group">
            <h3 class="group__title">Listen</h3>
            <div class="group__keys">
              <KeyButton label={s.playing ? 'Stop' : 'Play'} keys="Space" shortcut="Space" icon={s.playing ? 'pause' : 'play'} onclick={s.toggle} data-testid="play" />
              <KeyButton label="Again" keys="R" shortcut="R" icon="restart" onclick={s.replay} />
              <KeyButton label="From silence" keys="L" shortcut="L" title="A count, then the song starts on its hook, as when no song plays before it" onclick={s.landFromSilence} />
              <KeyButton label="Count and bell" keys="C" shortcut="C" icon="bell" pressed={s.marks} color={s.marks ? 'cyan' : 'navy'} title="A count on the bar before the hook and a bell on it" onclick={() => s.setMarks(!s.marks)} />
              <KeyButton label="In a transition" keys="T" shortcut="T" icon="swap" title="Hear this hook land after another song, as in the show" onclick={tryIt} data-testid="try" />
            </div>
          </section>
          <section class="group">
            <h3 class="group__title">Move the hook</h3>
            <div class="group__keys">
              <KeyButton label="Bar back" keys="⇧ ←" shortcut="Shift+ArrowLeft" onclick={() => s.nudgeBars(-1)} data-testid="bar-back" />
              <KeyButton label="Bar on" keys="⇧ →" shortcut="Shift+ArrowRight" onclick={() => s.nudgeBars(1)} data-testid="bar-on" />
              <KeyButton label="Beat back" keys="⌥ ←" shortcut="Alt+ArrowLeft" onclick={() => s.nudgeBeats(-1)} data-testid="beat-back" />
              <KeyButton label="Beat on" keys="⌥ →" shortcut="Alt+ArrowRight" onclick={() => s.nudgeBeats(1)} data-testid="beat-on" />
              <KeyButton label="Here" keys="H" shortcut="H" title="The hook on the bar nearest to what you hear now" onclick={() => s.hookAt()} data-testid="here" />
              <KeyButton label="Back to its place" keys="⌫" shortcut="Backspace" disabled={!s.nudged} onclick={s.resetNudge} />
            </div>
          </section>
          <section class="group">
            <h3 class="group__title">Pickup: {beats(s.landing.pickupBeats)}</h3>
            <div class="group__keys">
              <KeyButton label="Shorter" keys="," shortcut="," disabled={s.landing.pickupBeats === 0} onclick={() => s.nudgePickup(-1)} />
              <KeyButton label="Longer" keys="." shortcut="." title="The words start before the bar: the song is heard this much before its hook" onclick={() => s.nudgePickup(1)} data-testid="pickup-longer" />
            </div>
          </section>
          <section class="group">
            <h3 class="group__title">Songs</h3>
            <div class="group__keys">
              <KeyButton label="Previous" keys="↑" shortcut="ArrowUp" onclick={() => s.step(-1)} />
              <KeyButton label="Next" keys="↓" shortcut="ArrowDown" onclick={() => s.step(1)} data-testid="next-song" />
            </div>
          </section>
        </div>
      {:else if s.opening != null || !s.error}
        <p>Loading…</p>
      {/if}

      <p class="tool__message" role="status" data-testid="message">{s.message}</p>
      {#each s.problems as problem (problem.songId)}
        <p class="tool__alert" role="alert">
          <strong>{problem.title}</strong>: {problem.text}
          <button type="button" class="link" onclick={() => s.open(problem.songId)}>Open it</button>
          {#if problem.retry}<button type="button" class="link" onclick={problem.retry}>Try again</button>{/if}
        </p>
      {/each}
    </main>
  </div>

  {#if s.song && !s.awake}
    <div class="wake">
      <KeyButton label="Start listening" keys="any key" color="green" size="s" icon="play" onclick={() => s.wake()} data-testid="wake" />
    </div>
  {/if}
</div>
