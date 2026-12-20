<!--
  The quick review of the hooks (U56, the user, 17 Dec 2026: "how do i check them? last year i had a page i could listen
  the songs and manage the hooks"). It plays the open song's hook from just before it; Enter approves it and the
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
  import { closeSpan, colorsOf, peaksOf, drawBars, drawSong } from './pictures.ts';
  import { ALTERNATES, barSecAt, candidateState, landingSec, matches, offsetWords, type CandidateState, type Filter, type SongStatus } from './review.ts';
  import { ALTERNATE_TAG, RESERVE_TAG } from '../plan/hook-tags.ts';
  import { ReviewSession } from './review-session.svelte.ts';

  const s = new ReviewSession();
  const STATUS: Record<SongStatus, { label: string; color: 'green' | 'gold' | 'grey' }> = {
    approved: { label: 'Confirmed by you', color: 'green' },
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
    { key: '[', run: () => s.seek(s.position() - 0.05, false) },
    { key: ']', run: () => s.seek(s.position() + 0.05, false) },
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

  /** What «M» and ⇧M do to the candidate heard now. */
  const heard = $derived(s.current ? candidateState(s.override, s.current.id) : null);
  const alternates = $derived(Object.values(s.override.autoHooks ?? {}).filter((d) => d.tag === ALTERNATE_TAG).length);
  const markLabel = $derived(heard === 'alternate' || heard === 'reserve' ? 'Unmark' : s.current?.suggestedTag !== RESERVE_TAG && alternates < ALTERNATES ? 'Mark alternate' : 'Mark reserve');

  /** The hook's distance from the candidate's own place, in words («+1 beat»). */
  const offsetText = $derived(s.analysis ? offsetWords(s.offset, s.analysis.tempo.beatsPerBar) : '');

  const time = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const beats = (n: number) => (n === 0 ? 'none' : `${n} ${n === 1 ? 'beat' : 'beats'}`);

  // Only the two cursors move during playback. Page boundaries and the beat grid stay
  // anchored to the candidate even when its landing or pickup changes.
  let position = $state(0);
  let revision = $state(0);
  let width = $state(0);
  const anchor = $derived(s.home ?? s.landing);
  const anchorSec = $derived(s.analysis ? landingSec(s.analysis, anchor) : 0);
  const anchorBar = $derived(s.analysis ? barSecAt(s.analysis, anchor) : 1);
  const page = $derived.by(() => {
    if (!s.song || !s.analysis) return { from: 0, to: 1 };
    return closeSpan(anchorSec, anchorBar, position, s.song.buffer.duration);
  });
  const from = $derived(page.from);
  const to = $derived(page.to);
  const clock = (sec: number) => {
    const cs = Math.max(0, Math.round(sec * 100));
    return time(cs / 100) + '.' + String(cs % 100).padStart(2, '0');
  };

  $effect(() => {
    if (!s.song || !s.analysis || !whole || !close || !peaks || !width) return;
    void revision;
    const colors = colorsOf(whole);
    const picture = { analysis: s.analysis, peaks, candidates: s.song.candidates, current: s.candidate, landing: anchor, hookSec: landsAt };
    drawSong(whole, picture, colors);
    drawBars(close, picture, { from, to, cue: voice }, s.landing.pickupBeats * barSecAt(s.analysis, s.landing) / s.analysis.tempo.beatsPerBar, colors);
  });

  // Scrubbing never writes a hook. Freeze the scale from pointerdown to pointerup.
  let drag: { pointer: number; left: number; scale: number; start: number; previous: number; playing: boolean; grain: number } | null = null;
  function begin(event: PointerEvent & { currentTarget: HTMLCanvasElement }, start: number, end: number): void {
    if (event.button !== 0 || drag || s.opening != null) return;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    drag = { pointer: event.pointerId, left: rect.left, scale: (end - start) / rect.width, start, previous: s.position(), playing: s.playing, grain: event.timeStamp };
    el.setPointerCapture(event.pointerId);
    seek(event, false);
  }

  function seek(event: PointerEvent, done: boolean): void {
    if (!drag || drag.pointer !== event.pointerId || !s.song) return;
    const at = Math.max(0, Math.min(s.song.buffer.duration - 0.1, drag.start + (event.clientX - drag.left) * drag.scale));
    s.seek(at, done && drag.playing);
    if (done) drag = null;
    else if (event.timeStamp - drag.grain > 60) {
      s.scrub(at, 1);
      drag.grain = event.timeStamp;
    }
  }

  function cancel(): void {
    if (drag) s.seek(drag.previous, drag.playing);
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
      revision = peaks?.revision ?? 0;
      handle = requestAnimationFrame(frame);
    }
    frame();
    return () => cancelAnimationFrame(handle);
  });

  function onkeydown(event: KeyboardEvent): void {
    if (drag) {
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

  function scrollToOpen(node: HTMLElement, open: boolean): { update: (open: boolean) => void } {
    const show = (on: boolean) => on && node.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    show(open);
    return { update: show };
  }
</script>

<svelte:window
  {onkeydown}
  onclick={releaseFocus}
  onbeforeunload={(event) => (noteDraft != null || s.saving > 0 || s.problems.some((p) => p.retry)) && event.preventDefault()}
/>

<div class="tool" data-density="console">
  <header class="tool__bar">
    <h1 class="tool__title">Hooks</h1>
    <div class="tool__progress">
      <progress class="tool__meter" max={Math.max(1, s.progress.total)} value={s.progress.approved} aria-label="Songs approved"></progress>
      <span data-testid="progress"><strong>{s.progress.approved} of {s.progress.total}</strong> confirmed by you{s.progress.later ? ` · ${s.progress.later} for later` : ''}</span>
    </div>
    <span class="tool__saving" data-testid="saving">{s.problems.length ? 'Check save errors' : noteDraft != null || s.saving > 0 ? 'Saving…' : s.pending > 0 ? `Pendent de desar (${s.pending})` : 'All saved'}</span>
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
        <section class="review__song">
          <Cover songId={song.row.id} size={64} />
          <div class="review__names">
            <h2 class="review__title" data-testid="title">{song.row.title}</h2>
            <p class="review__artist">{song.row.artist}</p>
          </div>
          {#if s.current?.label}<Chip label={s.current.label} color="cyan" />{/if}
          {#if status}<Chip label={STATUS[status].label} color={STATUS[status].color} variant="solid" data-testid="status" />{/if}
        </section>

        <section class="pictures" aria-label="The song and its hook" bind:clientWidth={width}>
          <div class="timeline">
            <canvas bind:this={whole} class="pictures__whole" title="Seek in the song" onpointerdown={(e) => begin(e, 0, song.buffer.duration)} {...scrub}></canvas>
            <span class="cursor" style:left={100 * position / song.buffer.duration + '%'}></span>
          </div>
          <div class="timeline">
            <canvas bind:this={close} class="pictures__close" data-testid="bars" title="Click or drag to seek" onpointerdown={(e) => begin(e, from, to)} {...scrub}></canvas>
            <span class="cursor" style:left={100 * (position - from) / (to - from) + '%'}></span>
          </div>
          <div class="pictures__words">
            <span data-testid="cursor">Cursor <strong>{clock(position)}</strong></span>
            <span data-testid="lands">Hook <strong>{clock(landsAt)}</strong> {#if offsetText}<strong class="pictures__offset" data-testid="offset">{offsetText}</strong>{/if}</span>
            {#if s.landing.pickupBeats}<span>Pickup <strong>{beats(s.landing.pickupBeats)}</strong></span>{/if}
            <span>Click or drag to seek. H sets the hook on the nearest bar.</span>
          </div>
          <div class="group__keys">
            <KeyButton label={s.playing ? 'Pause' : 'Play'} keys="Space" shortcut="Space" icon={s.playing ? 'pause' : 'play'} onclick={s.toggle} data-testid="play" />
            <KeyButton label="Replay hook" keys="R" shortcut="R" icon="restart" onclick={s.replay} />
            <KeyButton label="−0.05 s" keys="[" shortcut="[" onclick={() => s.seek(s.position() - 0.05, false)} />
            <KeyButton label="+0.05 s" keys="]" shortcut="]" onclick={() => s.seek(s.position() + 0.05, false)} />
            <KeyButton label="Set hook here" keys="H" shortcut="H" color="gold" onclick={() => s.hookAt()} data-testid="here" />
            <KeyButton label="Snap to beat" keys="⌥ H" shortcut="Alt+H" onclick={() => s.hookAt(true)} />
          </div>
        </section>

        <section class="group" aria-label="Transition cue">
          <div class="group__keys">
            <KeyButton label="Voice starts here" keys="V" shortcut="V" onclick={s.markVoice} data-testid="voice" />
            {#if voice != null}
              <KeyButton label={`Play from ${clock(voice)}`} icon="play" onclick={() => s.seek(voice, true)} data-testid="voice-play" />
              <KeyButton label="Try overlap" disabled={s.invalidVoice} onclick={() => tryIt(true)} data-testid="overlap" />
              <KeyButton label="Clear voice" onclick={() => s.updateCue({ voiceSec: null })} />
            {/if}
            <textarea class="cue-note" rows="2" disabled={!s.current || s.opening != null} aria-label="Transition note" placeholder="Transition note for this hook…" maxlength="500"
              value={noteDraft ?? s.cueInfo.note}
              oninput={(e) => {
                noteDraft = e.currentTarget.value;
                clearTimeout(noteTimer);
                noteTimer = setTimeout(saveNote, 500);
              }}
              onblur={saveNote}
              onkeydown={(e) => { if (e.key === 'Enter' && !e.isComposing) { e.stopPropagation(); e.currentTarget.blur(); } }}></textarea>
          </div>
        </section>

        {#if s.invalidVoice}
          <p class="tool__alert" role="alert">Move or clear the voice cue. It must start at least 0.1 s before the pickup and within 12 s of the hook.</p>
        {/if}

        <section class="review__row review__row--decide" aria-label="Decide">
          <KeyButton label="Confirm & next" keys="Enter" shortcut="Enter" color="green" size="s" icon="check" disabled={!song.candidates.length || s.invalidVoice} title="This is the hook: save it and play the next song" onclick={s.approve} data-testid="approve" />
          <KeyButton label="Reject" keys="X" shortcut="X" color="red" size="s" icon="close" disabled={!song.candidates.length} title="Not this one: hear the next candidate" onclick={s.reject} data-testid="reject" />
          <KeyButton label="Later" keys="N" shortcut="N" color="gold" size="s" icon="clock" title="Come back to this song later" onclick={s.later} data-testid="later" />
          <KeyButton label="Undo" keys="Z" shortcut="Z" size="s" icon="undo" disabled={!s.decisions.length} title={s.decisions.length ? `Undo: ${s.decisions.at(-1)?.what}` : undefined} onclick={s.undo} data-testid="undo" />
        </section>

        <p class="tool__message" role="status" data-testid="message">{s.message}</p>
        <section class="review__row" aria-label="Candidates">
          <KeyButton label="Prev" keys="←" shortcut="ArrowLeft" onclick={() => s.stepCandidate(-1)} />
          {#each song.candidates as c, i (c.id)}
            {@const state = candidateState(s.override, c.id)}
            <button type="button" class="candidate" data-state={state ?? undefined} aria-pressed={i === s.candidate} onclick={() => s.choose(i)} data-testid="candidate">
              <span class="candidate__number">{i + 1}</span>
              <span class="candidate__words">
                <span class="candidate__time">{time(i === s.candidate ? landsAt : s.override.autoHooks?.[c.id]?.downbeatSec ?? c.downbeatSec)}</span>
                {#if c.label}<span class="candidate__state">{c.label}</span>{/if}
                {#if state === 'rejected'}<span class="candidate__state" data-testid="candidate-state">Rejected</span>
                {:else if state}<Chip label={KEPT[state].label} color={KEPT[state].color} variant={KEPT[state].variant} size="s" data-testid="candidate-state" />{/if}
              </span>
            </button>
          {:else}
            <p>No automatic hooks were found for this song: place it on “All of this song’s settings”.</p>
          {/each}
          <KeyButton label="Next" keys="→" shortcut="ArrowRight" onclick={() => s.stepCandidate(1)} />
        </section>

        <div class="review__groups">
          <section class="group">
            <h3 class="group__title">Alternate and reserve hooks</h3>
            <div class="group__keys">
              <KeyButton label={markLabel} keys="M" shortcut="M" color="cyan" icon="flag" disabled={!song.candidates.length || s.invalidVoice} title="Another strong moment the song can land on when it comes back, kept where it lands now: up to two alternates, then reserves. A suggested reserve stays a reserve. M on a marked one unmarks it" onclick={s.mark} data-testid="mark" />
              <KeyButton label={heard === 'reserve' ? 'Make alternate' : 'Make reserve'} keys="⇧ M" shortcut="Shift+M" icon="cycle" disabled={s.invalidVoice || (heard !== 'alternate' && heard !== 'reserve')} title={`Alternate ↔ reserve. A song keeps ${ALTERNATES} alternate hooks: a reserve made an alternate beside two makes the higher-numbered of them a reserve hook`} onclick={s.switchMark} data-testid="switch-mark" />
            </div>
          </section>
          <section class="group">
            <h3 class="group__title">Listen</h3>
            <div class="group__keys">
              <KeyButton label="From silence" keys="L" shortcut="L" title="A count, then the song starts on its hook, as when no song plays before it" onclick={s.landFromSilence} />
              <KeyButton label="Count and bell" keys="C" shortcut="C" icon="bell" pressed={s.marks} color={s.marks ? 'cyan' : 'navy'} title="A count on the bar before the hook and a bell on it" onclick={() => s.setMarks(!s.marks)} />
              <KeyButton label="In a transition" keys="T" shortcut="T" icon="swap" title="Hear this hook land after another song, as in the show" onclick={() => tryIt()} data-testid="try" />
            </div>
          </section>
          <section class="group">
            <h3 class="group__title">Move the hook</h3>
            <div class="group__keys">
              <KeyButton label="Bar back" keys="⇧ ←" shortcut="Shift+ArrowLeft" onclick={() => s.nudgeBars(-1)} data-testid="bar-back" />
              <KeyButton label="Bar on" keys="⇧ →" shortcut="Shift+ArrowRight" onclick={() => s.nudgeBars(1)} data-testid="bar-on" />
              <KeyButton label="Beat back" keys="⌥ ←" shortcut="Alt+ArrowLeft" onclick={() => s.nudgeBeats(-1)} data-testid="beat-back" />
              <KeyButton label="Beat on" keys="⌥ →" shortcut="Alt+ArrowRight" onclick={() => s.nudgeBeats(1)} data-testid="beat-on" />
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
