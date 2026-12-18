<!--
  The gallery's buttons family (A2–A9; the buttons helper, 27 Nov): every component in its variants, sizes and states,
  with long words (R9). Captions in English with GLOSSARY.md's terms; the words on the controls are UI content, so
  Catalan. The hold gestures are live: press and hold to see the fill, the strip and the hint.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import CornerButton from '../../../packages/ui/components/CornerButton.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import LongPressButton from '../../../packages/ui/components/LongPressButton.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import SoundPad from '../../../packages/ui/components/SoundPad.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import TwoLevelButton from '../../../packages/ui/components/TwoLevelButton.svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import { ACTIONS, FX, ICONS, MINI, WII } from '../../console/actions.ts';
  import { PLAYER, PLAYER_CORNERS, PLAYER_ICONS, PLAYER_LINKS } from '../../player/actions.ts';
  import CardMark from '../../player/components/CardMark.svelte';
  import InstallPrompt from '../../player/components/InstallPrompt.svelte';
  import { InstallState } from '../../player/device/install.svelte.ts';
  import './buttons.css';

  let { phone, cell }: { phone: boolean; cell: Snippet<[string, Snippet]> } = $props();

  const LONG = 'Confirmar la línia sense comprovació, ara mateix';
  const noop = () => {};
  /** «Instal·la l'app» as Chrome offers it (a review's `?install=prompt`). */
  const offered = new InstallState({ forced: 'prompt' });
  /** A Suspens's strip keys while the shake is on: «×3 / B+A» (D-j). */
  const SHAKE_OR = { keys: ['shake'], size: 'sm', or: WII.suspense } as const;
  const padItems = (names: readonly string[], arms = false) =>
    names.map((id, i) => ({ id, label: id, wii: arms && i < 4 ? { keys: [(['up', 'right', 'down', 'left'] as const)[i]], size: 'sm' as const } : null }));
  const ART = ['star', 'trophy', 'drum', 'music', 'speaker-loud', 'warning', 'cup', 'flag-finish', 'gift', 'sun'] as const;
  const effects = padItems(ART.slice(0, 6), true);
  const fanfares = padItems(ART.slice(6, 9));
  /** Two cells sounding (a static time: their light runs). */
  const playing = { star: 1, drum: 1 };
  /** The live Parlem: its chime switch and its tap act here as the engine would make them (logic/announce.ts): the
   *  switch rolls the button between «Parlem» and «Anunci»; a tap turns it on (and with the switch on, rings for the
   *  user's chime's 6 s) or off, while it rings too (the engine fades the chime out, 7 Dec 2026). */
  let chimeOn = $state(true);
  let talking = $state(false);
  let ringing = $state(false);
  /** ⏭ here is busy for 3 s once tapped, as «Ara sona»'s is until the next track takes over. */
  let stepping = $state(false);
  function step(): void {
    if (stepping) return;
    stepping = true;
    setTimeout(() => (stepping = false), 3000);
  }
  let rung: ReturnType<typeof setTimeout> | undefined;
  function tap(): void {
    clearTimeout(rung);
    ringing = false;
    talking = !talking;
    if (!talking || !chimeOn) return;
    ringing = true;
    rung = setTimeout(() => (ringing = false), 6000);
  }
  const live = $derived(chimeOn ? ACTIONS.announce : ACTIONS.hold);
</script>

{#snippet art(id: string)}<Icon name={id as (typeof ART)[number]} alone />{/snippet}

<section class="ds-gallery__section ds-buttons" aria-labelledby="a2">
  <h2 id="a2">A2 · LongPressButton</h2>
  <p class="ds-prose">
    A Button (or the menu's row) that fires only after a hold: the fill sweeps left to right, clipped to the piece's
    inner corners (#14); a short tap shows the hint above it; reduced motion shows a percentage. Props: A1's look plus
    <code>layout</code>, <code>tag</code>, <code>hint</code>, <code>holdMs</code>, <code>onconfirm</code>.
  </p>
  <div class="ds-gallery__grid">
    {#snippet l1()}<LongPressButton {...ACTIONS.back} wii={phone ? null : ACTIONS.back.wii} onconfirm={noop} />{/snippet}
    {@render cell('button · red, the remote’s 1 / 2 held (Enrere)', l1)}
    {#snippet l2()}<LongPressButton {...ACTIONS.panic} onconfirm={noop} />{/snippet}
    {@render cell('row · solid red (Pànic)', l2)}
    {#snippet l3()}<LongPressButton {...ACTIONS.endNight} onconfirm={noop} />{/snippet}
    {@render cell('row · plain red (Acabar la nit)', l3)}
    {#snippet l4()}<LongPressButton {...ACTIONS.confirmLine} label={LONG} tag="Mantén premut" onconfirm={noop} />{/snippet}
    {@render cell('row · green, a long label, the tag (D92)', l4)}
    {#snippet l5()}<LongPressButton {...ACTIONS.testReset} disabled onconfirm={noop} />{/snippet}
    {@render cell('row · disabled', l5)}
  </div>
</section>

<section class="ds-gallery__section ds-buttons" aria-labelledby="a3">
  <h2 id="a3">A3 · TwoLevelButton</h2>
  <p class="ds-prose">
    A tap is level 1, a hold escalates to level 2 on the strip at its foot, in its own palette (D-k). Off has no
    pattern; level 1 on pans the stripes; level 2 on fills the strip with the full colour, its words in Londrina, while the
    body pans the stripes; locked on pans the zigzag, never the stripes, with a bare padlock at half opacity (R3,
    #17–#23, 2b853e91; the board's look, 28 Nov). <code>corner</code>: a control of its own on the top-left corner,
    beside the button (never in it), riding its face; <code>cornerRow</code>: the same row kept clear with no control
    (a button beside one that has it); <code>rolling</code>: a new icon and label roll in;
    <code>swing</code> (ms): the icon swings like a hand bell, once (Parlem's chime switch, below). The Throw's two buttons are the same component, with no player on them (F46); their icons are line icons in the outline look (D245).
    The Check's «Destapa» too (D368): <code>children</code> carry the next song, and level 2, «Seguides», runs by itself
    (<code>busy</code>: the three dots) until a tap stops it.
  </p>
  <div class="ds-gallery__grid ds-buttons__tall">
    {#snippet t1()}<TwoLevelButton {...ACTIONS.hold} iconPlacement="top" lead="mantén" />{/snippet}
    {@render cell('off (cyan): no pattern', t1)}
    {#snippet t2()}<TwoLevelButton {...ACTIONS.stay} iconPlacement="top" lead="mantén" active={1} note="prem per reprendre" elapsed={{ text: '2:19', label: 'Aguanta des de fa 2:19' }} />{/snippet}
    {@render cell('level 1 on (purple): sunk, stripes panning; how long it has been on, on the icon’s left (elapsed, F39: placed absolutely, no layout shift)', t2)}
    {#snippet t3()}<TwoLevelButton {...ACTIONS.stay} iconPlacement="top" active={2} level2={{ ...ACTIONS.stay.level2, wii: null }} note="toca per aterrar" timer="s'allibera sol en 8 s" pulse={0.4} />{/snippet}
    {@render cell('level 2 on: the body’s stripes panning, the strip filled with the full colour, the countdown pulsing', t3)}
    {#snippet t4()}<TwoLevelButton {...ACTIONS.hold} iconPlacement="top" active={2} note="en pausa · toca per tornar" badge={{ icon: 'lock', label: 'Parlem queda posat' }} />{/snippet}
    {@render cell('locked on: the bare padlock at half opacity, the zigzag panning on the body, no stripes (2b853e91)', t4)}
    {#snippet t5()}<TwoLevelButton {...ACTIONS.stay} iconPlacement="top" lead="mantén" level2={{ ...ACTIONS.stay.level2, wii: phone ? null : SHAKE_OR }} />{/snippet}
    {@render cell('the strip’s keys: «×3 / B+A», OR is «/» (D-j, #12)', t5)}
    {#snippet t6()}<TwoLevelButton {...ACTIONS.hold} iconPlacement="top" lead="mantén" disabled />{/snippet}
    {@render cell('disabled', t6)}
  </div>
  <h3>The Check’s «Destapa»</h3>
  <div class="ds-gallery__grid ds-gallery__grid--wide ds-buttons__tall">
    {#snippet d1()}
      <TwoLevelButton {...ACTIONS.checkReveal} note={null} lead="mantén" level2={{ ...ACTIONS.checkReveal.level2, wii: phone ? null : ACTIONS.checkReveal.level2.wii }}>
        <span class="ds-gallery__song"><span class="ds-gallery__cover" aria-hidden="true">♪</span><span><b>Cuídate</b><br />La Oreja de Van Gogh · 3 de 4</span></span>
      </TwoLevelButton>
    {/snippet}
    {@render cell('off: a tap reveals the song inside; held, «Seguides»', d1)}
    {#snippet d2()}
      <TwoLevelButton {...ACTIONS.checkRevealing} note={null} active={2} busy level2={{ ...ACTIONS.checkRevealing.level2, wii: phone ? null : ACTIONS.checkRevealing.level2.wii }}>
        <span class="ds-gallery__song"><span class="ds-gallery__cover" aria-hidden="true">♪</span><span><b>SUPERESTRELLA</b><br />Aitana · 4 de 4</span></span>
      </TwoLevelButton>
    {/snippet}
    {@render cell('level 2 on, latched: «Destapant» with busy’s three stepping dots (no «…» in the words), the body’s stripes panning, the strip solid', d2)}
  </div>
  <h3>The Throw’s two buttons</h3>
  <div class="ds-gallery__grid ds-gallery__grid--wide ds-buttons__tall">
    {#snippet r1()}<TwoLevelButton {...ACTIONS.throw} label="Llançament" note="toca: sona el llançament" />{/snippet}
    {@render cell('idle: its colour, no stripes (#20)', r1)}
    {#snippet r2()}<TwoLevelButton {...ACTIONS.storm} label="Tempesta" sub="de blat de moro" note="toca: atura" active={1} />{/snippet}
    {@render cell('playing: sunk, stripes panning; no player (F46)', r2)}
    {#snippet r3()}<TwoLevelButton {...ACTIONS.storm} label="Tempesta" sub="de blat de moro" level2={null} />{/snippet}
    {@render cell('no strip (level2 null): the hold sweeps the whole body', r3)}
  </div>
  <h3>Parlem and its chime switch («Anunci», 5 Dec 2026)</h3>
  {#snippet liveSwitch()}<Switch size="s" layout="track" icon="bell" label="Campaneta" checked={chimeOn} onchange={(v) => (chimeOn = v)} />{/snippet}
  {#snippet onSwitch()}<Switch size="s" layout="track" icon="bell" label="Campaneta" checked />{/snippet}
  {#snippet offSwitch()}<Switch size="s" layout="track" icon="bell" label="Campaneta" checked={false} />{/snippet}
  {#snippet lockedSwitch()}<Switch size="s" layout="track" icon="bell" label="Campaneta" checked={false} disabled />{/snippet}
  <p class="ds-prose">
    The console's Parlem (HoldModeButton): the small Switch (B1, <code>size="s"</code>, the bell and its track) in its
    top-left corner, at the corner inset from both edges as the Wii keys sit in the other; the body keeps that one row
    clear, the padlock takes the icon's place (rolling in) and the time sits on the icon's left, so the face's words stay
    centred between the row and the strip at every width. On, the button is <code>ACTIONS.announce</code>: «Anunci», the bell, its
    note, and the icon and word <code>rolling</code> between the two looks; while the chime rings the bell
    <code>swing</code>s for its length (still under reduced motion), and a tap turns Parlem off, the chime fading out (the
    user, 7 Dec 2026), as the note says. Locked with the button (D234, Q33). The first cell is live: the switch rolls it; a
    tap turns Parlem on (ringing for 6 s with the switch on) or off, while it rings too.
  </p>
  <div class="ds-gallery__grid ds-buttons__tall">
    {#snippet p1()}<TwoLevelButton {...live} wii={phone ? null : live.wii} level2={{ ...live.level2, wii: phone ? null : live.level2.wii }} iconPlacement="top" lead="mantén" active={talking ? 1 : null} note={talking ? 'prem per reprendre' : live.note} corner={liveSwitch} rolling swing={chimeOn && ringing ? 6000 : null} ontap={tap} />{/snippet}
    {@render cell('live: toggle the switch (the icon and word roll), tap the button', p1)}
    {#snippet p2()}<TwoLevelButton {...ACTIONS.announce} wii={null} level2={{ ...ACTIONS.announce.level2, wii: null }} iconPlacement="top" lead="mantén" corner={onSwitch} rolling />{/snippet}
    {@render cell('chime on: «Anunci», the bell (the doors, the Break, the end by default)', p2)}
    {#snippet p3()}<TwoLevelButton {...ACTIONS.hold} wii={null} level2={{ ...ACTIONS.hold.level2, wii: null }} iconPlacement="top" lead="mantén" corner={offSwitch} rolling />{/snippet}
    {@render cell('chime off: «Parlem», the microphone (a round by default)', p3)}
    {#snippet p4()}<TwoLevelButton {...ACTIONS.announce} wii={null} level2={{ ...ACTIONS.announce.level2, wii: null }} iconPlacement="top" lead="mantén" active={1} note="prem per reprendre" corner={onSwitch} rolling swing={6000} />{/snippet}
    {@render cell('ringing: on and pressed, the bell swinging for the chime’s 6 s (once, on load); a tap turns it off', p4)}
    {#snippet p5()}<TwoLevelButton {...ACTIONS.hold} wii={null} level2={{ ...ACTIONS.hold.level2, wii: null }} iconPlacement="top" lead="mantén" active={1} note="la manté Tauleta" disabled badge={{ icon: 'lock', label: 'La manté Tauleta' }} elapsed={{ text: '0:42', label: 'Parlem des de fa 0:42' }} corner={lockedSwitch} rolling />{/snippet}
    {@render cell('locked: held on another console (D234): the switch disabled with it, the padlock in the icon’s place, the time on its left', p5)}
    {#snippet p6()}<TwoLevelButton {...ACTIONS.hold} wii={null} level2={{ ...ACTIONS.hold.level2, wii: null }} iconPlacement="top" active={2} note="en pausa · toca per tornar" badge={{ icon: 'lock', label: 'Parlem queda posat' }} corner={offSwitch} rolling />{/snippet}
    {@render cell('in Pausa: locked on (the zigzag, the padlock in the icon’s place); the switch still takes a press', p6)}
    {#snippet p7()}<TwoLevelButton {...ACTIONS.announce} wii={phone ? null : ACTIONS.announce.wii} level2={{ ...ACTIONS.announce.level2, wii: phone ? null : ACTIONS.announce.level2.wii }} iconPlacement="top" lead="mantén" active={1} note="prem per reprendre" elapsed={{ text: '2:19', label: 'Parlem des de fa 2:19' }} corner={onSwitch} rolling />{/snippet}
    {@render cell('on, pressed for 2:19, with the remote’s keys: the switch, the − + in the other corner, the time on the icon’s left', p7)}
  </div>
  {#if !phone}
    <!-- The console's pair at a phone's width (a console on a phone keeps the console's scale; the phone app has no
         TwoLevelButton). -->
    <div class="ds-gallery__grid ds-gallery__grid--wide">
      {#snippet p8()}<span class="ds-buttons__pair"><TwoLevelButton {...ACTIONS.hold} wii={ACTIONS.hold.wii} level2={{ ...ACTIONS.hold.level2, wii: null }} iconPlacement="top" lead="mantén" active={1} note="prem per reprendre" elapsed={{ text: '0:13', label: 'Parlem des de fa 0:13' }} corner={offSwitch} rolling /><TwoLevelButton {...ACTIONS.stay} wii={ACTIONS.stay.wii} level2={{ ...ACTIONS.stay.level2, wii: null }} iconPlacement="top" lead="mantén" cornerRow /></span>{/snippet}
      {@render cell('a phone’s pair (179 px each): the icon over the words, all centred, the time on the icon’s left; Aguanta keeps the switch’s row (cornerRow), so the words line up (the strips’ keys left out here: the console draws its own, smaller, there)', p8)}
    </div>
  {/if}
</section>

<section class="ds-gallery__section ds-buttons" aria-labelledby="a4">
  <h2 id="a4">A4 · MiniButton</h2>
  <p class="ds-prose">The small secondary button, the toggle and the pace preset. On the press resource: its ring has one gap all round (R1, #24); the dashed «suggested» look has a dashed edge too (R11, #25).</p>
  <div class="ds-gallery__grid">
    {#each ['grey', 'gold', 'green', 'orange'] as const as color (color)}
      {#snippet m()}<MiniButton {color} icon="eye" label="Mirar el futur" />{/snippet}
      {@render cell(`${color} at rest`, m)}
    {/each}
    {#snippet m1()}<MiniButton label="Tranquil" sub="22 s" pressed />{/snippet}
    {@render cell('pressed · gold (a pace picked by hand, Q35)', m1)}
    {#snippet m2()}<MiniButton {...MINI.advance} pressed wii={phone ? null : MINI.advance.wii} />{/snippet}
    {@render cell('pressed · green, HOME on its corner («Avança sol», auto-advance)', m2)}
    {#snippet m3()}<span class="ds-buttons__row"><MiniButton {...MINI.paceAuto} /><MiniButton label="Ràpid" sub="14 s" variant="dashed" /><MiniButton label="Normal" sub="18 s" pressed /></span>{/snippet}
    {@render cell('the pace picker by hand: «Auto» at rest, dashed «suggested», the pick pressed gold (it stays)', m3)}
    {#snippet m3a()}<span class="ds-buttons__row"><MiniButton {...MINI.paceAuto} pressed /><MiniButton label="Ràpid" sub="14 s" variant="dashed" color="green" /><MiniButton label="Normal" sub="18 s" /></span>{/snippet}
    {@render cell('the pace picker in «Auto» (pressed green): the pace it plays raised green, not pressed (it may change by itself)', m3a)}
    {#snippet m4()}<span class="ds-buttons__row"><MiniButton {...MINI.paceMinus} aria-label="Més ràpid" /><MiniButton {...MINI.pacePlus} aria-label="Més lent" /></span>{/snippet}
    {@render cell('icon-only (aria-label)', m4)}
    {#snippet m5()}<MiniButton label="Ràpid" sub="14 s" variant="dashed" ring="orange" />{/snippet}
    {@render cell('a ring: one gap all round, the edge and shadow included (#24)', m5)}
    {#snippet m6()}<MiniButton {...MINI.advance} disabled />{/snippet}
    {@render cell('disabled', m6)}
    {#snippet m7()}<span class="ds-buttons__row"><MiniButton class="ds-buttons__number" label="#57" aria-label="Escriu el #57" /><MiniButton class="ds-buttons__number" label="#204" disabled /></span>{/snippet}
    {@render cell('a card number (the finalists’ pad, F76): --mini-font, the display font; at rest and disabled', m7)}
  </div>
  <h3>Sizes (D-h: xs for tight spots, #87)</h3>
  <div class="ds-gallery__grid">
    {#each ['xs', 's', 'm', 'l'] as const as size (size)}
      {#snippet ms()}<MiniButton {size} icon="pencil" label="Editar" />{/snippet}
      {@render cell(`size ${size}`, ms)}
    {/each}
  </div>
</section>

<section class="ds-gallery__section ds-buttons" aria-labelledby="a5">
  <h2 id="a5">A5 · CornerButton</h2>
  <p class="ds-prose">The phone’s two corner discs, fixed to a bottom corner of the page’s column; a quarter shows: «Info» (Premis | Horari) and «Barra» (ordering, D401). Press one: the disc dips and its sticker tilts further (#27). The sticker is 60 px on a 224 px disc (4 Dec, B2: «the corner buttons icons can be made larger»; it was 50 px on 208 px), the sticker and its word inside the quarter that shows, as far from the bottom edge (above the safe area) as from the side (R7): <code>--corner-button-inset</code>, 15 px to their ink (the sticker’s outline, the word’s letters).</p>
  <div class="ds-buttons__corners">
    <CornerButton {...PLAYER_CORNERS.info} />
    <CornerButton {...PLAYER_CORNERS.bar} expanded />
  </div>
  <p class="ds-gallery__note">Placement: <code>--corner-button-column</code> (the player sets its column) and <code>--corner-button-size</code>; leave it out with <code>{'{#if}'}</code> during a Celebration (D-b). It sits <code>--corner-button-drop</code> (12 px) lower than centred on the corner, and its dark outline is concentric, 4 px all round (§8 Y2).</p>
</section>

<section class="ds-gallery__section ds-buttons" aria-labelledby="a6">
  <h2 id="a6">A6 · Button floating (the home’s «+ Cartró»)</h2>
  <div class="ds-gallery__grid">
    {#snippet f1()}<Button {...PLAYER.addCardFloating} />{/snippet}
    {@render cell('the quiet preset: navy on the night, the floating shadow (the user’s phone test)', f1)}
    {#snippet f2()}<Button color="orange" floating size="s" icon="plus" label="Cartró" sound="floating" />{/snippet}
    {@render cell('orange, for comparison', f2)}
    {#snippet f3()}<IconButton floating icon="arrow-down" label="Veure Àvia, que té aquesta cançó" class="ds-hint">{#snippet trailing()}<CardMark identity={1} decorative />{/snippet}</IconButton>{/snippet}
    {@render cell('the hint to the card holding the song, off screen (card-hint, §8 Y2): a 48 px paper pill with the arrow and that card’s mark (trailing, 28 Nov), no words', f3)}
    {#snippet f4()}<IconButton floating icon="arrow-up" label="Veure #57, que té aquesta cançó" class="ds-hint">{#snippet trailing()}<CardMark identity={2} decorative />{/snippet}</IconButton>{/snippet}
    {@render cell('… pointing up, under the strip, with the shooting star', f4)}
    {#snippet f5()}<IconButton floating icon="arrow-down" label="Veure #204, que té aquesta cançó" class="ds-hint">{#snippet trailing()}<CardMark identity={9} decorative />{/snippet}</IconButton>{/snippet}
    {@render cell('… with the black card’s top hat (its paper outline)', f5)}
    {#snippet f6()}<div class="ds-buttons__install"><InstallPrompt install={offered} hidden={false} onhide={noop} /></div>{/snippet}
    {@render cell('«Instal·la l’app» after the cards (Q22): the quiet preset, fully rounded as every floating button, centred, and the floating ✕ that hides it for good on this phone (Ajustos keeps its row)', f6)}
  </div>
</section>

<section class="ds-gallery__section ds-buttons" aria-labelledby="a7">
  <h2 id="a7">A7 · IconButton</h2>
  <p class="ds-prose">Only an icon; its label is the accessible name (and with <code>tooltip</code> the pointer’s tooltip). Framed: its 3D edge is the fill’s own shade, never ink black (R2, #32). Bare: the icon travels when pressed (#33). Floating: the paper disc. <code>stretch</code> (5 Dec 2026): a framed one as wide as its slot, its height the size’s, so two make a row of equal halves. <code>busy</code>: the pressed look held, Button’s three dots stepping in the icon’s place, as wide as it (ANIMATIONS.md › busy).</p>
  <div class="ds-gallery__grid">
    {#each ['surface', 'navy', 'grey', 'red', 'gold', 'snow'] as const as color (color)}
      {#snippet ib()}<IconButton icon="cog" label="Ajustos" {color} />{/snippet}
      {@render cell(`framed · ${color}`, ib)}
    {/each}
    {#snippet ib1()}<span class="ds-buttons__row"><IconButton {...PLAYER_ICONS.sheetBack} /><IconButton {...PLAYER_ICONS.sheetClose} /></span>{/snippet}
    {@render cell('a sheet’s ‹ and ✕ (48 px)', ib1)}
    {#snippet ib2()}<span class="ds-buttons__row"><IconButton {...ICONS.menu} size="s" /><IconButton icon="cog" label="Ajustos" pressed /></span>{/snippet}
    {@render cell('size s · pressed', ib2)}
    {#snippet ib3()}<span class="ds-buttons__row"><IconButton {...PLAYER_ICONS.cardEdit} label="Editar" /><IconButton {...PLAYER_ICONS.cardRemove} label="Treure" /></span>{/snippet}
    {@render cell('bare', ib3)}
    {#snippet ib4()}<IconButton {...ICONS.removeFinalist} label="Treu el #57" />{/snippet}
    {@render cell('floating: the disc, a 44 px hit area', ib4)}
    {#snippet ib5()}<IconButton icon="close" label="Tancar" disabled />{/snippet}
    {@render cell('disabled', ib5)}
    {#snippet ib6()}<span class="ds-buttons__steps"><IconButton {...ICONS.intervalBack} /><IconButton {...ICONS.intervalSkip} busy={stepping} onclick={step} /></span>{/snippet}
    {@render cell('stretch · grey, s: «Ara sona»’s ⏮ ⏭, equal halves of their slot (12rem here); tap ⏭: busy for 3 s', ib6)}
    {#snippet ib7()}<span class="ds-buttons__steps"><IconButton {...ICONS.intervalBack} disabled /><IconButton {...ICONS.intervalSkip} /></span>{/snippet}
    {@render cell('stretch · ⏮ disabled (the set’s first track in its run: nothing before it)', ib7)}
    {#snippet ib8()}<span class="ds-buttons__steps"><IconButton {...ICONS.intervalBack} data-sunk="" /><IconButton {...ICONS.intervalSkip} busy /></span>{/snippet}
    {@render cell('stretch · pressed (⏮, held down) and busy (⏭: held down, its dots in the icon’s place)', ib8)}
  </div>
</section>

<section class="ds-gallery__section ds-buttons" aria-labelledby="a8">
  <h2 id="a8">A8 · TextLink</h2>
  <div class="ds-gallery__grid">
    {#snippet x1()}<TextLink {...PLAYER_LINKS.wipe} />{/snippet}
    {@render cell('red: opens a confirmation, never confirms (D188)', x1)}
    {#snippet x2()}<TextLink {...PLAYER_LINKS.seeOwned} />{/snippet}
    {@render cell('gold', x2)}
    {#snippet x3()}<TextLink color="gold" label="Veure el cartró de l’any passat que encara tens guardat" href="#a8" />{/snippet}
    {@render cell('a link (href), long words wrapping', x3)}
  </div>
</section>

<section class="ds-gallery__section ds-buttons" aria-labelledby="a9">
  <h2 id="a9">A9 · SoundPad</h2>
  <p class="ds-prose">One grid, one ink line between cells with rounded inner corners; bumps that dip when pressed; no colour bar; a sounding cell’s light runs round its inner ring (D-l, #34). The last row fills with blank cells.</p>
  <div class="ds-buttons__pads">
    <figure class="ds-gallery__cell">
      <div class="ds-gallery__stage"><SoundPad {...FX.stingers} items={fanfares} {art} onplay={noop} aria-label="Fanfares" /></div>
      <figcaption>gold, one column</figcaption>
    </figure>
    <figure class="ds-gallery__cell">
      <div class="ds-gallery__stage"><SoundPad {...FX.effects} items={phone ? padItems(ART.slice(0, 6)) : effects} {art} {playing} onplay={noop} aria-label="Efectes" /></div>
      <figcaption>snow, four columns: two sounding, the D-pad arms (console), blank cells filling the row</figcaption>
    </figure>
    <figure class="ds-gallery__cell">
      <div class="ds-gallery__stage"><SoundPad {...FX.effects} items={padItems(ART.slice(0, 4))} {art} disabled onplay={noop} aria-label="Efectes" /></div>
      <figcaption>disabled</figcaption>
    </figure>
  </div>
</section>
