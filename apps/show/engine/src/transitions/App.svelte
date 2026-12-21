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
  import { colorsOf, peaksOf, refreshPeaks, type Colors } from '../audition/pictures.ts';
  import { drawTry } from './picture.ts';
  import { VERDICT_WORDS, MAX_COMMENT, replayOf, type TransitionNote, type Verdict } from './notes.ts';
  import { PACES, PlaygroundSession, type Asked, type Pace, type Played } from './session.svelte.ts';
  import SongPicker from './SongPicker.svelte';
  import { PHASE_WORDS, TYPES, phaseWords, planWords, shareByPhase, typeTags, whyImpossible, type TypeId } from './types.ts';

  const s = new PlaygroundSession();
  // For the browser tests and the console, as the show page's `mixer`.
  (window as Window & { playground?: PlaygroundSession }).playground = s;

  const ACTIONS: readonly KeyAction[] = [
    { key: ' ', run: s.toggle },
    { key: 'r', run: () => s.setLead(s.lead) },
    { key: 'escape', run: s.halt },
    { key: 'v', run: () => void s.play() },
    { key: 'arrowdown', run: () => s.stepType(1) },
    { key: 'arrowup', run: () => s.stepType(-1) },
    { key: 's', run: s.swap },
    { key: 'b', run: s.randomB },
    { key: 'a', run: s.randomA },
    { key: 'p', run: s.randomPair },
    { key: 'o', run: () => openNote('good') },
    { key: 'm', run: () => openNote('bad') },
    { key: 'n', run: s.goOn },
    { key: 'arrowleft', run: () => s.seek(s.lab.position() - 1) },
    { key: 'arrowright', run: () => s.seek(s.lab.position() + 1) },
    { key: 'arrowleft', shift: true, run: () => s.seek(s.lab.position() - 0.05, false) },
    { key: 'arrowright', shift: true, run: () => s.seek(s.lab.position() + 0.05, false) },
    ...PHASE_NAMES.map((phase, i) => ({ key: String(i + 1), run: () => s.setPhase(phase) })),
  ];

  // A streamed song's peaks come in with its spans (refreshPeaks), so the picture never waits for the whole song.
  s.lab.onFill = refreshPeaks;
  const aPeaks = $derived(s.a ? peaksOf(s.a.buffer) : null);
  const bPeaks = $derived(s.b ? peaksOf(s.b.buffer) : null);
  const words = $derived(s.played ? planWords(s.played.playing.plan) : []);
  const chosen = $derived(TYPES.find((t) => t.id === s.asked));
  const chance = (share: number) => (share === 0 ? `never in ${PHASE_WORDS[s.phase]}` : share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`);

  // ---------------------------------------------------------------------------------------- the notes
  /** The note being written: on the try that played when its key was pressed, whatever plays next. */
  let noting = $state.raw<{ verdict: Verdict; played: Played } | null>(null);
  let comment = $state('');
  let saving = $state(false);
  const NOTES_SHOWN = 12;
  let allNotes = $state(false);

  function openNote(verdict: Verdict): void {
    if (!s.played) return;
    noting = { verdict, played: noting?.played ?? s.played };
  }
  function closeNote(): void {
    noting = null;
    comment = '';
  }
  async function saveNote(): Promise<void> {
    if (!noting || saving) return;
    saving = true;
    const saved = await s.saveNote(noting.played, noting.verdict, comment);
    saving = false;
    if (saved) closeNote();
  }
  function onNoteKey(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      void saveNote();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeNote();
    }
  }
  const focusNow = (node: HTMLInputElement) => node.focus();

  const pairNotes = $derived((s.notes ?? []).filter((n) => n.a.id === s.a?.row.id && n.b.id === s.b?.row.id));
  /** This pair's verdicts on each type that played. */
  const marks = $derived.by(() => {
    const out = new Map<string, { good: number; bad: number }>();
    for (const n of pairNotes) {
      const m = out.get(n.playedType) ?? { good: 0, bad: 0 };
      m[n.verdict]++;
      out.set(n.playedType, m);
    }
    return out;
  });
  const shownNotes = $derived((s.notes ?? []).slice(0, allNotes ? undefined : NOTES_SHOWN));
  const clock = (iso: string) => {
    const d = new Date(iso);
    const time = d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
    return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
  };
  const noteTitle = (n: TransitionNote) => `${n.a.title} → ${n.b.title}`;

  // ---------------------------------------------------------------------------------------- what each type is for
  const TAGS = new Map(TYPES.map((t) => [t.id, typeTags(t.id)]));
  const SHARES = new Map(TYPES.map((t) => [t.id, shareByPhase(t.id)]));
  const PHASE_LETTERS = PHASE_NAMES.map((p) => [p, PHASE_WORDS[p][0]] as const);

  // ---------------------------------------------------------------------------------------- the picture
  let canvas: HTMLCanvasElement | undefined = $state();

  let at = $state(0);
  let colors: Colors | null = null;
  let handle = 0;
  function frame(): void {
    if (canvas && s.played && aPeaks && bPeaks) {
      colors ??= colorsOf(canvas);
      at = s.lab.position();
      drawTry(canvas, { playing: s.played.playing, a: aPeaks, b: bPeaks, now: at }, colors);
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
    if (event.key === 'Escape' && !noting) return s.halt();
    if (['Shift', 'Alt', 'Control', 'Meta', 'Tab'].includes(event.key)) return;
    const typing = event.target instanceof Element && event.target.matches('input, textarea, select');
    if (!s.awake && s.a && s.b && !event.metaKey && !event.ctrlKey && !typing) {
      event.preventDefault();
      return s.wake();
    }
    const action = event.repeat && !event.key.startsWith('Arrow') ? null : actionFor(event, ACTIONS);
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
  {@const mark = marks.get(id)}
  <li>
    <button type="button" class="type" aria-current={s.asked === id || undefined} data-impossible={impossible ? '' : undefined} aria-describedby={id === 'show' ? undefined : `tip-${id}`} {...(id === 'show' ? {} : { interestfor: `tip-${id}` })} onclick={() => s.ask(id)} use:scrollToChosen={s.asked === id} data-testid="type-{id}">
      <span class="type__name">{name}{#if mark}<span class="type__marks" data-testid="marks-{id}">{#if mark.good}<span class="type__mark" data-verdict="good" title="Bé for this pair">✓{mark.good > 1 ? mark.good : ''}</span>{/if}{#if mark.bad}<span class="type__mark" data-verdict="bad" title="Sona malament for this pair">✗{mark.bad > 1 ? mark.bad : ''}</span>{/if}</span>{/if}</span>
      {#if id !== 'show'}<span class="type__chance">{impossible ? 'not this pair' : s.chances ? chance(s.chances.get(id) ?? 0) : ''}</span>{/if}
      <span class="type__heard">{heard}</span>
      {#if id !== 'show'}
        {@const share = SHARES.get(id)}
        <span class="type__tags" aria-hidden="true">
          <span class="tag tag--feel">{TYPES.find((t) => t.id === id)?.feel}</span>
          <span class="tag tag--phases">{#each PHASE_LETTERS as [p, letter] (p)}<span class="tag__phase" data-on={(share?.[p] ?? 0) > 0 || undefined} data-now={p === s.phase || undefined}>{letter}</span>{/each}</span>
          {#each TAGS.get(id) ?? [] as tag (tag.text)}<span class="tag" data-kind={tag.kind}>{tag.text}</span>{/each}
        </span>
      {/if}
    </button>
    {#if id !== 'show'}{@render typeTip(id, impossible)}{/if}
  </li>
{/snippet}

{#snippet typeTip(id: TypeId, impossible: string | null)}
  {@const t = TYPES.find((x) => x.id === id)}
  <div class="type-tip" popover="hint" id="tip-{id}" role="tooltip">
    <p class="type-tip__feel"><strong>{t?.name}</strong>: {t?.feel}.</p>
    <dl class="type-tip__facts">
      <div><dt>Drawn in</dt><dd>{phaseWords(id)} of the show’s draws, for a pair that can play every type{#if s.facts}; this pair: {phaseWords(id, s.facts.caps)}{/if}.</dd></div>
      {#each TAGS.get(id) ?? [] as tag (tag.text)}<div><dt><span class="tag" data-kind={tag.kind}>{tag.text}</span></dt><dd>{tag.about}</dd></div>{/each}
      {#if impossible}<div><dt>This pair</dt><dd>{impossible}</dd></div>{/if}
    </dl>
  </div>
{/snippet}

<div class="tool" data-density="console">
  <header class="tool__bar">
    <h1 class="tool__title">Transitions</h1>
    <span class="tool__saving" role="status" data-testid="working">{s.working ?? (s.playing ? 'Playing' : s.paused ? 'Paused' : 'Stopped')}</span>
    {#if s.pending > 0}<span class="tool__saving" data-testid="pending">Pendent de desar ({s.pending})</span>{/if}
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
          <h3 class="group__title" id="lead-title">Start preview</h3>
          <SegmentedControl labelledby="lead-title" size="xs" sound={null} value={s.lead === 'whole' ? null : s.lead} options={[{ id: 'short', label: 'At the mix' }, { id: 'drum', label: '1 s before drum' }]} onchange={(id: 'short' | 'drum') => s.setLead(id)} />
        </div>
      </section>

      <section class="review__row" aria-label="Listen">
        <KeyButton label={s.working ? 'Cancel' : s.playing ? 'Pause' : 'Play'} keys="Space" shortcut="Space" color="green" size="s" icon={s.playing ? 'pause' : 'play'} onclick={s.toggle} data-testid="play" />
        <KeyButton label="Stop" keys="Esc" disabled={!s.working && !s.playing && !s.paused} onclick={s.halt} data-testid="stop" />
        <KeyButton label="B only" pressed={s.solo} color={s.solo ? 'cyan' : 'navy'} title="Mute A, drum and extra effects. Keep B’s actual entry." onclick={() => s.setSolo(!s.solo)} data-testid="solo" />
        <KeyButton label="Same again" keys="R" shortcut="R" size="s" icon="restart" disabled={!s.played} title="Exactly the same transition" onclick={() => s.setLead(s.lead)} data-testid="again" />
        <KeyButton label="Another take" keys="V" shortcut="V" size="s" icon="cycle" title="The same pair and type, drawn again: the engine varies each one" onclick={() => void s.play()} data-testid="take" />
        <KeyButton label="Drum’s ticks" disabled={s.solo} icon="drum" pressed={s.ticks} color={s.ticks ? 'cyan' : 'navy'} onclick={() => s.setTicks(!s.ticks)} />
        <label class="volume">Volume <input type="range" min="0" max="100" step="5" value={s.volume} oninput={(e) => s.setVolume(Number(e.currentTarget.value))} /></label>
      </section>

      <section class="pictures" aria-label="What played" data-stale={s.working != null || undefined}>
        <canvas bind:this={canvas} class="pictures__try" title="Click or drag to seek" onpointerdown={e => {
          if (!s.played || s.working || e.button !== 0) return;
          const el = e.currentTarget;
          const bounds = el.getBoundingClientRect();
          const length = s.played.playing.endsAt;
          const resume = s.playing;
          const position = (x: number) => length * (x - bounds.left) / bounds.width;
          el.setPointerCapture(e.pointerId);
          s.seek(position(e.clientX), false);
          el.onpointermove = move => s.seek(position(move.clientX), false);
          el.onlostpointercapture = () => {
            el.onpointermove = null;
            el.onlostpointercapture = null;
            if (s.paused) s.seek(s.lab.position(), resume);
          };
        }}></canvas>
        {#if s.played}
          {@const plan = s.played.playing.plan}
          <div class="review__row">
            <label class="volume">Cursor <input type="range" min="0" max={s.played.playing.endsAt} value={at} step="0.05" onchange={e => e.currentTarget.blur()} oninput={e => s.seek(+e.currentTarget.value)} /></label>
            <span>{(at - plan.T).toFixed(2)} s from B’s hook</span>
            <span>Click or drag to seek · Shift ← → 50 ms</span>
          </div>
        {/if}
      </section>
      <div class="sides">
        <SongPicker side="a" title="A, the song playing" deck={s.a} changing={s.changing.a} rows={s.rows} onsong={(id) => s.choose('a', id)} onhook={(i) => s.chooseHook('a', i)} onstep={(n) => s.stepHook('a', n)} />
        <SongPicker side="b" title="B, the next song" deck={s.b} changing={s.changing.b} rows={s.rows} onsong={(id) => s.choose('b', id)} onhook={(i) => s.chooseHook('b', i)} onstep={(n) => s.stepHook('b', n)} />
      </div>

      <section class="review__row" aria-label="The pair">
        <KeyButton label="Swap A and B" keys="S" shortcut="S" icon="swap" onclick={s.swap} data-testid="swap" />
        <KeyButton label="Another A" keys="A" shortcut="A" icon="shuffle" title="A new song playing; B stays" onclick={s.randomA} data-testid="random-a" />
        <KeyButton label="Another B" keys="B" shortcut="B" icon="shuffle" title="A new next song; A stays" onclick={s.randomB} data-testid="random-b" />
        <KeyButton label="Another pair" keys="P" shortcut="P" icon="shuffle" title="Both new" onclick={s.randomPair} data-testid="random-pair" />
        <KeyButton label="Go on from B" keys="N" shortcut="N" icon="skip" title="B becomes the song playing, and another song comes" onclick={s.goOn} data-testid="go-on" />
        {#if pairNotes.length}<span class="pair-notes" data-testid="pair-notes">This pair: {pairNotes.filter((n) => n.verdict === 'good').length} Bé, {pairNotes.filter((n) => n.verdict === 'bad').length} Sona malament</span>{/if}
      </section>

      <section class="review__row verdict" aria-label="Your verdict on what just played">
        <KeyButton label="Bé" keys="O" shortcut="O" icon="check" color={noting?.verdict === 'good' ? 'green' : 'navy'} disabled={!s.played} title="It sounds good: note it, with a comment if you like" onclick={() => openNote('good')} data-testid="note-good" />
        <KeyButton label="Sona malament" keys="M" shortcut="M" icon="close" color={noting?.verdict === 'bad' ? 'red' : 'navy'} disabled={!s.played} title="It sounds bad: note it, with a comment if you like" onclick={() => openNote('bad')} data-testid="note-bad" />
        {#if noting}
          <label class="verdict__form" data-verdict={noting.verdict}>
            <span class="verdict__what">{VERDICT_WORDS[noting.verdict]} · {noting.played.playing.plan.recipeName}, {noting.played.pair.a.title} → {noting.played.pair.b.title}</span>
            <input type="text" class="side__field" placeholder="A comment (optional)" maxlength={MAX_COMMENT} autocomplete="off" bind:value={comment} onkeydown={onNoteKey} use:focusNow data-testid="note-comment" />
          </label>
          <KeyButton label="Save" keys="Enter" color="green" busy={saving} onclick={() => void saveNote()} data-testid="note-save" />
          <KeyButton label="Cancel" keys="Esc" variant="soft" onclick={closeNote} />
        {/if}
      </section>

      {#if s.played}
        {#key s.played}
          <section class="result" aria-live="polite" data-testid="result">
            <h2 class="review__title" data-testid="recipe">{s.played.playing.plan.recipeName}</h2>
            {#if s.played.fellBack}<p class="result__why" data-testid="why">{s.played.fellBack}</p>{:else if s.played.take.asked == null}<p>The show’s pick.</p>{/if}
            {#if s.played.blendLater}<p class="result__why" data-testid="blend-later">B is still being stretched to A’s tempo, so this try left the Blends out. Another take (V) in a few seconds can draw them.</p>{/if}
          </section>
        {/key}
      {:else if chosen}
        <p>{chosen.heard}</p>
      {/if}
        {#key s.played}
          <dl class="result__facts" data-testid="facts">
            {#each words as { label, value } (label)}<div><dt>{label}</dt><dd>{value}</dd></div>{/each}
          </dl>
        {/key}


      <section class="notes" aria-labelledby="notes-title">
        <h2 class="group__title" id="notes-title">{s.notes?.length ? `Notes · ${s.notes.length}` : 'Notes'}</h2>
        {#if s.notes == null}
          <p class="side__words">Reading the notes…</p>
        {:else if !s.notes.length}
          <p class="side__words">No notes yet. After a try, «Bé» (O) or «Sona malament» (M), with a comment if you like: each is kept in data/repertoires/&lt;repertoire&gt;/transition-notes.jsonl.</p>
        {:else}
          <ol class="notes__list" data-testid="notes">
            {#each shownNotes as n (n.at + n.seed)}
              <li class="note" data-verdict={n.verdict} data-this-pair={(n.a.id === s.a?.row.id && n.b.id === s.b?.row.id) || undefined}>
                <span class="note__verdict">{n.verdict === 'good' ? '✓' : '✗'} {VERDICT_WORDS[n.verdict]}</span>
                <span class="note__what"><strong>{n.playedName}</strong>{#if n.askedType && n.askedType !== n.playedType} (asked {n.askedName}){/if} · {noteTitle(n)} · {PHASE_WORDS[n.phase]}, {n.paceSec} s</span>
                <time class="note__when" datetime={n.at}>{clock(n.at)}</time>
                <KeyButton label="Replay" icon="restart" variant="soft" title="Play this try again exactly: its pair, hooks, type, Phase, Pace and draw" onclick={() => void s.replay(replayOf(n))} data-testid="replay" />
                {#if n.comment}<span class="note__comment">{n.comment}</span>{/if}
              </li>
            {/each}
          </ol>
          {#if s.notes.length > NOTES_SHOWN}<button type="button" class="link" onclick={() => (allNotes = !allNotes)}>{allNotes ? 'Fewer' : `All ${s.notes.length}`}</button>{/if}
        {/if}
      </section>
    </main>
  </div>

  {#if s.a && s.b && !s.awake}
    <div class="wake"><KeyButton label="Start listening" keys="any key" color="green" size="s" icon="play" onclick={() => s.wake()} data-testid="wake" /></div>
  {/if}
</div>
