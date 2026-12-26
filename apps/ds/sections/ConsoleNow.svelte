<!--
  The gallery's console compositions (console density only): NowPlaying, NowLine and NextSong, the app's own
  components, and the cluster's big button in each of its scenes (ThumbCluster's bottom place, ACTIONS presets), each in its main looks from the demo fixtures (packages/ui/fixtures/states.ts) with the long title
  (R9: «All I Want for Christmas Is You») where a song shows. Each specimen gets a ConsoleModel stand-in
  (ConsoleStub.svelte) with that fixture's state and a clock fixed at the page's load, so a snapshot is the same every
  time. Captions in English (GLOSSARY.md); the panels' words are Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import LongPressButton from '../../../packages/ui/components/LongPressButton.svelte';
  import { flowOf } from '../../../packages/ui/flow.ts';
  import { ACTIONS, asDefault } from '../../console/actions.ts';
  import { S } from '../../console/strings.ts';
  import type { CheckMusicInfo } from '@quina/protocol';
  import { FIXTURE_SONGS, FIXTURES, type FullState } from '../../../packages/ui/fixtures/states.ts';
  import { SAMPLE_PLAN } from '../../../packages/ui/fixtures/plan.ts';
  import IntervalMusic from '../../console/components/IntervalMusic.svelte';
  import IntervalPanel from '../../console/components/IntervalPanel.svelte';
  import NextSong from '../../console/components/NextSong.svelte';
  import PacePanel from '../../console/components/PacePanel.svelte';
  import RoundPrizes from '../../console/components/RoundPrizes.svelte';
  import NowLine from '../../console/components/NowLine.svelte';
  import NowPlaying from '../../console/components/NowPlaying.svelte';
  import ConsoleStub from './ConsoleStub.svelte';

  /** R9's long title, as a fixture song. */
  const LONG_ID = 1;
  const LONG = { songId: LONG_ID, title: FIXTURE_SONGS[LONG_ID]?.[0] ?? '', artist: FIXTURE_SONGS[LONG_ID]?.[1] ?? '' };
  const now = Date.now();

  /** A fixture's state at `now`, its playing song (or its next one) the long title; `autoOff`: auto-advance off. */
  function stub(fixture: string, { current = false, next = false, autoOff = false }: { current?: boolean; next?: boolean; autoOff?: boolean } = {}) {
    const script = FIXTURES[fixture]?.(now);
    if (!script) throw new Error(`ds: no fixture ${fixture}`);
    const base = script.state as FullState;
    const state = {
      ...base,
      ...(current && base.current ? { current: { ...base.current, ...LONG } } : {}),
      ...(next && base.next ? { next: { ...base.next, ...LONG } } : {}),
      ...(autoOff ? { autoAtMs: null, game: { ...base.game, autoAdvance: false } } : {}),
    };
    return { show: { state, flow: flowOf(state), now, demo: true } };
  }

  /** The Break's panels also read the plan and ask what they may send (nothing is sent from the gallery). `pressable`:
   *  a press is taken as sent, so ⏮ or ⏭ shows its busy look (on the gallery's still clock it stays busy). */
  const breakStub = (fixture: string, { pressable = false } = {}) => ({ ...stub(fixture), spotify: { view: null, rows: { upcoming: [] } }, plan: SAMPLE_PLAN, can: () => true, act: () => (pressable ? 'gallery' : null) });
  const BREAK = [
    { caption: 'Break music on the tablet with the previous, background and next controls', model: breakStub('interval'), panel: 'music', look: 'tablet' },
    { caption: 'Background music during a Break. Play resumes the interrupted track.', model: breakStub('intervalPausa'), panel: 'music', look: 'tablet' },
    { caption: 'Silence all. Play starts the local playlist again.', model: breakStub('intervalSilent'), panel: 'music', look: 'tablet' },
    { caption: 'The first track in a Break has no previous track', model: breakStub('intervalFirst'), panel: 'music', look: 'tablet' },
    { caption: 'Long names are cut off while the controls keep their size', model: breakStub('intervalLong'), panel: 'music', look: 'tablet' },
    { caption: 'The Throw temporarily hides playback controls', model: breakStub('intervalThrow'), panel: 'music', look: 'tablet' },
    { caption: 'On phones the song moves below the cover and controls', model: breakStub('intervalLong'), panel: 'music', look: 'phone' },
    { caption: 'The same player at the doors', model: breakStub('beforeMusic'), panel: 'music', look: 'tablet' },
    { caption: 'the Break’s time: −5 −1 [«Acaba a les», a native time field] +1 +5, the minutes left in a small ring (F50, F51)', model: breakStub('interval'), panel: 'time', look: null },
    { caption: 'the next round’s prizes, nothing else (F53); the same panel at its intro (F57). No tabs under it in the Break either (Q25): on the tablet it takes the rest of the column', model: breakStub('interval'), panel: 'prizes', look: null },
    { caption: 'on a wider column (the laptop’s); press ⏭ or ⏮: busy, its three dots in its icon’s place, so nothing changes size or moves (music-skip)', model: breakStub('interval', { pressable: true }), panel: 'music', look: 'wide' },
    { caption: 'the prizes with less room than they need (a short tablet column, or under Pausa’s panel): they scroll inside the panel, fading out at an edge with more beyond it (list-fade), never cut silently', model: breakStub('interval'), panel: 'prizes', look: 'short' },
  ] as const;

  /** The round's Hold after a fail (`checkFailed`), its fail song playing, named once heard (F77, `holdMusicTrack`). */
  function failHoldStub(heard: boolean) {
    const { show } = stub('hold');
    const hold = show.state.hold && { ...show.state.hold, reason: 'checkFailed' as const, holdMusic: true };
    const track = heard ? { title: 'Grand Prix - Low Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-low-place.jpg' } : null;
    const state = { ...show.state, current: null, hold, holdMusic: true, holdMusicTrack: track };
    return { show: { ...show, state, flow: flowOf(state) } };
  }
  /** The round's Hold after Parlem cancelled the Spin out of a Line's Celebration on the victory track: that track plays
   *  on (D367: the same one, past its intro), `celebrationMusicPlaying`, named once heard. */
  function afterCelebrationStub(heard: boolean) {
    const { show } = stub('hold');
    const hold = show.state.hold && { ...show.state.hold, reason: 'cancel' as const };
    const track = heard ? { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' } : null;
    const state = { ...show.state, current: null, celebration: null, hold, celebrationMusicPlaying: { music: 'victory' as const, winningSongId: null, track } };
    return { show: { ...show, state, flow: flowOf(state) } };
  }
  const NOW_PLAYING = [
    { caption: 'in play, auto-advance counting down to the next Spin, «+7 s» at the ring’s bottom-right: the Spin’s length (F17); the long title stops at two lines (R9)', model: stub('play', { current: true }) },
    { caption: 'a Spin landing: its seconds in the ring’s centre, the dashes turning (F17; no chip, F14; no line names who started it, F15)', model: stub('spin', { current: true }) },
    { caption: 'Parlem (a Hold): the ring’s cyan with its pause bars and the mic badge, «+7 s» for the Spin Següent starts; no chip under the song says it again (Q30), and how long it has lasted is in Parlem’s corner', model: stub('hold', { current: true }) },
    { caption: 'Aguanta: the ring’s purple with its pause bars and the hand badge, no chip (Q30)', model: stub('stay', { current: true }) },
    { caption: 'auto-advance off: the ring’s breathing «press Següent» disc and its badge, no chip (Q30)', model: stub('play', { current: true, autoOff: true }) },
    { caption: 'the round’s Hold after a fail: «Música d’error», by its kind until the room hears its fail song', model: failHoldStub(false) },
    { caption: 'the same Hold once its fail song comes in: its name and cover (F77; the cover comes from the relay)', model: failHoldStub(true) },
    { caption: 'Parlem cancelled the Spin out of a Line’s Celebration on the victory track, which comes back (D367): «Música de celebració» until the room hears it, never «No sona cap cançó»', model: afterCelebrationStub(false) },
    { caption: 'the same once it comes in: its name and cover', model: afterCelebrationStub(true) },
  ];
  /** A Check's fixture with Hold music playing with it instead of the round's song (F77, the engine's `check.music`):
   *  no Celebration (it waits for the Check) and no song. */
  function checkMusicStub(fixture: string, music: CheckMusicInfo) {
    const { show } = stub(fixture);
    const state = { ...show.state, current: null, celebration: null, holdMusic: music.mood === 'error', check: show.state.check && { ...show.state.check, music } };
    return { show: { ...show, state, flow: flowOf(state) } };
  }
  const VICTORY = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  const LOW_PLACE = { title: 'Grand Prix - Low Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-low-place.jpg' };
  const NOW_LINE = [
    { caption: 'in a Check: the song playing, far down under it; the small ring at its right says so, a speaker in the Hold’s cyan (Q3: no «Ara sona» label, no «baixa» chip; its words are only spoken)', model: stub('check', { current: true }) },
    { caption: 'the last card’s plaque after «Celebrem!», a victory track with its own fanfare (F77): named from its start (its cover comes from the relay), at its level, so the ring shows the Check (its rosette disc), not the speaker', model: checkMusicStub('checkCuePass', { mood: 'celebration', track: VICTORY, low: false }) },
    { caption: 'a fail cue whose fail song has its own fanfare (F77): named, at its level; a fail song with no title in its file says «Música d’error»', model: checkMusicStub('checkCueFail', { mood: 'error', track: LOW_PLACE, low: false }) },
    { caption: 'a late claim’s Check over a Celebration on the victory track, after its first reveal: the track, far down (before the first reveal it plays at its level: the Check’s disc)', model: checkMusicStub('check', { mood: 'celebration', track: VICTORY, low: true }) },
    { caption: 'over the claim pad, which holds the round in Aguanta: the ring’s purple pause bars, as NowPlaying’s', model: stub('stay', { current: true }) },
    { caption: 'over Cerca in play: the ring counting down to the next Spin, as NowPlaying’s (no corner badge, no «+7 s»: its size)', model: stub('play', { current: true }) },
    { caption: 'a throw song (the Interval’s): its chip in its colour starting the artist’s line (F48); no ring while the show only waits', model: stub('intervalThrow') },
  ];
  /** The big place at the cluster's foot, as ThumbCluster draws it per scene (logic/cluster-layout.ts). */
  const BIG = [
    { caption: 'in play: Següent, the default action (A only: no orange ring on a big button, F35)', preset: asDefault(ACTIONS.next, true) },
    {
      caption: 'Q33: another console has its claim pad or finalists’ pad open (it holds the round): Següent greyed on every other console, its note says where; the remote’s A presses that pad’s big button there instead (Q34)',
      preset: { ...ACTIONS.next, disabled: true, note: S.cluster.padOpenElsewhere('Tauleta') },
    },
    { caption: 'a round introduced: «Barreja», the default action in Següent’s place (F2, 29 Nov), with no note (Q29)', preset: asDefault(ACTIONS.shuffle, true) },
    { caption: 'a Bingo’s Celebration: «Passa al descans», the default action in Següent’s place (F22, 29 Nov)', preset: asDefault(ACTIONS.toInterval, true) },
    { caption: 'a break: «Introducció» with «següent quina» as its subtitle (`sub`, F47), the default action (D195)', preset: asDefault(ACTIONS.roundIntro, true) },
    { caption: 'the doors: «Començar la nit», a tap only, never A’s (D304)', preset: ACTIONS.nightStart },
  ];
  const noop = () => {};
  /** The next song's own switch works here too: it folds into the button and back. */
  function nextStub(fixture: string, hidden = false) {
    let nextHidden = $state(hidden);
    return {
      ...stub(fixture, { next: true }),
      can: () => true,
      act: () => null,
      get nextHidden() {
        return nextHidden;
      },
      setNextHidden: (on: boolean) => {
        nextHidden = on;
      },
    };
  }
  const NEXT_SONG = [
    { caption: 'in play, over the Pace: the next song, private to the console (dashed), the long title; the switch in its corner hides it', model: nextStub('play') },
    { caption: 'hidden: the panel folds into the button with the record, at the end of the Pace’s row (next-fold); press it and it opens again. The record is the same for every song and never turns by itself', model: nextStub('play', true) },
    { caption: 'a Spin landing on it: no countdown here, it’s in the ring’s centre (F17)', model: nextStub('spin') },
    { caption: 'a Suspense: nothing at its right (Q30): the ring shows the Suspense and its countdown, and so does Aguanta’s «Suspens» strip («s’allibera sol en N s»)', model: nextStub('suspense') },
  ];
</script>

{#snippet cell(caption: string, body: Snippet)}
  <figure class="ds-gallery__cell">
    <div class="ds-gallery__stage" lang="ca">{@render body()}</div>
    <figcaption>{caption}</figcaption>
  </figure>
{/snippet}

<section class="ds-gallery__section" aria-labelledby="cmp-now">
  <h2 id="cmp-now">Console compositions: NowPlaying, NowLine, the cluster’s big button, the Break’s panels, NextSong</h2>
  <p class="ds-prose">
    The console’s own compositions of the design system’s pieces (SongTile, Ring, Cover, Panel), with the demo fixtures’ states.
    Their clock stands at the page’s load, so the rings and countdowns hold still here. NowPlaying and NextSong draw no
    «Ara sona» or «Següent» label (F16, 29 Nov): their headings are visually hidden, the regions’ names for a screen
    reader; nor does the one-line NowLine (Q3), whose section is named «Ara sona: …». No chip under a song repeats the
    ring’s state (Q30): the ring shows it, NowLine’s small one too.
  </p>

  <h3>NowPlaying</h3>
  <div class="ds-gallery__grid ds-cmp__grid ds-cmp__grid--now">
    {#each NOW_PLAYING as s (s.caption)}
      {#snippet b()}<ConsoleStub model={s.model}><NowPlaying /></ConsoleStub>{/snippet}
      {@render cell(s.caption, b)}
    {/each}
  </div>

  <h3>NowLine</h3>
  <div class="ds-gallery__grid ds-cmp__grid ds-cmp__grid--line">
    {#each NOW_LINE as s (s.caption)}
      {#snippet b()}<ConsoleStub model={s.model}><NowLine /></ConsoleStub>{/snippet}
      {@render cell(s.caption, b)}
    {/each}
  </div>

  <h3>The cluster’s big button</h3>
  <p class="ds-prose">
    The cluster’s bottom place (ThumbCluster) holds the scene’s main action, under the thumbs: what the remote’s A sends
    when it’s the default. «Barreja» and «Passa al descans» moved here from the round’s and the Celebration’s panels.
  </p>
  <div class="ds-gallery__grid ds-cmp__grid ds-cmp__grid--big">
    {#each BIG as b (b.caption)}
      {#snippet s()}<Button {...b.preset} />{/snippet}
      {@render cell(b.caption, s)}
    {/each}
    {#snippet end()}<LongPressButton {...ACTIONS.nightEnd} onconfirm={noop} />{/snippet}
    {@render cell('the last round’s Celebration of its Quina: «Acabar la nit», a long press, never A’s (D364)', end)}
  </div>

  <h3>Between rounds: the Break’s panels</h3>
  <div class="ds-gallery__grid ds-cmp__grid ds-cmp__grid--now">
    {#each BREAK as s (s.caption)}
      {#snippet b()}
        <div class="ds-cmp__break" data-look={s.look ?? undefined}>
          <ConsoleStub model={s.model}>
            {#if s.panel === 'music'}<IntervalMusic />{:else if s.panel === 'time'}<IntervalPanel />{:else}<RoundPrizes round={4} />{/if}
          </ConsoleStub>
        </div>
      {/snippet}
      {@render cell(s.caption, b)}
    {/each}
  </div>

  <h3>NextSong</h3>
  <div class="ds-gallery__grid ds-cmp__grid">
    {#each NEXT_SONG as s (s.caption)}
      {#snippet b()}<ConsoleStub model={s.model}><NextSong><PacePanel /></NextSong></ConsoleStub>{/snippet}
      {@render cell(s.caption, b)}
    {/each}
  </div>
</section>

<style>
  @layer app {
  /* About a console column's width */
  .ds-cmp__grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 26rem), 1fr));
  }

  .ds-cmp__grid--now {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 34rem), 1fr));
  }

  /* The cluster's column on the tablet (its big place is about 34rem wide), so the big labels keep to one line */
  .ds-cmp__grid--big {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 34rem), 1fr));
  }

  /* The line runs across the Check's column: one a row */
  .ds-cmp__grid--line {
    grid-template-columns: minmax(0, 52rem);
  }

  /* The Break's panels at about the tablet's column (589 px at 1180 × 820); a wide one across the grid */
  .ds-cmp__break {
    display: flex;
    flex-direction: column;
    max-inline-size: 36.75rem;
  }

  .ds-gallery__cell:has(> .ds-gallery__stage > .ds-cmp__break:is([data-look='wide'], [data-look='tablet'])) {
    grid-column: 1 / -1;
  }

  /* «Ara sona» at the tablet's column exactly (589 px at 1180 × 820), whatever the gallery's cell */
  .ds-cmp__break[data-look='tablet'] {
    inline-size: min(100%, 36.75rem);
  }

  .ds-cmp__break[data-look='wide'] {
    max-inline-size: 52rem;
  }

  /* A 360 px phone's panel */
  .ds-cmp__break[data-look='phone'] {
    max-inline-size: 21rem;
  }

  /* As the tablet's Break leaves the prizes: less room than they need */
  .ds-cmp__break[data-look='short'] {
    block-size: 12rem;
  }

  .ds-cmp__break[data-look='short'] > :global(.round-prizes) {
    flex: 0 1 auto;
    min-height: 0;
  }
  }
</style>
