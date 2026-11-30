<!--
  The console's forms of 29 Nov: the claim pad's entry (F13, F20: its heading says what's claimed, no Línia / Quina
  choice; ↵ under the 9 makes the typed number a chip; F43: a key that can't lead to a printed card's number is
  disabled, as on the phone), with the console's own pad logic; and the winner form (F11,
  F12), the console's own WinnerForm, in each look of its save status (where «Desa» was: nothing, «Desant…», «Desat»,
  waiting for the connection). Each form gets a ConsoleModel stand-in (ConsoleStub.svelte) holding only what it reads;
  in the live one, typing saves a moment later, as the engine's echo would. Console only. Captions in English with
  GLOSSARY.md's terms; the words are UI content, so Catalan.
  And the finalists' pad's standing cards (F76, 30 Nov), the console's own FinalePicks with its pad logic: a tap types a
  card's number in, ↵ adds it; finalists gold with ✓.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { WinnerInfo } from '@quina/protocol';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import NumberField from '../../../packages/ui/components/NumberField.svelte';
  import NumberPad from '../../../packages/ui/components/NumberPad.svelte';
  import type { PadKey } from '../../../packages/ui/components/control-types.ts';
  import { padCatalog } from '../../../packages/ui/components/number-pad.ts';
  import { ICONS } from '../../console/actions.ts';
  import FinalePicks from '../../console/components/FinalePicks.svelte';
  import WinnerForm from '../../console/components/WinnerForm.svelte';
  import { CONSOLE } from '../../console/config.ts';
  import { addTyped, openPad, padKey, removeChip, type ClaimPadRules } from '../../console/logic/claim-pad.ts';
  import { finalePadEnter, finalePadKey, finalePadPick, finalePadRemove, finalePadSet, finalePicks, openFinalePad, type FinaleCheck, type FinalePadState } from '../../console/logic/finale.ts';
  import { padEnabled } from '../../console/logic/numpad.ts';
  import { draftOf, followWinners, saveStatus, typed, unsaved, type WinnerDraft, type WinnerField } from '../../console/logic/winner-drafts.ts';
  import { CA, S } from '../../console/strings.ts';
  import ConsoleStub from './ConsoleStub.svelte';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  // The claim pad's entry, live: the console's own pad logic, printed cards 1–500.
  const padRules: ClaimPadRules = {
    maxDigits: CONSOLE.cardDigits,
    max: CONSOLE.cardMax,
    catalog: padCatalog(Array.from({ length: 500 }, (_, i) => i + 1)),
    maxCards: CONSOLE.claimMaxCards,
    known: (id) => id >= 1 && id <= 500,
  };
  let pad = $state.raw(openPad());
  function padPress(key: PadKey): void {
    pad = key === 'enter' ? addTyped(pad, padRules).pad : padKey(pad, key, padRules);
  }

  // The finalists' pad's standing cards (F76), live: ten stand (the Desgraciat's recommended point), two entered already.
  const finaleRules: ClaimPadRules = { ...padRules, catalog: padCatalog(Array.from({ length: 699 }, (_, i) => i + 1)), known: (id) => id >= 1 && id <= 699 };
  const STANDING = [404, 424, 436, 461, 524, 528, 596, 640, 670, 683];
  const checkStanding = (cardId: number, set: readonly number[]): FinaleCheck => ({ cardId, verdict: set.includes(cardId) ? 'duplicate' : STANDING.includes(cardId) ? 'standing' : 'fallen', songs: null });
  let finale = $state.raw<FinalePadState>({ ...openFinalePad('start'), added: [404, 424] });
  let fresh = $state<number | null>(null);
  let freshTimer: ReturnType<typeof setTimeout> | undefined;
  function finaleKey(key: PadKey): void {
    if (key !== 'enter') {
      finale = finalePadKey(finale, key, finaleRules);
      return;
    }
    const typed = Number(finale.digits);
    const step = finalePadEnter(finale, { ...finaleRules, maxFinalists: CONSOLE.finale.maxFinalists }, checkStanding);
    finale = step.pad;
    if (step.outcome !== 'added') return;
    fresh = typed;
    clearTimeout(freshTimer);
    freshTimer = setTimeout(() => (fresh = null), CONSOLE.finale.freshMs);
  }
  /** Still specimens: «+ Finalista» during the finale, no list above 60, and full (20 finalists). */
  const MANY = Array.from({ length: 24 }, (_, i) => 401 + i * 7);
  const PICKS = [
    { caption: '«+ Finalista» during the finale: the finale’s own finalists gold and locked (they leave through «Editar», D183); #640 entered on this pad has its ×', picks: finalePicks({ ...openFinalePad('add', [404, 436]), added: [640] }, STANDING), count: 10, listed: true, full: false },
    { caption: 'above 60 standing (pressed early): no list, only the finalists entered by the keys', picks: finalePicks({ ...openFinalePad('start'), added: [312, 57] }, null), count: 113, listed: false, full: false },
    { caption: 'full, 20 finalists: the cards still standing are disabled, as ↵ is', picks: finalePicks({ ...openFinalePad('start'), added: MANY.slice(0, 20) }, MANY), count: 24, listed: true, full: true },
  ];

  const winnerOf = (claimId: string, cardId: number, name: string | null = null, notes: string | null = null): WinnerInfo => ({
    round: 1, kind: 'line', cardId, claimId, winningSongId: 7, position: 9, atMs: 0, name, notes,
  });

  /**
   * A stand-in for one form: the engine's Winner and this console's draft. `live`: a save lands a moment later, as the
   * engine's echo would; `online: false`: nothing leaves. `typing`: the name typed and not saved yet.
   */
  function stub(start: WinnerInfo, { live = false, online = true, typing = null }: { live?: boolean; online?: boolean; typing?: string | null } = {}) {
    const model = $state({
      engine: start,
      drafts: (typing === null ? new Map() : new Map([[start.claimId, typed(draftOf(start), 'name', typing)]])) as ReadonlyMap<string, WinnerDraft>,
      can: () => online,
      winnerDraft: (w: WinnerInfo) => model.drafts.get(w.claimId) ?? draftOf(model.engine),
      winnerSaveStatus: (w: WinnerInfo) => saveStatus(model.winnerDraft(w), online),
      typeWinner(w: WinnerInfo, field: WinnerField, text: string) {
        model.drafts = new Map(model.drafts).set(w.claimId, typed(model.winnerDraft(w), field, text));
        clearTimeout(timer);
        if (live) timer = setTimeout(() => model.saveWinner(w.claimId), CONSOLE.autosave.textMs);
      },
      saveWinner(claimId: string) {
        const d = model.drafts.get(claimId);
        if (!live || !d || !unsaved(d)) return;
        model.engine = { ...model.engine, name: d.name.text.trim() || null, notes: d.notes.text.trim() || null };
        model.drafts = followWinners(model.drafts, [model.engine]);
      },
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    return model;
  }

  const FORMS = [
    { caption: 'a new winner: nothing typed, nothing to say yet', winner: winnerOf('d1', 57), model: stub(winnerOf('d1', 57), { live: true }) },
    { caption: 'typing: «Desant…» until the engine has it (a moment after the last key, or at once when the field is left)', winner: winnerOf('d2', 123), model: stub(winnerOf('d2', 123), { typing: 'Maria Puig' }) },
    { caption: 'saved: «Desat»; another console’s edit shows here while nothing is typed', winner: winnerOf('d3', 204, 'Maria Puig', 'Recull el premi a la barra'), model: stub(winnerOf('d3', 204, 'Maria Puig', 'Recull el premi a la barra')) },
    { caption: 'offline: what’s typed stays, and goes once the connection is back', winner: winnerOf('d4', 311), model: stub(winnerOf('d4', 311), { online: false, typing: 'Joan' }) },
  ];
</script>

<section class="ds-gallery__section" aria-labelledby="cp">
  <h2 id="cp">Console · the claim pad’s entry (29 Nov)</h2>
  <p class="ds-prose">
    The heading says what’s claimed, from the show (a Line until the round’s Line is won, then a Bingo; the Desgraciat’s
    last card standing): no «Qui ha cantat?» with Línia / Quina. The keys are the phone pad’s, ⌫ 0 ↵: ↵, under the 9, makes
    the typed number a chip (where «+ Candidat» was, top right). Live: type a number and press ↵ (cards 1–500 exist).
  </p>
  <div class="ds-gallery__grid">
    {#snippet k1()}
      <div class="ds-gallery__pad">
        <h3 class="panel__label">{S.numpad.title('line')}</h3>
        <ul class="ds-console-forms__chips" aria-label={S.check.claims}>
          {#each pad.chips as chip (chip.cardId)}
            <li class="claim-chip"><span class="claim-chip__number">{S.numpad.chip(chip.cardId)}</span><IconButton {...ICONS.removeChip} label={S.numpad.removeChip(chip.cardId)} class="claim-chip__remove" onclick={() => (pad = removeChip(pad, chip.cardId))} /></li>
          {/each}
        </ul>
        <NumberField label={S.numpad.display} value={pad.digits} invalid={pad.refused} />
        <NumberPad label={S.numpad.keypad} backLabel={S.numpad.back} enabled={padEnabled(pad.digits, padRules)} canDelete={pad.digits !== ''} enter enterLabel={S.numpad.enter} canEnter={pad.digits !== ''} onkey={padPress} />
      </div>
    {/snippet}
    {@render cell('a Line’s claim: the chips, the number being typed, the keys with ↵ under the 9; printed cards 1–500, so after «50» only 0 works (F43)', k1)}
    {#snippet k2()}<h3 class="panel__label">{S.numpad.title('bingo')}</h3>{/snippet}
    {@render cell('after the round’s Line: a Bingo’s', k2)}
    {#snippet k3()}<h3 class="panel__label">{S.numpad.title('standing')}</h3>{/snippet}
    {@render cell('the Desgraciat: the last card standing', k3)}
  </div>
</section>

<section class="ds-gallery__section" aria-labelledby="fp">
  <h2 id="fp">Console · the finalists’ pad’s standing cards (F76, 30 Nov)</h2>
  <p class="ds-prose">
    Between the number field and the keys: the cards still standing, in number order (the engine lists them from 60 down),
    with the finalists among them. A tap types a card’s number in (MiniButton, its label in the display font through
    <code>--mini-font</code>); ↵ checks it and adds it, as a typed number. A finalist is a gold tile with a ✓, never
    tapped again; one entered on this pad has its ×. The grid never moves under the finger. Live: tap a card, then ↵.
  </p>
  <div class="ds-gallery__grid ds-console-forms__grid">
    {#snippet f1()}
      <div class="ds-gallery__pad ds-console-forms__finale">
        <NumberField label={S.finale.display} value={finale.digits} invalid={Boolean(finale.refused)} />
        <FinalePicks
          picks={finalePicks(finale, STANDING)}
          count={STANDING.length}
          listed
          {fresh}
          full={finalePadSet(finale).length >= CONSOLE.finale.maxFinalists}
          onpick={(id) => (finale = finalePadPick(finale, id))}
          onremove={(id) => (finale = finalePadRemove(finale, id))}
        />
        <NumberPad label={S.numpad.keypad} backLabel={S.numpad.back} enabled={padEnabled(finale.digits, finaleRules)} canDelete={finale.digits !== ''} enter enterLabel={S.finale.enter} canEnter={finale.digits !== ''} onkey={finaleKey} />
      </div>
    {/snippet}
    {@render cell('ten standing, #404 and #424 entered: tap a card, then ↵ (the one just added pops, gold-ringed for a moment)', f1)}
    {#each PICKS as p (p.caption)}
      {#snippet fs()}
        <div class="ds-gallery__pad ds-console-forms__finale">
          <FinalePicks picks={p.picks} count={p.count} listed={p.listed} full={p.full} onpick={() => {}} onremove={() => {}} />
        </div>
      {/snippet}
      {@render cell(p.caption, fs)}
    {/each}
  </div>
</section>

<section class="ds-gallery__section" aria-labelledby="cf">
  <h2 id="cf">Console · the winner form, saved as it’s typed (29 Nov)</h2>
  <p class="ds-prose">
    The Celebration’s winner form (and the menu’s winners list): the name and notes, no «Desa» button. What’s typed is
    the console’s own until the engine has it, so a new snapshot (the Celebration’s music changed) never clears it. The
    first one is live: type in it.
  </p>
  <div class="ds-gallery__grid ds-console-forms__grid">
    {#each FORMS as f (f.caption)}
      {#snippet b()}<ConsoleStub model={f.model}><WinnerForm winner={f.winner} title={CA.card(f.winner.cardId)} /></ConsoleStub>{/snippet}
      {@render cell(f.caption, b)}
    {/each}
  </div>
</section>

<style>
  @layer app {
  .ds-console-forms__grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
  }

  /* The pad's left column as on the tablet (about 550 px): the standing cards at their natural height */
  .ds-console-forms__finale {
    max-width: 36rem;
  }

  .ds-console-forms__chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    min-height: 2.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  }
</style>
