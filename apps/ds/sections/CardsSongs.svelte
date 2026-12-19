<!--
  The gallery's cards and songs family (K: components-v2.md § 5, D1–D6; the user's comments #70–#83, comments-27nov.md
  D-q, D-r, D-s). Every component in its variants and states, with the long titles (R9) and the white and black card
  themes (R10). Captions in English; the songs, names and labels are UI content (Catalan, from the fixtures).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import CardCell from '../../../packages/ui/components/CardCell.svelte';
  import Cover from '../../../packages/ui/components/Cover.svelte';
  import MiniCard from '../../../packages/ui/components/MiniCard.svelte';
  import PlayerCard from '../../../packages/ui/components/PlayerCard.svelte';
  import SongTile from '../../../packages/ui/components/SongTile.svelte';
  import TypeSideLabel from '../../../packages/ui/components/TypeSideLabel.svelte';
  import { COVER_SIZES } from '../../../packages/ui/components/cover.ts';
  import { CELL_LOOKS, cellLook, type CellState } from '../../../packages/ui/components/card-looks.ts';
  import type { Catalog } from '../../../packages/ui/data/catalog.ts';
  import { FIXTURE_SONGS } from '../../../packages/ui/fixtures/states.ts';
  import CardMark from '../../player/components/CardMark.svelte';
  import Reel from '../../player/components/Reel.svelte';
  import { roundOrder, spinStart } from '../../player/logic/drum.ts';
  import { pulseStyle } from '../../player/logic/beat.ts';
  import { BEAT_PULSE, beatsPerSide, pulseCss, sidePulseGrid, type PulseCss } from '../../../packages/rules/beat-glide.ts';
  import { BeatPulseDriver } from '../../../packages/ui/motion/beat-pulse.ts';
  import { pinBob } from '../../player/device/bob.ts';
  import type { FakeOutSide, PublicLanding, PublicSpin } from '../../player/feed/public.ts';
  import './cards-songs.css';

  let { phone, cell }: { phone: boolean; cell: Snippet<[string, Snippet]> } = $props();

  const title = (id: number) => FIXTURE_SONGS[id]?.[0] ?? `Cançó ${id}`;
  const artist = (id: number) => FIXTURE_SONGS[id]?.[1] ?? '';
  /** Long-title songs (R9): «All I Want for Christmas Is You» (1), «SUPERESTRELLA» (60). */
  const LONG = [1, 60];
  const NORMAL = '#cfe8ff';
  const ESPECIAL = '#ffd9e8';
  /** A card's 12 songs, long titles included. */
  const CARD = [2, 17, 60, 16, 11, 15, 31, 1, 3, 5, 14, 20];
  const marked = new Set([2, 17, 15, 31, 3]);
  const playingSong = 15;
  const crossed = new Set([17, 31]);
  const catalog: Catalog = {
    cards: new Map(),
    songs: new Map(Object.entries(FIXTURE_SONGS).map(([id, [t, a]]) => [Number(id), { id: Number(id), title: t, artist: a }])),
    cardTypes: null,
  };
  const now = Date.now();

  /** The drum: the fixtures' songs in a round's order (its public seed), and landings on it. */
  const ORDER = roundOrder(Object.keys(FIXTURE_SONGS).map(Number), 2026, 3);
  const LANDED: PublicLanding = { position: 4, songId: 7, atMs: now - 5000 };
  const LONG_LANDED: PublicLanding = { position: 4, songId: 1, atMs: now - 5000 };
  const FEW = ORDER.slice(0, 4);
  const FEW_LANDED: PublicLanding = { position: 40, songId: FEW[1] as number, atMs: now - 5000 };
  /** The live drum (phone density only): a Spin every 12 s, 7 s long, landing on a song of a fixed story, its song public
   *  from its start as the show's (D277). As in a round, the landings pile up, so each Spin's ring has one tile fewer than
   *  the one before (it starts over when a dozen are left). Every other Spin fakes out (F4), its decoy on alternate sides:
   *  the show's engine draws it by the Phase (F61, from 1 Spin in 10 early to 1 in 2 in the final) and the Spin carries it
   *  (PublicSpin.fakeOut), so the gallery shows one each 24 s. The effect keeps the story itself and only writes these (it
   *  reads none of them), so its own writes never run it again. */
  let liveSpin = $state.raw<PublicSpin | null>(null);
  let liveLandings = $state.raw<PublicLanding[]>([LANDED]);
  const liveLanding = $derived(liveLandings[liveLandings.length - 1] ?? LANDED);
  let liveNow = $state(now);
  $effect(() => {
    if (!phone) return;
    let n = 0;
    let story: PublicLanding[] = [LANDED];
    const cycle = () => {
      const t = Date.now();
      let ring = spinStart(ORDER, story).ring;
      if (ring.length < 12) {
        story = [LANDED];
        liveLandings = story;
        ring = spinStart(ORDER, story).ring;
      }
      const songId = ring[(n * 17 + 23) % ring.length] as number;
      const spinSeed = (n * 2654435761) >>> 0;
      const fakeOut: FakeOutSide | null = n % 2 === 0 ? (n % 4 === 0 ? 1 : -1) : null;
      const spin: PublicSpin = { startAtMs: t + 1000, landAtMs: t + 8000, spinSeed, targetId: songId, ...(fakeOut ? { fakeOut } : {}) };
      liveSpin = spin;
      liveNow = t;
      const landAt = setTimeout(() => {
        liveSpin = null;
        story = [...story, { position: (story.at(-1)?.position ?? 4) + 1, songId, atMs: spin.landAtMs ?? Date.now() }];
        liveLandings = story;
        liveNow = Date.now();
        n += 1;
      }, 8300);
      return landAt;
    };
    let pending = cycle();
    const every = setInterval(() => (pending = cycle()), 12_000);
    const clock = setInterval(() => (liveNow = Date.now()), 250);
    return () => {
      clearTimeout(pending);
      clearInterval(every);
      clearInterval(clock);
    };
  });

  /** The console's Check example, in the user's order (#77): ok, fail, playing, future ok, no hint. */
  const CHECK_ORDER: { state: CellState; ahead?: number; caption: string }[] = [
    { state: 'landed', caption: 'ok: landed ✓' },
    { state: 'missed', caption: 'fail: ✗, the cover grey' },
    { state: 'playing', caption: 'playing: the ring runs, a play disc' },
    { state: 'upcomingOk', ahead: 2, caption: 'future ok: upcoming (#78), its private ✓ dashed, «+2»' },
    { state: 'pending', caption: 'no hint: still to reveal, as the room sees it' },
  ];
  const CHECK_MORE: { state: CellState; ahead?: number; caption: string }[] = [
    { state: 'upcomingOk', ahead: 1, caption: 'next: the orange ring and glow, «SEGÜENT»' },
    { state: 'upcomingFail', ahead: 3, caption: 'future fail: its private ✗ dashed, «+3»' },
    { state: 'skipped', caption: 'skipped: after the reveals stop' },
    { state: 'idle', caption: 'idle: a Line’s other rows (the Check fades the whole cell)' },
  ];
  const label = (id: number, state: string) => `${title(id)}: ${state}`;

  /** `mark-bob` (phone density): the marks bob at this tempo and bar, from the page's load as a downbeat; a new tempo or
   * bar glides to it (`beat-glide`), as a change of song does. */
  let bobBpm = $state(120);
  let bobBar = $state(4);
  let bobLoop = $state.raw<PulseCss | null>(null);
  const bobDriver = typeof performance === 'undefined' ? null : new BeatPulseDriver((state, t) => (bobLoop = pulseCss(state, t, 2)));
  const loadedAt = typeof performance === 'undefined' ? 0 : performance.now();
  $effect(() => {
    bobDriver?.hear(sidePulseGrid({ bpm: bobBpm, beatsPerBar: bobBar, downbeatMs: loadedAt }), Date.now());
  });
  $effect(() => () => bobDriver?.stop());
  const bobCss = $derived(bobLoop ? pulseStyle(bobLoop) : null);
  const BOB_MARKS: [number, number][] = [[2, 1], [17, 4], [15, 7], [31, 9]];
</script>

{#snippet grid(identity: number, crosses = false, holds = true)}
  <ul class="card-grid">
    {#each CARD as id (id)}
      {@const isMarked = crosses ? crossed.has(id) : marked.has(id)}
      <CardCell
        class="card-grid__cell"
        songId={id}
        title={title(id)}
        label={label(id, isMarked ? 'ha sonat' : 'no ha sonat')}
        coverFallback="empty"
        {...cellLook(isMarked ? (crosses ? 'crossed' : 'marked') : 'empty', { playing: holds && !crosses && id === playingSong })}
      >
        {#if isMarked && crosses}
          <span class="card-grid__cross" aria-hidden="true"><svg class="cross" viewBox="0 0 24 24"><path class="cross__edge" d="M6 6l12 12M18 6L6 18" /><path class="cross__mark" d="M6 6l12 12M18 6L6 18" /></svg></span>
        {:else if isMarked}
          <span class="card-grid__kernel" style:--tilt="{(id % 5) * 6 - 12}deg" aria-hidden="true"><CardMark {identity} decorative /></span>
        {/if}
      </CardCell>
    {/each}
  </ul>
{/snippet}

<section class="ds-gallery__section" aria-labelledby="k">
  <h2 id="k">Cards and songs (D1–D6)</h2>
  <p class="ds-prose">
    Recipes turn game state into these components' generic props through one looks table (§ 11.5:
    <code>card-looks.ts</code>); none paints a colour of its own. The projector builds the same markup in plain TS and shares the CSS.
  </p>

  {#if phone}
    <h3>D1 · PlayerCard</h3>
    <p class="ds-gallery__note">
      Played songs fade a little so the ones to come stand out (#70); titles hyphenate and stop at two lines (#71). The count pill
      shows only where songs are counted (<code>showRemaining</code>, #72), at 0 the rosette alone, no frame, a subtle sticker (a thin
      white rim and a small drop; 28 Nov, D289); DEMPEUS / ASSEGUT take the same place, beside the number on the header's one line, compact too (#73; a size smaller
      on a card under 22rem, as on these). The song playing now (#74; here «Cuídate») is marked very clearly (§8 Y1): its cover at full strength,
      no veil, the design system's 4 px running orange ring, slightly see-through (85 %), with its glow, uncut. A card holding it
      keeps its count, in an orange pill ringed by the same running dashes (card-playing); on the warm colours (corn, red, pink,
      orange) the pill gets a paper halo and paper dashes, so it never melts into the band. No near-win marking any more (§8 Y1).
    </p>
    <div class="ds-gallery__grid ds-gallery__grid--cards">
      {#snippet c1()}
        <PlayerCard identity={1} name="Àvia" number="#123" showRemaining remaining={1} remainingLabel="En falta 1" countColor="orange" countRing="running">
          {#snippet mark()}<span class="swatch"><CardMark identity={1} decorative /></span>{/snippet}
          {@render grid(1)}
        </PlayerCard>
      {/snippet}
      {@render cell('holding the song playing now: the count in orange, ringed by running dashes; played faded, playing very clear', c1)}
      {#snippet c2()}
        <PlayerCard identity={2} name="Superestrella de la Quina Quina" number="#57" glow="gold" showRemaining remaining={0} remainingLabel="No en falta cap">
          {#snippet mark()}<span class="swatch"><CardMark identity={2} decorative /></span>{/snippet}
          {@render grid(2, false, false)}
        </PlayerCard>
      {/snippet}
      {@render cell('glow (a win): ringed in the card’s own colour; 0 to go: the bare rosette, a sticker; a long name', c2)}
      {#snippet c3()}
        <PlayerCard identity={5} name="Tieta" number="#88" glow="green" data-stand="standing">
          {#snippet mark()}<span class="swatch"><CardMark identity={5} decorative /></span>{/snippet}
          {#snippet status()}<span class="player-card__stand"><span class="stand-badge" data-state="standing">Dempeus</span></span>{/snippet}
          {@render grid(5, true)}
        </PlayerCard>
      {/snippet}
      {@render cell('standing (glow green, DEMPEUS); crossed songs', c3)}
      {#snippet c4()}
        <PlayerCard identity={3} name="Pare" number="#201" sunk data-stand="seated">
          {#snippet mark()}<span class="swatch"><CardMark identity={3} decorative /></span>{/snippet}
          {#snippet perched()}<span class="player-card__nino-slot" aria-hidden="true"><span class="player-card__nino"></span></span>{/snippet}
          {#snippet status()}<span class="player-card__stand"><span class="stand-badge" data-state="seated">Assegut</span></span>{/snippet}
          {@render grid(3, true)}
        </PlayerCard>
      {/snippet}
      {@render cell('sunk: tilted round its centre, room kept for its drop and corners', c4)}
      {#snippet c5()}
        <PlayerCard identity={8} name="Neu" number="#312" showRemaining remaining={3} remainingLabel="En falten 3">
          {#snippet mark()}<span class="swatch"><CardMark identity={8} decorative /></span>{/snippet}
          {@render grid(8, false, false)}
        </PlayerCard>
      {/snippet}
      {@render cell('the white card (identity 8, R10); counting, not holding the song playing now: the paper pill', c5)}
      {#snippet c6()}
        <PlayerCard identity={9} name="Barret" number="#404" showRemaining remaining={2} remainingLabel="En falten 2" countColor="orange" countRing="running">
          {#snippet mark()}<span class="swatch"><CardMark identity={9} decorative /></span>{/snippet}
          {@render grid(9)}
        </PlayerCard>
      {/snippet}
      {@render cell('the black card (identity 9, R10): its mark outlined in paper; holding the song playing now', c6)}
      {#snippet c7()}
        <PlayerCard identity={6} name="Corona" number="#215" showRemaining remaining={2} remainingLabel="En falten 2" countColor="orange" countRing="running">
          {#snippet mark()}<span class="swatch"><CardMark identity={6} decorative /></span>{/snippet}
          {@render grid(6)}
        </PlayerCard>
      {/snippet}
      {@render cell('the orange card (identity 6) holding the song playing now: the orange pill gets a paper halo and paper dashes, so it doesn’t melt into its band', c7)}
    </div>
    <h4>Long names (R9): the name field's 20 letters, a mark's own name</h4>
    <div class="ds-gallery__grid ds-gallery__grid--cards">
      {#each [['Gra de blat de moro', 'standing'], ['Àvia Montserrat Puig', 'seated'], ['WWWWWWWWWWWWWWWWWWWW', 'count'], ['Superestrelladelanit', 'count']] as [name, kind] (name)}
        {#snippet n()}
          <PlayerCard identity={kind === 'seated' ? 3 : 1} {name} number="#412" compact glow={kind === 'standing' ? 'green' : null} showRemaining={kind === 'count'} remaining={2} remainingLabel="En falten 2" data-stand={kind === 'count' ? undefined : kind}>
            {#snippet mark()}<span class="swatch"><CardMark identity={kind === 'seated' ? 3 : 1} decorative /></span>{/snippet}
            {#snippet perched()}{#if kind !== 'count'}<span class="player-card__nino-slot" aria-hidden="true">{#if kind === 'seated'}<span class="player-card__nino"></span>{/if}</span>{/if}{/snippet}
            {#snippet status()}{#if kind !== 'count'}<span class="player-card__stand"><span class="stand-badge" data-state={kind}>{kind === 'seated' ? 'Assegut' : 'Dempeus'}</span></span>{/if}{/snippet}
          </PlayerCard>
        {/snippet}
        {@render cell(`«${name}», ${kind === 'count' ? 'counting' : kind === 'seated' ? 'ASSEGUT' : 'DEMPEUS'}: two lines at most, the number beside it`, n)}
      {/each}
    </div>
    <div class="ds-gallery__grid ds-gallery__grid--cards">
      {#snippet k1()}<PlayerCard identity={4} name="Germà" number="#312" compact showRemaining remaining={4} remainingLabel="En falten 4">{#snippet mark()}<span class="swatch"><CardMark identity={4} decorative /></span>{/snippet}</PlayerCard>{/snippet}
      {@render cell('compact, counting', k1)}
      {#snippet k2()}<PlayerCard identity={3} name="Pare" number="#201" compact data-stand="seated">{#snippet mark()}<span class="swatch"><CardMark identity={3} decorative /></span>{/snippet}{#snippet status()}<span class="player-card__stand"><span class="stand-badge" data-state="seated">Assegut</span></span>{/snippet}</PlayerCard>{/snippet}
      {@render cell('compact, ASSEGUT (#73)', k2)}
      {#snippet k3()}<PlayerCard identity={8} name="Neu" number="#312" compact showRemaining remaining={0} remainingLabel="No en falta cap">{#snippet mark()}<span class="swatch"><CardMark identity={8} decorative /></span>{/snippet}</PlayerCard>{/snippet}
      {@render cell('compact, white, 0 to go: the bare rosette', k3)}
      {#snippet k4()}<PlayerCard identity={9} name="Barret" number="#404" compact>{#snippet mark()}<span class="swatch"><CardMark identity={9} decorative /></span>{/snippet}</PlayerCard>{/snippet}
      {@render cell('compact, black, not counting', k4)}
    </div>
  {:else}
    <p class="ds-gallery__note">D1 · PlayerCard is the phone's: see <a href="?density=phone">the phone page</a>.</p>
  {/if}

  <h3>D2 · CardGrid, CardCell (looks table)</h3>
  {#if !phone}
    <p class="ds-gallery__note">
      The console's Check in the user's order (#77). Marks sit in the cover's centre (#75); playing is a circle with a play icon
      (#76). Upcoming (#78): the cover desaturated and dimmed but recognisable, a dashed grey ring, the private mark dashed in the
      centre, and the presses to its reveal on the bottom edge: quick to spot, clearly not played yet.
    </p>
    <ul class="ds-gallery__cells check-grid">
      {#each CHECK_ORDER as c, i (i)}
        <li class="ds-gallery__cellwrap">
          <ul class="ds-gallery__bare"><CardCell class="check-cell" data-in songId={CARD[i + 7]} title={title(CARD[i + 7])} label={c.caption} {...cellLook(c.state, { ahead: c.ahead ?? null, nextTag: 'Següent' })} /></ul>
          <span class="ds-gallery__caption">{c.caption}</span>
        </li>
      {/each}
    </ul>
    <ul class="ds-gallery__cells check-grid">
      {#each CHECK_MORE as c, i (i)}
        <li class="ds-gallery__cellwrap">
          <ul class="ds-gallery__bare"><CardCell class="check-cell" data-in={c.state === 'idle' ? undefined : true} songId={CARD[i]} title={c.state === 'skipped' ? 'no es destaparà' : title(CARD[i])} label={c.caption} {...cellLook(c.state, { ahead: c.ahead ?? null, nextTag: 'Següent' })} /></ul>
          <span class="ds-gallery__caption">{c.caption}</span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="ds-gallery__note">The phone's states: empty, marked (played, #70), marked and playing (very clear: the running ring, see-through, with its glow), crossed. (No near: §8 Y1.)</p>
    <h4>mark-bob: the marks bob like a head on the beat</h4>
    <p class="ds-gallery__note">
      Each mark turns −8° ↔ +8° round a pivot near its bottom, one side per beat, easing out (fast from the beat, slow at the
      end); a fast pulse takes two beats a side (a bar in 3/4), never more than 178 sides a minute. The random tilt stays: it
      is the kernel box's <code>transform</code>, the bob the <code>rotate</code> of an HTML box round the mark (an SVG element's
      animation runs on the main thread). On the phone only inside the home while a song's beat is
      public, in play; still with reduced motion. A new tempo or bar glides to it, as a change of song does (beat-glide). Now:
      {bobBpm} bpm, {bobBar}/4, {beatsPerSide(bobBpm, bobBar, BEAT_PULSE.maxSidesPerMinute)} beat(s) a side, a cycle of {bobCss?.period}.
    </p>
    <div class="ds-gallery__bob-controls">
      <label>Tempo (bpm) <input type="range" min="60" max="190" step="1" bind:value={bobBpm} /></label>
      <label>Bar <select bind:value={bobBar}><option value={4}>4/4</option><option value={3}>3/4</option><option value={2}>2/4</option></select></label>
    </div>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div data-beat style:--beat-period={bobCss?.period} style:--beat-delay={bobCss?.delay} onanimationstart={pinBob}>
      <ul class="ds-gallery__cells card-grid">
        {#each BOB_MARKS as [id, identity] (id)}
          <li class="ds-gallery__cellwrap">
            <ul class="ds-gallery__bare">
              <CardCell class="card-grid__cell is-marked" songId={id} title={title(id)} label={label(id, 'ha sonat')} coverFallback="empty" {...cellLook('marked', { playing: id === playingSong })}>
                <span class="card-grid__kernel" style:--tilt="{(id % 5) * 6 - 12}deg" aria-hidden="true"><span class="card-grid__bob" data-bob><CardMark {identity} decorative /></span></span>
              </CardCell>
            </ul>
            <span class="ds-gallery__caption">tilt {(id % 5) * 6 - 12}°{id === playingSong ? ', playing' : ''}</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
  <h4>Long titles (R9)</h4>
  <ul class="ds-gallery__cells {phone ? 'card-grid' : 'check-grid'}">
    {#each LONG as id (id)}
      <li class="ds-gallery__cellwrap">
        <ul class="ds-gallery__bare"><CardCell class={phone ? 'card-grid__cell' : 'check-cell'} data-in songId={id} title={title(id)} label={title(id)} {...CELL_LOOKS.pending} /></ul>
        <span class="ds-gallery__caption">two lines, hyphenated in Catalan</span>
      </li>
    {/each}
  </ul>
  <p class="ds-gallery__note">The looks table: {Object.keys(CELL_LOOKS).join(', ')}. The projector's Check uses the same parts at its scale.</p>

  <h3>D3 · MiniCard + TypeSideLabel</h3>
  <p class="ds-gallery__note">Redrawn (#80): square cells with one even gap, rounded in proportion, a 3D edge in the pastel's own darker shade (R2).</p>
  <div class="ds-gallery__grid">
    {#snippet m1()}<MiniCard customColor={NORMAL} size="label" />{/snippet}
    {@render cell('label · normal', m1)}
    {#snippet m2()}<MiniCard customColor={ESPECIAL} star size="label" />{/snippet}
    {@render cell('label · especial (star)', m2)}
    {#snippet m3()}<span class="ds-gallery__row"><MiniCard customColor={NORMAL} size="chip" /><MiniCard customColor={ESPECIAL} star size="chip" /></span>{/snippet}
    {@render cell('chip', m3)}
    {#snippet m4()}<MiniCard customColor={NORMAL} class="ds-gallery__band-card" tilt={-5} />{/snippet}
    {@render cell('band (the projector’s night bands size it)', m4)}
  </div>
  <div class="ds-gallery__grid">
    {#snippet t1()}<TypeSideLabel label="Normal 1–5" customColor={NORMAL} />{/snippet}
    {@render cell('pending: no ring', t1)}
    {#snippet t2()}<TypeSideLabel label="Normal 6–10" customColor={NORMAL} ring="green" badge="check" />{/snippet}
    {@render cell('ok: green ring + ✓', t2)}
    {#snippet t3()}<TypeSideLabel label="Especial" customColor={ESPECIAL} star ring="red" badge="close" />{/snippet}
    {@render cell('wrong type: red ring + ✗', t3)}
    {#snippet t4()}<TypeSideLabel label="Desgraciat" customColor={ESPECIAL} star />{/snippet}
    {@render cell('the especial card’s other side: its printed checkLabel «Desgraciat» (D266)', t4)}
  </div>

  <h3>D4 · Cover</h3>
  <div class="ds-gallery__row ds-gallery__row--end">
    {#each Object.keys(COVER_SIZES) as size (size)}
      <span class="ds-gallery__stack"><Cover songId={7} size={size as keyof typeof COVER_SIZES} /><small>{size}</small></span>
    {/each}
    <span class="ds-gallery__stack"><Cover songId={null} size="l" /><small>no song: note</small></span>
    <span class="ds-gallery__stack"><Cover songId={999} size="l" /><small>missing file: note</small></span>
    <span class="ds-gallery__stack"><Cover songId={16} size="l" blurred /><small>blurred</small></span>
  </div>

  <h3>D5 · SongTile</h3>
  <p class="ds-gallery__note">Long names (#81): two lines with an ellipsis where there's room, one where there isn't; the cover's corners are concentric with the frame's.</p>
  <div class="ds-gallery__grid ds-gallery__grid--wide">
    {#each [7, ...LONG] as id (id)}
      {#snippet r()}<SongTile songId={id} title={title(id)} artist={artist(id)} layout="row" class="ds-gallery__narrow-tile" coverFallback={phone ? 'empty' : 'note'} />{/snippet}
      {@render cell(`row · ${id === 7 ? 'short' : 'long'} (the phone's Historial)`, r)}
    {/each}
    {#if !phone}
      {#each ['tile', 'feature', 'compact', 'result', 'mini'] as const as layout (layout)}
        {#each LONG as id (id)}
          {#snippet r()}<SongTile songId={id} title={title(id)} artist={artist(id)} {layout} kicker={layout === 'feature' ? 'Ara sona' : null} leading={layout === 'mini' ? '+1' : null} class={layout === 'tile' || layout === 'feature' ? '' : 'ds-gallery__narrow-tile'} />{/snippet}
          {@render cell(`${layout} · long${layout === 'tile' ? ' (the projector’s last three)' : ''}`, r)}
        {/each}
      {/each}
    {/if}
    {#each LONG as id (id)}
      {#snippet h()}<div class="ds-gallery__night"><SongTile songId={null} title={title(id)} artist={artist(id)} layout="headline" /></div>{/snippet}
      {@render cell('headline · long (fits the width, two lines)', h)}
    {/each}
  </div>

  <h3>D6 · Drum</h3>
  {#if phone}
    <p class="ds-gallery__note">
      The projector's drum (§8 Y1, D237): every tile of the round's ring, the songs still to come plus the last landing, in the
      projector's order (<code>drumOrder</code> from the round's public seed), on the projector's cylinder (the radius from the tile
      count, a perspective of five tiles). A Spin turns by the projector's solver with the Spin's public seed and is blurred sideways
      by its speed, as the projector's, and rests on its song at the landing time (its song is public from its start, D277); the
      landed tile comes forward while the others fade (the projector's selection). It starts from the tiles on screen: the last
      landing turns away with the drum, and the ring goes on without it once it is out of view (drum-depart, F24). Some Spins fake
      out: the drum nearly lands on the tile next to the song, lingers, then tips over onto it at the landing time (fake-out, F4). The gold window sits outside the drum's
      clip, so its glow is never cut. Drag it sideways: a stiff wobble of at most 14 px that springs back and never brings a tile
      into view (drum-tug). It morphs from the full look to the strip by <code>--reel-collapse</code> (drum-collapse);
      <code>compact</code> pins it to the strip. Silent (§8 Y4).
    </p>
    <div class="ds-gallery__grid ds-gallery__grid--wide">
      {#snippet d9()}<Reel spin={liveSpin} latest={liveLanding} {catalog} order={ORDER} landings={liveLandings} nowMs={liveNow} clockOffsetMs={0} reduced={false} />{/snippet}
      {@render cell('live: a Spin every 12 s (its seed changes each time; every other one fakes out): the last landing turning away, the solver’s curve and motion blur, the fake-out and the selection', d9)}
      {#snippet d1()}<Reel spin={null} latest={LANDED} {catalog} order={ORDER} landings={[LANDED]} nowMs={now} clockOffsetMs={0} reduced={false} />{/snippet}
      {@render cell('full, landed: the landed tile forward, the others at 35 %', d1)}
      {#snippet d2()}<Reel spin={null} latest={LONG_LANDED} {catalog} order={ORDER} landings={[LONG_LANDED]} nowMs={now} clockOffsetMs={0} reduced={false} compact />{/snippet}
      {@render cell('compact (the strip), a long title', d2)}
      {#snippet d5()}<Reel spin={{ startAtMs: now - 1000, landAtMs: null }} latest={LANDED} {catalog} order={ORDER} landings={[LANDED]} nowMs={now} clockOffsetMs={0} reduced={true} />{/snippet}
      {@render cell('turning, reduced motion: still on the start tile, blurred 3 px; the previous song stays, faded (§8 Y2)', d5)}
      {#snippet d6()}<Reel spin={null} latest={LANDED} {catalog} order={ORDER} landings={[LANDED]} nowMs={now} clockOffsetMs={0} reduced={false} compact marks={[1, 5, 9]} />{/snippet}
      {@render cell('compact, with the marks of the cards holding the song (§8 Y2); the window’s glow uncut', d6)}
      {#snippet d7()}<div class="ds-gallery__gold"><Reel spin={null} latest={LANDED} {catalog} order={ORDER} landings={[LANDED]} nowMs={now} clockOffsetMs={0} reduced={false} /></div>{/snippet}
      {@render cell('on the your-song gold: the sides fade by a mask, into the gold (§8 Y1)', d7)}
      {#snippet d8()}<div class="ds-gallery__gold"><Reel spin={null} latest={LANDED} {catalog} order={ORDER} landings={[LANDED]} nowMs={now} clockOffsetMs={0} reduced={false} compact marks={[1]} /></div>{/snippet}
      {@render cell('the strip on the gold: its own night panel, the night’s words', d8)}
      {#snippet d4()}<div style:--reel-collapse="0.5"><Reel spin={null} latest={LANDED} {catalog} order={ORDER} landings={[LANDED]} nowMs={now} clockOffsetMs={0} reduced={false} /></div>{/snippet}
      {@render cell('halfway through the collapse (--reel-collapse 0.5)', d4)}
      {#snippet d10()}<Reel spin={null} latest={FEW_LANDED} {catalog} order={FEW} landings={[FEW_LANDED]} nowMs={now} clockOffsetMs={0} reduced={false} />{/snippet}
      {@render cell('the end of a round: three tiles left, a small cylinder', d10)}
      {#snippet d3()}<Reel spin={null} latest={null} {catalog} order={ORDER} landings={[]} nowMs={now} clockOffsetMs={0} reduced={false} />{/snippet}
      {@render cell('idle: nothing landed yet, on the first tile, sharp (as the projector)', d3)}
    </div>
  {:else}
    <p class="ds-gallery__note">The phone's drum is on <a href="?density=phone">the phone page</a>; the projector's is the show page's (apps/show/engine › wheel/drum.ts). Both turn by packages/rules/drum-solver.ts.</p>
  {/if}
</section>
