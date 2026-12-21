<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Chip from '../../../../../packages/ui/components/Chip.svelte';
  import Cover from '../../../../../packages/ui/components/Cover.svelte';
  import { actionFor, releaseFocus, type KeyAction } from './keys.ts';
  import { navigation } from './navigation.ts';
  import { frameAt, zoomSpan, type Span, colorsOf, peaksOf, drawBars, drawSong } from './pictures.ts';
  import { ALTERNATES, MAX_PICKUP_BEATS, barSecAt, barShift, candidateState, landingSec, matches, nearest, offsetWords, type SongStatus } from './review.ts';
  import { ALTERNATE_TAG, RESERVE_TAG } from '../plan/hook-tags.ts';
  import { TYPES, isTypeId } from '../transitions/types.ts';
  import { type Asked } from '../transitions/session.svelte.ts';
  import { type LeadIn } from '../transitions/trial.ts';
  import { ReviewSession } from './review-session.svelte.ts';

  const s = new ReviewSession();
  const STATUS: Record<SongStatus, { label: string; color: 'green' | 'gold' | 'grey' }> = {
    approved: { label: 'Confirmed by you', color: 'green' },
    later: { label: 'Later', color: 'gold' },
    todo: { label: 'Not reviewed', color: 'grey' },
    out: { label: 'Out of the show', color: 'grey' },
  };
  const KEPT = { best: 'Best', alternate: 'Alternate', reserve: 'Reserve', rejected: 'Rejected' };

  const ACTIONS: readonly KeyAction[] = [
    { key: 'enter', run: s.approve },
    { key: 'n', run: s.later },
    ...Array.from({ length: 9 }, (_, i) => ({ key: String(i + 1), run: () => selectCandidate(i) })),
    { key: 'z', run: s.undo },
    { key: ' ', run: s.toggle },
    { key: 'r', run: () => replay(false) },
    { key: 'l', run: () => replay(true) },
    { key: 'c', run: () => s.setMarks(!s.marks) },
    { key: 'arrowleft', run: () => skip(-1) },
    { key: 'arrowright', run: () => skip(1) },
    { key: 'arrowleft', shift: true, run: () => skip(-0.05) },
    { key: 'arrowright', shift: true, run: () => skip(0.05) },
    { key: '[', run: () => skip(-0.05) },
    { key: ']', run: () => skip(0.05) },
    { key: '-', run: () => zoom(2) },
    { key: '=', run: () => zoom(0.5) },
    { key: 'h', alt: true, run: () => s.hookAt() },
    { key: 'h', run: () => s.hookAt(true) },
    { key: 'backspace', run: s.resetNudge },
    { key: ',', run: () => s.nudgePickup(-1) },
    { key: '.', run: () => s.nudgePickup(1) },
    { key: 'v', run: () => selectPoint(true) },
    { key: 'escape', run: () => s.halt() },
    { key: 't', run: () => tryIt() },
  ];

  let whole: HTMLCanvasElement | undefined = $state();
  let close: HTMLCanvasElement | undefined = $state();
  // A streamed song's peaks come in with its seconds (pictures.ts refreshPeaks): the whole song's picture fills in behind.
  const peaks = $derived(s.song ? peaksOf(s.song.buffer) : null);
  const status = $derived(s.song ? (s.statuses.get(s.song.row.id) ?? 'todo') : null);
  const listed = $derived(s.rows.filter((r) => matches(s.filter, s.statuses.get(r.id) ?? 'todo') || r.id === s.song?.row.id));
  const landsAt = $derived(s.analysis ? landingSec(s.analysis, s.landing) : 0);
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  let noteDraft = $state<string | null>(null);
  function saveNote(): void {
    clearTimeout(noteTimer);
    if (noteDraft != null) s.updateCue({ note: noteDraft });
    noteDraft = null;
  }

  const voice = $derived(s.cueInfo.voiceSec);
  let voiceOpen = $state(false);
  $effect(() => {
    if (s.invalidVoice) voiceOpen = true;
  });
  const filters = $derived([
    { id: 'todo' as const, label: `Review ${s.progress.todo}` },
    { id: 'later' as const, label: `Later ${s.progress.later}` },
    { id: 'all' as const, label: `All ${s.rows.length}` },
  ]);

  let outgoing = $state(0);
  let recipe = $state<Asked>('show');
  let lead = $state<LeadIn>('short');
  let solo = $state(false);
  let lastA = $state(0);
  let mixAt = $state(0);
  const rowsA = $derived(s.rows.filter(r => r.id !== s.song?.row.id && !r.excluded && r.hooks.some(h => h.valid)));
  const lastType = $derived(s.preview?.played?.playing.plan.recipe ?? null);
  const tryUrl = $derived(s.song ? `transitions.html?b=${s.song.row.id}&beat=${s.landing.beat}&pickup=${s.landing.pickupBeats}` +
    (outgoing && outgoing !== s.song.row.id ? `&a=${outgoing}` : '') + (recipe === 'show' ? '' : `&type=${recipe}`) +
    `&lead=${lead}&solo=${Number(solo)}` : 'transitions.html');

  function tryIt(overlap = false): void {
    if (!overlap && s.mixing) return s.halt();
    const pool = rowsA.filter(row => row.id !== lastA);
    const a = rowsA.find(row => row.id === outgoing) ?? pool[Math.floor(Math.random() * pool.length)] ?? rowsA[0];
    if (!a) return;
    lastA = a.id;
    mixAt = 0;
    s.mix(a, recipe, lead, solo, overlap);
  }

  function selectPoint(vocal: boolean): void {
    if (vocal && voice == null) voiceOpen = true;
    s.selectPoint(vocal);
    reveal(s.target);
  }

  const heard = $derived(s.current ? candidateState(s.override, s.current.id) : null);
  const alternates = $derived(Object.values(s.override.autoHooks ?? {}).filter((d) => d.tag === ALTERNATE_TAG).length);
  const full = $derived(alternates >= ALTERNATES && heard !== 'alternate');
  const shiftsGrid = $derived(s.analysis && barShift(s.analysis, s.landing.beat) !== 0);
  const times = $derived.by(() => {
    const a = s.analysis;
    if (!a || !s.song) return [];
    return s.song.candidates.map((c, i) => i === s.candidate ? landsAt : landingSec(a, s.landingFor(a, c)));
  });

  /** The hook's distance from the candidate's own place, in words («+1 beat»). */
  const offsetText = $derived(s.analysis ? offsetWords(s.offset, s.analysis.tempo.beatsPerBar) : '');

  const time = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  let position = $state(0);
  let revision = $state(0);
  let width = $state(0);
  const anchor = $derived(s.home ?? s.landing);
  let page = $state.raw<Span>({ from: 0, to: 1 });
  const from = $derived(page.from);
  const to = $derived(page.to);
  const duration = $derived(s.song?.buffer.duration ?? 1);
  let manual = false;

  function center(sec: number, length = to - from): void {
    page = frameAt(duration, sec, length);
    manual = false;
  }

  function focusHook(): void {
    if (s.analysis) center(landsAt, barSecAt(s.analysis, s.landing) * 12);
  }

  // Reset the viewport only for a new selection, never on a nudge or a save.
  $effect(() => {
    void s.song;
    void s.candidate;
    untrack(focusHook);
  });

  function selectCandidate(index: number): void {
    if (index === s.candidate) return replay(s.silence);
    s.choose(index);
  }

  function navigate() {
    return { view: page, duration, move: (span: Span) => {
      if (drag) return;
      manual = true;
      page = span;
    } };
  }

  function zoom(factor: number): void {
    const fraction = position >= from && position <= to ? (position - from) / (to - from) : 0.5;
    navigate().move(zoomSpan(page, duration, factor, fraction));
  }

  function reveal(sec: number): void {
    manual = false;
    if (sec < from || sec >= to) center(sec);
  }

  function skip(delta: number): void {
    const at = s.position() + delta;
    reveal(at);
    s.seek(at, Math.abs(delta) >= 1 && s.playing);
  }

  function replay(clean: boolean): void {
    reveal(s.target);
    if (clean) s.landFromSilence();
    else s.replay();
  }

  const clock = (sec: number) => {
    const cs = Math.max(0, Math.round(sec * 100));
    return time(cs / 100) + '.' + String(cs % 100).padStart(2, '0');
  };

  const picture = $derived(s.analysis && s.song && peaks ? {
    analysis: s.analysis, peaks,
    landing: anchor, hookSec: landsAt,
  } : null);

  $effect(() => {
    if (!whole || !picture || !width) return;
    void revision;
    drawSong(whole, picture, colorsOf(whole));
  });

  $effect(() => {
    if (!close || !picture || !width) return;
    void revision;
    const a = picture.analysis;
    drawBars(close, picture, { from, to, cue: voice }, s.landing.pickupBeats * barSecAt(a, s.landing) / a.tempo.beatsPerBar, colorsOf(close));
  });

  // Scrubbing never writes a hook. Freeze the scale from pointerdown to pointerup.
  let drag: { overview: boolean; original: Span; pointer: number; left: number; scale: number; start: number; previous: number; playing: boolean; grain: number } | null = null;
  function begin(event: PointerEvent & { currentTarget: HTMLCanvasElement }, start: number, end: number): void {
    if (event.button !== 0 || drag || s.opening != null) return;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    drag = { overview: el === whole, original: page, pointer: event.pointerId, left: rect.left, scale: (end - start) / rect.width, start, previous: s.position(), playing: s.playing, grain: event.timeStamp };
    el.setPointerCapture(event.pointerId);
    seek(event, false);
  }

  function seek(event: PointerEvent, done: boolean): void {
    if (!drag || drag.pointer !== event.pointerId || !s.song) return;
    const raw = Math.max(0, Math.min(s.song.buffer.duration - 0.1, drag.start + (event.clientX - drag.left) * drag.scale));
    const at = s.snap && s.analysis ? s.analysis.beats[nearest(s.analysis.beats, raw)] : raw;
    if (drag.overview) center(at);
    else manual = false;
    s.seek(at, done && drag.playing);
    if (done) drag = null;
    else if (event.timeStamp - drag.grain > 60) {
      s.scrub(at, 1);
      drag.grain = event.timeStamp;
    }
  }

  function cancel(): void {
    if (drag) {
      page = drag.original;
      s.seek(drag.previous, drag.playing);
    }
    drag = null;
  }

  const scrub = {
    onpointermove: (event: PointerEvent) => seek(event, false),
    onpointerup: (event: PointerEvent) => seek(event, true),
    onpointercancel: cancel,
    onlostpointercapture: cancel,
  };

  onMount(() => {
    window.name = 'hooks';
    s.start().catch((error: unknown) => (s.error = error instanceof Error ? error.message : String(error)));
    let handle = 0;
    function frame(): void {
      position = Math.max(0, s.position());
      if (s.preview?.playing) mixAt = s.preview.lab.position();
      if (s.playing && !manual && !drag && (position < from || position > to)) center(position);
      revision = peaks?.revision ?? 0;
      handle = requestAnimationFrame(frame);
    }
    frame();
    return () => cancelAnimationFrame(handle);
  });

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && s.active) {
      s.halt();
      return event.preventDefault();
    }
    if (event.repeat && event.key === 'Enter' && event.target instanceof HTMLButtonElement) return event.preventDefault();
    if (drag) {
      if (event.key === 'Escape') cancel();
      return event.preventDefault();
    }
    if (['Shift', 'Alt', 'Control', 'Meta', 'Tab'].includes(event.key)) return;
    const action = actionFor(event, ACTIONS, s.undo);
    if (!action) return;
    event.preventDefault();
    // A held arrow keeps seeking. A held decision key only fires once.
    if ((!event.repeat || event.key.startsWith('Arrow')) && s.opening == null) action();
  }

  function scrollToOpen(node: HTMLElement, open: boolean): { update: (open: boolean) => void } {
    const show = (on: boolean) => {
      const list = node.closest('.song-list__rows');
      if (!on || !list) return;
      const item = node.getBoundingClientRect();
      const bounds = list.getBoundingClientRect();
      if (item.left < bounds.left) list.scrollLeft += item.left - bounds.left;
      if (item.right > bounds.right) list.scrollLeft += item.right - bounds.right;
      if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
      if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
    };
    show(open);
    return { update: show };
  }
</script>

<svelte:window
  {onkeydown}
  onclick={releaseFocus}
  onbeforeunload={(event) => (noteDraft != null || s.saving > 0 || s.problems.some((p) => p.retry)) && event.preventDefault()}
/>

<div class="tool hooks" data-density="console">
  <header class="tool__bar">
    <h1 class="tool__title">Hooks</h1>
    <div class="tool__progress">
      <progress class="tool__meter" max={Math.max(1, s.progress.total)} value={s.progress.approved} aria-label="Songs approved"></progress>
      <span data-testid="progress"><strong>{s.progress.approved} of {s.progress.total}</strong> confirmed</span>
    </div>
    <span class="tool__saving" data-testid="saving">{s.problems.length ? 'Check save errors' : noteDraft != null || s.saving > 0 ? 'Saving…' : s.pending > 0 ? `Pendent de desar (${s.pending})` : 'All saved'}</span>
    <label class="volume">Volume <input type="range" min="0" max="1" step="0.05" value={s.volume} oninput={(e) => s.setVolume(Number(e.currentTarget.value))} /></label>
    <nav class="tool__links" aria-label="Tools">
      <a href={s.song ? `audition-song.html?song=${s.song.row.id}` : 'audition-song.html'}>Song settings</a>
    </nav>
  </header>

  <div class="tool__columns">
    <aside class="song-list" aria-label="Songs">
      <div class="actions filters" data-testid="filter">
        {#each filters as filter (filter.id)}
          <button aria-pressed={s.filter === filter.id} onclick={() => s.setFilter(filter.id)}>{filter.label}</button>
        {/each}
      </div>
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

    <main class="review" aria-busy={s.opening != null} inert={s.opening != null}>
      {#if s.error}<p class="tool__alert" role="alert">{s.error}</p>{/if}
      {#if s.song}
        {@const song = s.song}
        <section class="review__song">
          <Cover songId={song.row.id} size={48} />
          <div class="review__names">
            <h2 class="review__title" data-testid="title">{song.row.title}</h2>
            <p class="review__artist">{song.row.artist}</p>
          </div>

          {#if status}<Chip label={STATUS[status].label} color={STATUS[status].color} variant="solid" data-testid="status" />{/if}
          <div class="actions song-nav">
            <button onclick={() => s.step(-1)}>Previous song</button>
            <button onclick={() => s.step(1)} data-testid="next-song">Next song</button>
          </div>
        </section>

        <details class="guide">
          <summary>How to review this song</summary>
          <ol>
            <li>Listen for the moment everyone will recognise. L plays three clicks. The yellow hook comes in on beat four. R includes the lead-in.</li>
            <li>To move it, click the wave and press H. The hook lands on a beat. Pickup adds a few beats before it without moving that landing.</li>
            <li>Press T to hear another song lead into this one. B only isolates the incoming part. T or Esc stops the preview.</li>
            <li>Press Enter to confirm and advance. Suggestions, extra hooks, voice cues and notes are optional.</li>
          </ol>
        </details>
        <section class="pictures" aria-label="Playback" bind:clientWidth={width}>
          <div class="timeline">
            <canvas bind:this={whole} class="pictures__whole" use:navigation={navigate} title="Seek anywhere in the song" onpointerdown={(e) => begin(e, 0, duration)} {...scrub}></canvas>
            <span class="window" style:left={100 * from / duration + '%'} style:width={100 * (to - from) / duration + '%'}></span>
            <span class="cursor" style:left={100 * position / duration + '%'}></span>
          </div>
          <div class="timeline">
            <canvas bind:this={close} class="pictures__close" data-testid="bars" use:navigation={navigate} title="Click or drag to seek · Scroll sideways to pan · Pinch to zoom" onpointerdown={(e) => begin(e, from, to)} {...scrub}></canvas>
            <span class="cursor" style:left={100 * (position - from) / (to - from) + '%'}></span>
          </div>
          <div class="ruler">
            <label><input type="checkbox" role="switch" checked={s.snap} onchange={e => s.setSnap(e.currentTarget.checked)} data-testid="snap" /> Snap cursor to beats</label>
            <span data-testid="range">{clock(from)} – {clock(to)}</span>
            <span class="hint">← → 1 s · Shift ← → 50 ms</span>
            <div class="actions">
              <button onclick={() => zoom(2)} aria-label="Zoom out">−</button>
              <button onclick={() => zoom(0.5)} aria-label="Zoom in">+</button>
              <button onclick={() => { focusHook(); manual = true; }}>Show hook</button>
            </div>
          </div>
          <div class="actions transport">
            <button class="play" onclick={s.toggle} aria-keyshortcuts="Space" data-testid="play">{s.mixing ? 'Stop' : s.playing ? 'Pause' : 'Play'} <kbd>Space</kbd></button>
            <span class="readout" data-testid="cursor">{clock(position)}</span>
            <button onclick={() => replay(true)} data-testid="silence" title="Three clicks, then the selected marker on beat four">From silence <kbd>L</kbd></button>
            <button onclick={() => replay(false)} data-testid="replay">With lead-in <kbd>R</kbd></button>
            <button aria-pressed={s.marks} onclick={() => s.setMarks(!s.marks)} title="Add ticks and a bell to ordinary playback">Count <kbd>C</kbd></button>
            <label title="Use the count-in on new songs, new suggestions and hook edits"><input type="checkbox" role="switch" checked={s.silence} onchange={e => s.setSilence(e.currentTarget.checked)} data-testid="always" /> Always start from silence</label>
          </div>
          <div class="actions targets">
            <span>Preview point</span>
            <button aria-pressed={!s.voiceSelected} onclick={() => selectPoint(false)} data-testid="lands">Hook {clock(landsAt)}</button>
            <button aria-pressed={s.voiceSelected} onclick={() => selectPoint(true)} disabled={voice == null} data-testid="voice-play">Voice {voice == null ? '—' : clock(voice)} <kbd>V</kbd></button>
            <span>{s.voiceSelected ? 'L and R preview the voice. Choose Hook to return.' : 'The hook should hit when the drum stops.'}</span>
          </div>
        </section>

        <section class="actions edit" aria-label="Hook placement">
          <button onclick={() => s.hookAt(true)} data-testid="here">Set hook here <kbd>H</kbd></button>
          <button onclick={() => s.hookAt()} title="Use the nearest first beat of a bar">Nearest bar <kbd>⌥ H</kbd></button>
          <div class="stepper">
            <button onclick={() => s.nudgeBeats(-1)} aria-label="Move hook back one beat" data-testid="beat-back">−</button>
            Beat
            <button onclick={() => s.nudgeBeats(1)} aria-label="Move hook forward one beat" data-testid="beat-on">+</button>
          </div>
          <div class="stepper">
            <button onclick={() => s.nudgeBars(-1)} aria-label="Move hook back one bar" data-testid="bar-back">−</button>
            Bar
            <button onclick={() => s.nudgeBars(1)} aria-label="Move hook forward one bar" data-testid="bar-on">+</button>
          </div>
          <div class="stepper" title="Beats of music before the hook">
            <button onclick={() => s.nudgePickup(-1)} aria-label="Shorten pickup" disabled={!s.landing.pickupBeats}>−</button>
            Pickup {s.landing.pickupBeats.toFixed(1)}
            <button onclick={() => s.nudgePickup(1)} aria-label="Lengthen pickup" disabled={s.landing.pickupBeats >= MAX_PICKUP_BEATS} data-testid="pickup-longer">+</button>
          </div>
          <button onclick={s.resetNudge} disabled={!s.nudged}>Reset</button>
        </section>

        <section class="choices" aria-label="Review this hook">
          <div class="actions decide">
            <button class="confirm" onclick={s.approve} disabled={!s.current || s.invalidVoice} data-testid="approve">Confirm best & next <kbd>Enter</kbd></button>
            <button onclick={s.later} data-testid="later">Later <kbd>N</kbd></button>
            <button disabled={!s.decisions.length} onclick={s.undo} data-testid="undo">Undo <kbd>Z</kbd></button>
            <label>Suggestions
              <select value={s.candidate} data-testid="suggestions" onchange={e => { selectCandidate(Number(e.currentTarget.value)); e.currentTarget.blur(); }}>
                {#each song.candidates as c, i (c.id)}
                  {@const state = candidateState(s.override, c.id)}
                  <option value={i}>{clock(times[i])} · {state ? KEPT[state] : c.label ?? 'Detected'}</option>
                {/each}
              </select>
            </label>
          </div>
          {#if s.invalidVoice}
            <p class="tool__alert" role="alert">Move or clear the voice cue below. It must start at least 0.1 s before the pickup and within 12 s of the hook.</p>
          {/if}
          <div class="caption">
            <span>Click the wave to seek. H places the hook on the nearest beat.{#if s.nudged}<span data-testid="offset"> · Edited {offsetText}</span>{/if}
              {#if shiftsGrid} · Saving shifts the grid and other hooks.{/if}</span>
            <span class="tool__message" role="status" data-testid="message">{s.message}</span>
          </div>
        </section>

        <section class="mix" aria-label="Transition preview">
          <div class="caption">
            <h3>Hear the transition into this hook</h3>
            <a href={tryUrl} target="transitions" onclick={() => s.halt()}>Open full playground</a>
          </div>
          <div class="mix-selects">
            <label>Previous song (A)
              <select value={outgoing === song.row.id ? 0 : outgoing} data-testid="song-a" onchange={e => { outgoing = Number(e.currentTarget.value); s.preview?.discard(); e.currentTarget.blur(); }}>
                <option value={0}>Random each time</option>
                {#each rowsA as row (row.id)}<option value={row.id}>{row.title} · {row.artist}</option>{/each}
              </select>
            </label>
            <label>Transition
              <select value={recipe} data-testid="recipe" onchange={e => { const val = e.currentTarget.value; recipe = isTypeId(val) ? val : 'show'; s.preview?.discard(); e.currentTarget.blur(); }}>
                <option value="show">Random each time</option>
                {#each TYPES as type}<option value={type.id}>{type.name}</option>{/each}
              </select>
            </label>
            <label>Start
              <select value={lead} data-testid="lead" onchange={e => {
                lead = e.currentTarget.value === 'drum' ? 'drum' : 'short';
                if (s.mixing) s.preview?.setLead(lead);
                e.currentTarget.blur();
              }}>
                <option value="short">At the mix</option>
                <option value="drum">1 s before drum</option>
              </select>
            </label>
          </div>
          <div class="actions">
            <button class="preview" onclick={() => tryIt()} data-testid="try">{s.mixing ? 'Stop' : 'Preview'} <kbd>T</kbd></button>
            <label title="Hear the incoming song's part without the outgoing song, drum or sound effects">
              <input type="checkbox" role="switch" checked={solo} data-testid="solo" onchange={e => {
                solo = e.currentTarget.checked;
                if (s.preview && s.mixing) s.preview.setSolo(solo);
                else s.preview?.discard();
              }} /> B only
            </label>
            <button disabled={!lastA || lastA === song.row.id} onclick={() => outgoing = lastA}>Keep A</button>
            <button disabled={!isTypeId(lastType)} onclick={() => { if (isTypeId(lastType)) recipe = lastType; }}>Keep transition</button>
            {#if s.preview?.working}<span role="status">{s.preview.working}</span>
            {:else if s.preview?.played && s.preview.b?.row.id === song.row.id}
              {@const played = s.preview.played}
              <span class="mix-result" data-testid="mix-result">{played.pair.a.title} → {played.playing.plan.recipeName}</span>
            {/if}
          </div>
          {#if s.preview?.played && s.preview.b?.row.id === song.row.id && !s.preview.working}
            {@const clip = s.preview.played.playing}
            <label class="mix-seek">Transition cursor
              <input type="range" min="0" max={clip.endsAt} step="0.05" value={mixAt} onchange={e => e.currentTarget.blur()} oninput={e => {
                mixAt = Number(e.currentTarget.value);
                s.seekMix(mixAt);
              }} />
              <span>{(mixAt - clip.plan.T).toFixed(2)} s from hook</span>
            </label>
            {#if s.preview.played.fellBack}<p>{s.preview.played.fellBack}</p>{/if}
          {/if}
          {#if s.preview?.error}<p role="alert" class="tool__alert">{s.preview.error}</p>{/if}
        </section>

        <details class="extras" bind:open={voiceOpen}>
          <summary>Optional voice cue & notes {voice == null ? '' : '· ' + clock(voice)}{s.cueInfo.note ? ' · Has note' : ''}</summary>
          <section class="cue" aria-label="Transition cue">
            <p>A voice cue marks a word or sound that can come in over the previous song. It’s optional and leaves the hook in place. V only selects it.</p>
            <div class="actions">
              <button onclick={s.markVoice} data-testid="voice">Set voice at cursor</button>
              <button disabled={voice == null || s.invalidVoice} onclick={() => tryIt(true)} data-testid="overlap">Try vocal over a slam cut</button>
              <button disabled={voice == null} onclick={() => s.updateCue({ voiceSec: null })}>Clear voice</button>
              {#if s.current?.ai?.voiceSec != null && voice !== s.current.ai.voiceSec}
                <button onclick={() => s.updateCue({voiceSec: s.current?.ai?.voiceSec ?? null})}>Restore suggested voice</button>
              {/if}
            </div>
            <label for="cue-note">Note for later review · Saved with this hook, no effect on playback</label>
            <textarea id="cue-note" class="cue-note" rows="2" disabled={!s.current || s.opening != null} placeholder="What should happen before this hook?" maxlength="500"
            value={noteDraft ?? s.cueInfo.note}
            oninput={(e) => {
              noteDraft = e.currentTarget.value;
              clearTimeout(noteTimer);
              noteTimer = setTimeout(saveNote, 500);
            }}
            onblur={saveNote}
            onkeydown={(e) => { if (e.key === 'Enter' && !e.isComposing) { e.stopPropagation(); e.currentTarget.blur(); } }}></textarea>
          </section>
        </details>
        <details class="extras">
          <summary>Extra hooks & rejected suggestions · {alternates}/{ALTERNATES} alternates</summary>
          <p>Choose another time under Suggestions. Alternates play on repeats. Reserves are backups. Only Confirm best & next approves the song.</p>
          <div class="actions">
            <button aria-pressed={heard === 'alternate'} disabled={!s.current || s.invalidVoice || full} onclick={() => s.mark(ALTERNATE_TAG)} data-testid="alternate">Alternate</button>
            <button aria-pressed={heard === 'reserve'} disabled={!s.current || s.invalidVoice} onclick={() => s.mark(RESERVE_TAG)} data-testid="reserve">Reserve</button>
            <button disabled={heard !== 'alternate' && heard !== 'reserve'} onclick={() => s.mark(null)}>Remove extra</button>
            <button onclick={s.reject} disabled={!s.current} data-testid="reject">Reject suggestion</button>
          </div>
        </details>
      {:else if s.opening != null || !s.error}
        <p>Loading…</p>
      {/if}

      {#each s.problems as problem (problem.songId)}
        <p class="tool__alert" role="alert">
          <strong>{problem.title}</strong> {problem.text}
          <button type="button" class="link" onclick={() => s.open(problem.songId)}>Open it</button>
          {#if problem.retry}<button type="button" class="link" onclick={problem.retry}>Try again</button>{/if}
        </p>
      {/each}
    </main>
  </div>
</div>
