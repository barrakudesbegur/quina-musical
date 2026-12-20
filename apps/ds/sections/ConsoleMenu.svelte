<!--
  The console's new pieces of 27 Nov (the console helpers: D228, D229, D234, D237), drawn with the real components and
  presets, so the boards can be redrawn from them: the Break music control, the menu's «Sons automàtics», «Prova de
  so» (with a step whose automatic sound is off) and «Cartrons venuts» (on `addCardsInPlay` and `removeCardsInPlay`: the
  engine's answers and refusal), «Avís als mòbils» (5 Dec 2026: the phones' «Avís», protocol notice.ts), and a two-level button held on another console (the lock mirror, `twoLevelHeld`), as HoldModeButton draws
  it. Console only. Captions in English with GLOSSARY.md's terms; the words are UI content, so Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { AUTO_SOUNDS_DEFAULT, formatCardRanges, parseCardRanges, type AutoSounds as AutoSoundValues, type SoundTestKind, type VolumeKey } from '@quina/protocol';
  import MusicButton from '../../console/components/MusicButton.svelte';
  import TwoLevelButton from '../../../packages/ui/components/TwoLevelButton.svelte';
  import { ACTIONS } from '../../console/actions.ts';
  import AutoSounds from '../../console/components/AutoSounds.svelte';
  import CardsAdd from '../../console/components/CardsAdd.svelte';
  import PhonesNotice from '../../console/components/PhonesNotice.svelte';
  import SoundTest from '../../console/components/SoundTest.svelte';
  import { CONSOLE } from '../../console/config.ts';
  import { refusalError, type CardsAddOutcome } from '../../console/logic/cards-add.ts';
  import { noticeStatus, type NoticeSent } from '../../console/logic/notice.ts';
  import { S } from '../../console/strings.ts';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  // Live examples: a press changes them, as the engine's echo would.
  let playback = $state<'regular' | 'background' | 'silent'>('regular');
  let sounds = $state<AutoSoundValues>({ ...AUTO_SOUNDS_DEFAULT, drumTicks: false });
  let kind = $state<SoundTestKind | null>('songsParlem');
  let volumes = $state<Partial<Record<VolumeKey, number>>>({});
  let inPlay = $state('1-210, 400-440');
  let outcome = $state.raw<CardsAddOutcome | null>(null);
  const count = $derived(parseCardRanges(inPlay).length);
  /** Printed cards 1–500 (the catalogue loaded). */
  const rules = { known: (id: number) => id >= 1 && id <= 500, max: 9999 };
  /** The catalogue not loaded: the engine checks the numbers. */
  const unknownCatalogue = { known: () => null, max: 9999 };

  /** The engine's `addCardsInPlay`, as the live example's echo: printed cards merge (`cards.lastAdd`), others refuse. */
  function engineAdd(ranges: string): boolean {
    const ids = parseCardRanges(ranges);
    const notPrinted = ids.filter((id) => id > 500);
    if (notPrinted.length) {
      outcome = { kind: 'refused', error: refusalError(formatCardRanges(notPrinted)) };
      return true;
    }
    const have = new Set(parseCardRanges(inPlay));
    const added = ids.filter((id) => !have.has(id));
    const alreadyIn = ids.filter((id) => have.has(id));
    inPlay = formatCardRanges([...have, ...added].sort((a, b) => a - b));
    outcome = { kind: 'added', added: formatCardRanges(added), addedCount: added.length, alreadyIn: formatCardRanges(alreadyIn), alreadyCount: alreadyIn.length };
    return true;
  }

  /** The engine's `removeCardsInPlay`, as the live example's echo: the typed cards in play go (`cards.lastRemove`). */
  function engineRemove(ranges: string): boolean {
    const typed = new Set(parseCardRanges(ranges));
    const have = parseCardRanges(inPlay);
    const removed = have.filter((id) => typed.has(id));
    const notIn = [...typed].filter((id) => !have.includes(id));
    inPlay = formatCardRanges(have.filter((id) => !typed.has(id)));
    outcome = { kind: 'removed', removed: formatCardRanges(removed), removedCount: removed.length, notIn: formatCardRanges(notIn), notInCount: notIn.length };
    return true;
  }

  /** «Avís als mòbils», live: the cloud's answer comes back after 600 ms, as the console's demo does. */
  let noticeNow = $state.raw<{ text: string | null }>({ text: null });
  let noticeSent = $state.raw<NoticeSent | null>(null);
  let noticeClock = $state(Date.now());
  const liveStatus = $derived(noticeStatus(noticeSent, noticeClock, CONSOLE.notice.answerMs));
  function cloudNotice(text: string | null): boolean {
    const sent: NoticeSent = { text: text?.trim() || null, atMs: Date.now(), landed: false };
    noticeSent = sent;
    noticeClock = sent.atMs;
    setTimeout(() => {
      noticeNow = { text: sent.text };
      noticeSent = { ...sent, landed: true };
    }, 600);
    return true;
  }
  const UP = { text: 'El bar tanca a les 00:30. Recordeu recollir les comandes abans de marxar!' };
  const LONG = {
    text: 'Molt bona nit a tothom i gràcies per venir a la Quina Musical! Recordeu que el sorteig del pernil és a les 23:45 i que les comandes es recullen a la barra del fons, al costat de l’escenari. Fins aviat',
  };
  const at = (landed: boolean, text: string | null): NoticeSent => ({ text, atMs: 0, landed });

  /** What HoldModeButton passes while the button is held on another console (D234). */
  const heldLook = (name: string) => ({ disabled: true, badge: { icon: 'lock' as const, label: S.cluster.heldElsewhereLong(name) }, note: S.cluster.heldElsewhere(name) });
  const mobilAdmin = CONSOLE.labelPresets[1];
  const tauleta = CONSOLE.labelPresets[0];
</script>

<section class="ds-gallery__section" aria-labelledby="cm">
  <h2 id="cm">Console · the break’s music, automatic sounds, sound test, cards sold (27 Nov)</h2>
  <p class="ds-prose">
    App pieces made of the families above (IconButton, Switch, Slider, MiniButton, TextField, Notice). Each one
    shows the engine’s value; a press sends a command, and here it changes the example as the engine’s echo would.
  </p>

  <h3>Break music</h3>
  <div class="ds-gallery__grid">
    {#snippet music()}
      <div style="width: 11rem; display: flex; position: relative; padding-top: 52px; --music-control: 44px">
        <MusicButton play={playback !== 'regular'} disabled={false}
          label={playback === 'regular' ? S.intervalMusic.background : playback === 'silent' ? S.intervalMusic.start : S.intervalMusic.resume}
          onsilence={playback !== 'silent' ? () => playback = 'silent' : undefined}
          ontap={() => playback = playback === 'regular' ? 'background' : 'regular'} />
      </div>
    {/snippet}
    {@render cell(`Tap for Background music, hold for Silence all · ${playback}`, music)}
  </div>

  <h3>D237 · «Sons automàtics» (the menu, across its columns)</h3>
  <div class="ds-gallery__grid ds-console-menu__full">
    {#snippet a1()}<AutoSounds values={sounds} onchange={(key, on) => (sounds = { ...sounds, [key]: on })} />{/snippet}
    {@render cell('one Switch per sound, each with its note; «Tics del bombo» off', a1)}
    {#snippet a2()}<AutoSounds values={AUTO_SOUNDS_DEFAULT} disabled />{/snippet}
    {@render cell('disabled (offline): all on, the default', a2)}
  </div>

  <h3>D229 · «Prova de so» (the menu, above the volume sliders)</h3>
  <div class="ds-gallery__grid ds-console-menu__full">
    {#snippet t1()}<SoundTest {kind} enabled {volumes} volumesEnabled onkind={(k) => (kind = k)} onvolume={(key, percent) => (volumes = { ...volumes, [key]: percent })} />{/snippet}
    {@render cell(kind ? 'playing: «Sona ara · N de 16», what plays, ‹ Anterior · its slider · Següent ›, Atura (the speaker breathes)' : 'idle: «Comença la prova»', t1)}
    {#snippet t2()}<SoundTest kind={null} enabled={false} {volumes} volumesEnabled={false} onkind={() => {}} onvolume={() => {}} />{/snippet}
    {@render cell('unavailable: only before the first round, with nothing playing', t2)}
    {#snippet t3()}<SoundTest kind="ticks" enabled {volumes} volumesEnabled autoSounds={sounds} onkind={() => {}} onvolume={() => {}} />{/snippet}
    {@render cell('the last kind, «Bombo»: «Següent» disabled (the test doesn’t wrap). Its automatic sound, «Tics del bombo», is off above: the test plays it anyway, and the step says «apagat a Sons automàtics» (an orange note, NOTICES.autoSoundOff)', t3)}
  </div>

  <h3>D234 · «Cartrons venuts» (the menu, under «La nit»; `addCardsInPlay`, the engine merges; «Treu»: `removeCardsInPlay`)</h3>
  <div class="ds-gallery__grid ds-console-menu__settings">
    {#snippet c1()}<div class="desk"><CardsAdd {inPlay} {count} {rules} {outcome} onadd={engineAdd} onremove={engineRemove} /></div>{/snippet}
    {@render cell('live: type «441-450, 205» and «Afegeix», or «205» and «Treu»: the hint previews, then the engine’s answer (cards.lastAdd, cards.lastRemove) empties the field and the green Notice says what changed', c1)}
    {#snippet c2()}<div class="desk"><CardsAdd inPlay="" count={0} {rules} disabled removeDisabled onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('empty: none in play yet; «Afegeix» and «Treu» disabled (offline, or nothing typed)', c2)}
    {#snippet c3()}<div class="desk"><CardsAdd inPlay="1-210, 400-440" count={251} {rules} value="441-450, 205" onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('preview: what «Afegeix» would add and how many are in play already, then what «Treu» would take out', c3)}
    {#snippet c7()}<div class="desk"><CardsAdd inPlay="1-210, 400-440" count={251} {rules} value="400-402" onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('preview, all in play already: only what «Treu» would take out («Afegeix» pressed now says «Ja són tots en joc», in red)', c7)}
    {#snippet c4()}<div class="desk"><CardsAdd inPlay="1-210, 400-440" count={251} rules={unknownCatalogue} value="450, 4500-4502" outcome={{ kind: 'refused', error: refusalError('4500-4502') }} onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('error: the engine refused the add (invalid: 4500–4502 aren’t printed; here the catalogue isn’t loaded, so it couldn’t say before). The numbers stay; the hint is red until the field is typed in again. With the catalogue, the same red comes before sending, once the field is left or a button pressed, never while typing', c4)}
    {#snippet c8()}<div class="desk"><CardsAdd inPlay="1-210, 400-440" count={251} {rules} value="452" outcome={{ kind: 'refused', error: { kind: 'notIn', ranges: '452', count: 1 } }} onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('error: «Treu» pressed with none of the typed cards in play (several: «Cap d’aquests cartrons no és en joc»); the console says so itself and sends nothing (drawn here through `outcome`, as no prop presses the button)', c8)}
    {#snippet c5()}<div class="desk"><CardsAdd inPlay="1-210, 300-302, 400-440" count={254} {rules} outcome={{ kind: 'added', added: '300-302', addedCount: 3, alreadyIn: '205', alreadyCount: 1 }} onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('done: three joined, one was in already', c5)}
    {#snippet c6()}<div class="desk"><CardsAdd inPlay="1-210, 400-450" count={261} {rules} outcome={{ kind: 'added', added: '', addedCount: 0, alreadyIn: '441-450', alreadyCount: 10 }} onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('done, nothing new: another console added them a moment before (the engine merges both)', c6)}
    {#snippet c9()}<div class="desk"><CardsAdd inPlay="1-210, 403-440" count={248} {rules} outcome={{ kind: 'removed', removed: '400-402', removedCount: 3, notIn: '455', notInCount: 1 }} onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('taken out: three went, one wasn’t in play (the same green Notice and fade, cards-added)', c9)}
    {#snippet c10()}<div class="desk"><CardsAdd inPlay="1-210, 403-440" count={248} {rules} outcome={{ kind: 'removed', removed: '', removedCount: 0, notIn: '400-402', notInCount: 3 }} onadd={() => false} onremove={() => false} /></div>{/snippet}
    {@render cell('taken out, nothing left to take: another console took them out a moment before', c10)}
  </div>

  <h3>«Avís als mòbils» (the menu, under «Cartrons venuts»; protocol notice.ts: `notice.set`, the cloud answers)</h3>
  <p class="ds-prose">
    The «Avís» strip every phone shows on its home screen (the player’s StatusStrip), which Admin’s «Avís als mòbils» sets
    too (from the cloud, or on the laptop through the relay as here). The field starts from the Avís up now; «Publica» sends the typed text, «Treu» takes it away (the
    text stays, ready to publish again). No confirmation, as in Admin. A send shows «S’està publicant…» (the stepping
    dots) until the cloud’s answer brings it back; none within {CONSOLE.notice.answerMs / 1000} s is a red note. Typing
    again hides the note.
  </p>
  <div class="ds-gallery__grid ds-console-menu__settings">
    {#snippet n1()}<div class="desk"><PhonesNotice now={noticeNow} sent={noticeSent} status={liveStatus} onsend={cloudNotice} /></div>{/snippet}
    {@render cell('live: type and «Publica», then «Treu»: the cloud answers 600 ms later', n1)}
    {#snippet n2()}<div class="desk"><PhonesNotice now={{ text: null }} sent={null} status="idle" onsend={() => false} /></div>{/snippet}
    {@render cell('none up: an empty field, «Publica» off until something is typed, «Treu» off', n2)}
    {#snippet n3()}<div class="desk"><PhonesNotice now={UP} sent={null} status="idle" onsend={() => false} /></div>{/snippet}
    {@render cell('one up: shown as the phones have it; the field starts from it («Publica» on once it’s changed)', n3)}
    {#snippet n4()}<div class="desk"><PhonesNotice now={{ text: null }} sent={at(false, UP.text)} status="sending" onsend={() => false} /></div>{/snippet}
    {@render cell('sending: both buttons off, «S’està publicant…» (only shown, not read)', n4)}
    {#snippet n5()}<div class="desk"><PhonesNotice now={UP} sent={at(true, UP.text)} status="done" onsend={() => false} /></div>{/snippet}
    {@render cell('published: the cloud’s answer brought it back (a green note)', n5)}
    {#snippet n6()}<div class="desk"><PhonesNotice now={{ text: null }} sent={at(true, null)} status="done" onsend={() => false} /></div>{/snippet}
    {@render cell('taken away («Treu»): a green note (in use, the field keeps the text it had, ready to publish again)', n6)}
    {#snippet n7()}<div class="desk"><PhonesNotice now={{ text: null }} sent={at(false, UP.text)} status="failed" onsend={() => false} /></div>{/snippet}
    {@render cell('failed: no answer in time (a lost message, the cloud or the laptop’s link gone): a red note, try again', n7)}
    {#snippet n8()}<div class="desk"><PhonesNotice now={null} sent={null} status="idle" onsend={() => false} /></div>{/snippet}
    {@render cell('unknown: the cloud doesn’t answer (on the laptop’s network: its link offline): an orange note, both buttons off', n8)}
    {#snippet n9()}<div class="desk"><PhonesNotice now={LONG} sent={null} status="idle" onsend={() => false} /></div>{/snippet}
    {@render cell('the longest: 200 characters, the cloud’s limit (the field takes no more)', n9)}
  </div>

  <h3>D234 · A two-level button held on another console (the lock mirror: `twoLevelHeld`)</h3>
  <p class="ds-prose">
    While another console holds Parlem or Aguanta (for 300 ms or more: a tap never flashes it), this console shows that
    button locked until it’s let go: disabled, the padlock in its icon’s place (since 5 Dec 2026: their top-left corner
    keeps Parlem’s chime switch row, <code>cornerRow</code>; the bare padlock in that corner on a button without one),
    «la manté &lt;console&gt;» as its note, no pattern (R3). The holder’s name is its device label; a console with no label reads «una altra consola».
    The same look, in play, on the button of the Hold that another console’s open claim pad or finalists’ pad keeps on
    (Q33, 4 Dec): the pad holds the round until it closes, so it can’t be let go here; the other button still switches,
    and no Suspens opens anywhere meanwhile (Aguanta says «teclat obert a …», as the greyed «Següent» does).
  </p>
  <div class="ds-gallery__grid ds-console-menu__tall">
    {#snippet h1()}<TwoLevelButton {...ACTIONS.stay} iconPlacement="top" cornerRow lead={S.cluster.holdFor} {...heldLook(mobilAdmin)} />{/snippet}
    {@render cell('Aguanta held toward Suspens on «Mòbil admin»', h1)}
    {#snippet h2()}<TwoLevelButton {...ACTIONS.hold} iconPlacement="top" cornerRow lead={S.cluster.holdFor} active={1} {...heldLook(tauleta)} />{/snippet}
    {@render cell('Parlem on, held toward Pausa on the «Tauleta»: on, but locked, so no stripes', h2)}
    {#snippet h3()}<TwoLevelButton {...ACTIONS.stay} iconPlacement="top" cornerRow lead={S.cluster.holdFor} {...heldLook(S.cluster.anotherConsole)} />{/snippet}
    {@render cell('a holder with no device label of its own', h3)}
    {#snippet h4()}<TwoLevelButton {...ACTIONS.hold} iconPlacement="top" cornerRow lead={S.cluster.holdFor} {...heldLook('Portàtil taula de so')} />{/snippet}
    {@render cell('long name (R9): the note wraps', h4)}
    {#snippet h5()}<TwoLevelButton {...ACTIONS.stay} iconPlacement="top" cornerRow lead={S.cluster.holdFor} active={1} elapsed={{ text: '0:06', label: S.cluster.elapsed.stay('0:06') }} {...heldLook(tauleta)} badge={{ icon: 'lock', label: S.cluster.padHeldLong(tauleta) }} />{/snippet}
    {@render cell('Aguanta on, kept by the «Tauleta»’s open claim pad (Q33): locked until the pad closes', h5)}
    {#snippet h6()}<TwoLevelButton {...ACTIONS.stay} iconPlacement="top" cornerRow lead={S.cluster.holdFor} canEscalate={false} note={S.cluster.padOpenElsewhere(tauleta)} />{/snippet}
    {@render cell('Aguanta off (Parlem on) while the pad is open: a tap switches, its hold never reaches Suspens; the note as «Següent»’s', h6)}
  </div>
</section>

<style>
  @layer app {
  /* The menu's full-width cards: one per row, as wide as the menu's three columns. */
  .ds-console-menu__full {
    grid-template-columns: minmax(0, 1fr);
  }

  /* The two-level buttons at the cluster's height, as in the buttons family. */
  .ds-console-menu__tall :global(.ds-gallery__stage > .two-level) {
    min-height: 12rem;
  }
  }
</style>
