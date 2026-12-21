<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Chip from '../../../../../packages/ui/components/Chip.svelte';
  import Cover from '../../../../../packages/ui/components/Cover.svelte';
  import { actionFor, releaseFocus, type KeyAction } from './keys.ts';
  import { navigation } from './navigation.ts';
  import { frameAt, zoomSpan, type Span, colorsOf, peaksOf, drawBars, drawSong } from './pictures.ts';
  import { ALTERNATES, MAX_PICKUP_BEATS, barSecAt, barShift, candidateState, landingSec, matches, offsetWords, type SongStatus } from './review.ts';
  import { ALTERNATE_TAG, RESERVE_TAG } from '../plan/hook-tags.ts';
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
    { key: 'x', run: s.reject },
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
    { key: 'h', alt: true, run: () => s.hookAt(true) },
    { key: 'h', run: () => s.hookAt() },
    { key: 'backspace', run: s.resetNudge },
    { key: ',', run: () => s.nudgePickup(-1) },
    { key: '.', run: () => s.nudgePickup(1) },
    { key: 'v', run: s.markVoice },
    { key: 't', run: () => tryIt() },
  ];

  let whole: HTMLCanvasElement | undefined = $state();
  let close: HTMLCanvasElement | undefined = $state();
  let strip: HTMLDivElement | undefined = $state();
  let stripWidth = $state(0);
  let stripScroll = $state(0);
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
  const filters = $derived([
    { id: 'todo' as const, label: `Review ${s.progress.todo}` },
    { id: 'later' as const, label: `Later ${s.progress.later}` },
    { id: 'all' as const, label: `All ${s.rows.length}` },
  ]);

  /** The transition playground with this song landing on this hook, as it is now. */
  const tryUrl = $derived(s.song ? `transitions.html?b=${s.song.row.id}&beat=${s.landing.beat}&pickup=${s.landing.pickupBeats}` : 'transitions.html');
  /** In its own tab, so a hook being moved here stays as it is. */
  const tryIt = (overlap = false) => {
    s.halt();
    window.open(overlap ? `${tryUrl}&voice=${voice}&type=R1` : tryUrl, 'transitions');
  };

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
    if (index === s.candidate) return replay(false);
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
    reveal(landsAt);
    if (clean) s.landFromSilence();
    else s.replay();
  }

  const clock = (sec: number) => {
    const cs = Math.max(0, Math.round(sec * 100));
    return time(cs / 100) + '.' + String(cs % 100).padStart(2, '0');
  };

  const picture = $derived(s.analysis && s.song && peaks ? {
    analysis: s.analysis, peaks,
    candidates: s.song.candidates.map((c, i) => ({ ...c, downbeatSec: times[i] })),
    current: s.candidate, landing: anchor, hookSec: landsAt,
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
    const at = Math.max(0, Math.min(s.song.buffer.duration - 0.1, drag.start + (event.clientX - drag.left) * drag.scale));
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
      if (s.playing && !manual && !drag && (position < from || position > to)) center(position);
      revision = peaks?.revision ?? 0;
      handle = requestAnimationFrame(frame);
    }
    frame();
    return () => cancelAnimationFrame(handle);
  });

  function onkeydown(event: KeyboardEvent): void {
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

  $effect(() => {
    void width;
    void s.song;
    stripWidth = strip?.scrollWidth ?? 0;
    stripScroll = strip?.scrollLeft ?? 0;
  });

  function scrollToOpen(node: HTMLElement, open: boolean): { update: (open: boolean) => void } {
    const show = (on: boolean) => {
      const list = node.closest('.strip, .song-list__rows');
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
      <a href={tryUrl} target="transitions" onclick={() => s.halt()}>Transitions</a>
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
            <span data-testid="range">{clock(from)} – {clock(to)}</span>
            <span class="hint">Scroll sideways to pan · Pinch to zoom</span>
            <div class="actions">
              <button onclick={() => zoom(2)} aria-label="Zoom out">−</button>
              <button onclick={() => zoom(0.5)} aria-label="Zoom in">+</button>
              <button onclick={() => { focusHook(); manual = true; }}>Show hook</button>
            </div>
          </div>
          <div class="actions transport">
            <button class="play" onclick={s.toggle} aria-keyshortcuts="Space" data-testid="play">{s.playing ? 'Pause' : 'Play'} <kbd>Space</kbd></button>
            <span class="readout" data-testid="cursor">{clock(position)}</span>
            <button onclick={() => skip(-0.05)} title="Step back 50 ms (Shift + ←)">−50 ms</button>
            <button onclick={() => skip(0.05)} title="Step forward 50 ms (Shift + →)">+50 ms</button>
            <button onclick={() => replay(false)} data-testid="replay">With lead-in <kbd>R</kbd></button>
            <button onclick={() => replay(true)} data-testid="silence" title="350 ms of silence, then the hook. No pickup or count.">From silence <kbd>L</kbd></button>
            <button aria-pressed={s.marks} onclick={() => s.setMarks(!s.marks)}>Count <kbd>C</kbd></button>
          </div>
        </section>

        <section class="actions edit" aria-label="Hook placement">
          <strong data-testid="lands">Hook {clock(landsAt)}</strong>
          <button onclick={() => s.hookAt()} data-testid="here">Set at bar <kbd>H</kbd></button>
          <button onclick={() => s.hookAt(true)}>Set at beat <kbd>⌥ H</kbd></button>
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

        <section class="choices" aria-label="Candidates">
          <div class="caption">
            <h3>Listen to a candidate</h3>
            <span>Click a time or press 1–{Math.min(9, song.candidates.length)} · ← → seek 1 s · Shift ← → step 50 ms</span>
            {#if stripWidth > width + 1}
              <div class="actions">
                <button aria-label="Show earlier candidates" disabled={stripScroll < 1} onclick={() => strip?.scrollBy({ left: -width * 0.8 })}>‹</button>
                <button aria-label="Show more candidates" disabled={stripScroll + width >= stripWidth - 1} onclick={() => strip?.scrollBy({ left: width * 0.8 })}>›</button>
              </div>
            {/if}
          </div>
          <div class="strip" bind:this={strip} onscroll={(e) => stripScroll = e.currentTarget.scrollLeft}>
            {#each song.candidates as c, i (c.id)}
              {@const state = candidateState(s.override, c.id)}
              <button class="candidate" data-state={state ?? undefined} aria-pressed={i === s.candidate} onclick={() => selectCandidate(i)} data-testid="candidate" use:scrollToOpen={i === s.candidate}>
                <span class="candidate__number">{i + 1}</span>
                <span class="candidate__words">
                  <strong>{clock(times[i])}</strong>
                  <span class="candidate__state" data-testid="candidate-state">{state ? KEPT[state] : c.label ?? 'Detected'}</span>
                </span>
              </button>
            {:else}
              <p>No suggestions. Open Song settings to place a hook.</p>
            {/each}
          </div>
        </section>

        <section class="choices" aria-label="Hook type">
          <div class="caption">
            <h3>Save candidate {s.candidate + 1} {#if s.nudged}<span data-testid="offset">· Edited {offsetText}</span>{/if}</h3>
            <span>{shiftsGrid ? 'Saving shifts the beat grid and other hooks.' : full ? 'Two alternates saved. Remove one to free a slot.' : 'Best confirms the song. Alternates play on repeats. Reserves are backups.'}</span>
          </div>
          <div class="actions decide">
            <button class="confirm" onclick={s.approve} disabled={!s.current || s.invalidVoice} data-testid="approve">Best & next <kbd>Enter</kbd></button>
            <button aria-pressed={heard === 'alternate'} disabled={!s.current || s.invalidVoice || full} onclick={() => s.mark(ALTERNATE_TAG)} data-testid="alternate">Alternate · {alternates}/{ALTERNATES}</button>
            <button aria-pressed={heard === 'reserve'} disabled={!s.current || s.invalidVoice} onclick={() => s.mark(RESERVE_TAG)} data-testid="reserve">Reserve</button>
            <button disabled={heard !== 'alternate' && heard !== 'reserve'} onclick={() => s.mark(null)}>Remove extra</button>
            <button onclick={s.reject} disabled={!s.current} data-testid="reject">Reject <kbd>X</kbd></button>
            <button onclick={s.later} data-testid="later">Later <kbd>N</kbd></button>
            <button disabled={!s.decisions.length} onclick={s.undo} data-testid="undo">Undo <kbd>Z</kbd></button>
          </div>
          {#if s.invalidVoice}
            <p class="tool__alert" role="alert">Move or clear the voice cue. It must start at least 0.1 s before the pickup and within 12 s of the hook.</p>
          {/if}
          <p class="tool__message" role="status" data-testid="message">{s.message}</p>
        </section>

        <section class="cue" aria-label="Transition cue">
          <div class="actions">
            <strong>Voice {voice == null ? '—' : clock(voice)}</strong>
            <button onclick={s.markVoice} data-testid="voice">Set here <kbd>V</kbd></button>
            <button disabled={voice == null} onclick={() => { if (voice != null) { reveal(voice); s.seek(voice, true); } }} data-testid="voice-play">Play voice</button>
            <button disabled={voice == null} onclick={() => s.updateCue({ voiceSec: null })}>Clear</button>
            <button disabled={voice == null || s.invalidVoice} onclick={() => tryIt(true)} data-testid="overlap">Try overlap</button>
            <button onclick={() => tryIt()} data-testid="try">Transition <kbd>T</kbd></button>
          </div>
          <label for="cue-note">Transition note</label>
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
