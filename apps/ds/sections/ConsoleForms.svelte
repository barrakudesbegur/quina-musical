<!--
  The console's forms of 29 Nov (F11, F12): the winner form, the console's own WinnerForm, in each look of its save
  status (where «Desa» was: nothing, «Desant…», «Desat», waiting for the connection). Each specimen gets a ConsoleModel
  stand-in (ConsoleStub.svelte) holding only what the form reads; in the live one, typing saves a moment later, as the
  engine's echo would. Console only. Captions in English with GLOSSARY.md's terms; the words are UI content, so Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { WinnerInfo } from '@quina/protocol';
  import WinnerForm from '../../console/components/WinnerForm.svelte';
  import { CONSOLE } from '../../console/config.ts';
  import { draftOf, followWinners, saveStatus, typed, unsaved, type WinnerDraft, type WinnerField } from '../../console/logic/winner-drafts.ts';
  import { CA } from '../../console/strings.ts';
  import ConsoleStub from './ConsoleStub.svelte';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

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
  }
</style>
