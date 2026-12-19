<!--
  The Check board, over the whole body under the header (boards Consola-Comprovacio-Ritme, -Casos, -Desgraciat; the
  Review is ReviewPanel, -Revisio). The presenters pace it (D107):
  - left: «Ara sona» in one line (NowLine: the music from before the Check, far down; D196, D199), «Cartrons cantats»
    with 2 cards or more, then the claimed card, with an optional private preview (CheckCard);
  - right, where the game screen's cluster is and in its places (D368, the D363 boards), in three rows: «Enrere» (one
    mark off, D127/D134; 1 or 2 pressed once) and «Revisió manual» (the tablet's only); Parlem in Parlem's place (its
    hold is Pausa, as on the play screen; it shows through the whole Check) and «+ Candidat» (the claim pad) in
    Aguanta's; and the big button in Següent's: «Destapa» with the next song inside it, then the cue «Celebrem!»,
    «Vàlid · següent» or «Fallada», or the shared Celebration's «Celebrem!» (`celebrationNext`). The big button is the
    default action (A, → or PageDown; hook check-pace). «Destapa» is a TwoLevelButton: a tap reveals one; held
    (CONSOLE.escalateHoldMs) «Seguides» latches on (`checkAuto`, D107): «Destapant…», the body sunk and panning its
    stripes, the strip solid «SEGUIDES»; a tap (or A) stops it. Held on another console it shows locked here (D234: the
    padlock, «la manté <console>»), as Parlem and Aguanta do. Its strip also shows the remote's A held, which reveals
    in a row while it's held. The cue has no second level. In the night's last round «Tempesta» (the corn-seed storm,
    D155) sits in the top row between «Enrere» and «Revisió manual», far from the big button. During Pausa the board
    has no pause panel: Parlem shows it (locked on, «PAUSA» on its strip) and carries A, which ends it.
  On a phone the right column pins at the bottom, under the scrolling card, as the play screen's cluster (R2-Q21).
  Hooks for the end-to-end tests: data-testid="check-board" with data-stage, data-revealed and data-cue.
-->
<script lang="ts">
  import { CHECK_SUSPENSE_MS } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import {
    batchWinners,
    bigButton,
    checkBackCommand,
    checkPress,
    checkReviewCommand,
    checkState,
    claimOf,
    nextReveal,
    noCheckNote,
    replayedAfterBack,
    stepBackOnScreen,
    talkMode,
  } from '../logic/check.ts';
  import { CONSOLE } from '../config.ts';
  import { holderName } from '../logic/two-level-lock.ts';
  import { summarizeClaims } from '../logic/claims.ts';
  import { songTitleOf } from '../logic/show-data.ts';
  import { S } from '../strings.ts';
  import CheckCard from './CheckCard.svelte';
  import ClaimsStrip from './ClaimsStrip.svelte';
  import Cover from './Cover.svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import TwoLevelButton from '../../../packages/ui/components/TwoLevelButton.svelte';
  import { ACTIONS, asDefault } from '../actions.ts';
  import HoldModeButton from './HoldModeButton.svelte';
  import NowLine from './NowLine.svelte';
  import ReviewPanel from './ReviewPanel.svelte';
  import ThrowButton from './ThrowButton.svelte';
  import { clusterLayout } from '../logic/cluster-layout.ts';

  let { onclaim }: { onclaim: () => void } = $props();

  const model = getConsole();
  const snap = $derived(model.show.state);
  const flow = $derived(model.show.flow);
  const check = $derived(flow.check);
  const claim = $derived(claimOf(flow, check));
  const phase = $derived(checkState(flow));
  const press = $derived(checkPress(flow));
  const back = $derived(checkBackCommand(check));
  const review = $derived(checkReviewCommand(check));
  const claims = $derived(summarizeClaims(flow.claims, check));
  const showClaims = $derived(claims.items.length >= 2 || (check === null && claims.items.length > 0));
  const startable = $derived(check === null || check.cue !== null);
  const of = $derived.by(() => {
    const at = claims.items.findIndex((c) => c.current);
    return claims.items.length >= 2 && at >= 0 ? { n: at + 1, total: claims.items.length } : null;
  });
  let previewKey = $state<string | null>(null);
  const cardKey = $derived(check ? `${check.claimId}@${check.startAtMs}` : null);
  const preview = $derived(cardKey !== null && cardKey === previewKey);
  const last = $derived(check?.revealed.at(-1));
  const nowMs = $derived(snap?.pause?.sinceMs ?? model.show.now);
  const resolving = $derived(!!last && !!check && !check.cue && last.atMs >= check.startAtMs && nowMs < last.atMs + last.durationMs);
  const heartbeat = $derived(resolving && last?.durationMs === CHECK_SUSPENSE_MS);
  const visible = $derived(preview || !!check?.cue || !!check?.reviewing || (phase?.stage === 'cue' && !resolving));
  const next = $derived(check && !resolving ? nextReveal(check, claim, visible) : null);
  const isDefault = $derived(model.defaultAction?.control === 'check');
  /** Pausa's end is the default action: Parlem carries A (no pause panel on this board). */
  const pauseIsDefault = $derived(model.defaultAction?.control === 'endPause');
  const talk = $derived(talkMode(snap));
  const storm = $derived(clusterLayout(flow.scene, snap?.lastRound === true).top);
  const song = (songId: number) => ({ title: songTitleOf(songId, snap, model.catalog) ?? `Cançó ${songId}`, artist: model.catalog?.songs.get(songId)?.artist ?? '' });
  const title = (songId: number) => song(songId).title;
  const winners = $derived(batchWinners(flow));
  /** No card on screen: a discard's, every card decided (a restart after the last cue), or cards waiting for a press. */
  const noneNote = $derived.by(() => {
    const note = noCheckNote(flow);
    return note === 'discarded' ? S.check.noneDiscarded : note === 'checked' ? S.check.noneChecked : S.check.none;
  });
  /** «Enrere: torna a sonar…», right after a step back on this card (until the next reveal). */
  const backNotice = $derived.by(() => {
    const b = model.stepBack;
    if (!check || !b || !stepBackOnScreen(check, b)) return null;
    const replayed = replayedAfterBack(check, claim, b.index);
    return S.check.backDone(replayed === null ? null : title(replayed), b.autoWasOn);
  });

  /** «Destapa» while revealing, «Destapant…» while «Seguides» is on (the two-level big button), else the cue's. */
  const form = $derived(bigButton(phase, check));
  const autoOn = $derived(form?.form === 'seguides');
  /** D234: «Destapa» held on another console, by name, while it's locked here. */
  const revealHeldBy = $derived.by(() => {
    const label = model.heldElsewhere('reveal');
    return label === null ? null : (holderName(label, CONSOLE.labelPresets) ?? S.cluster.anotherConsole);
  });
  /** The cue's big button (no second level), from the Check's stage. */
  const cue = $derived.by(() => {
    const B = S.check.big;
    switch (phase?.stage) {
      case 'cue':
        if (!visible) return { color: ACTIONS.checkReveal.color, label: 'Comprovant…', icon: 'music' as const };
        if (!phase.pass) return ACTIONS.checkFail;
        return phase.more ? ACTIONS.checkValid : ACTIONS.checkCelebrate;
      case 'celebrateNext':
        return { ...ACTIONS.checkCelebrate, note: B.celebrateFor(winners) };
      case 'cued':
        return phase.pass
          ? { ...ACTIONS.checkValid, label: B.cuedPass, note: phase.more ? B.cuedNote : B.cuedLastNote }
          : { ...ACTIONS.checkFail, label: B.cuedFail, note: B.cuedNote };
      default:
        return null;
    }
  });

  function go(): void {
    const p = press;
    // One press is one step: not just after the big button became another (ConsoleModel.defaultSettled).
    if (!p || !model.defaultSettled()) return;
    if (p.cmd === 'checkNext') model.act('checkNext', p.args);
    else model.act('checkAuto', p.args);
  }
</script>

{#snippet nextSong()}
  {#if next}
    {#key next.songId}
      <span class="check-board__song" data-anim="check-pace" aria-label={S.check.nextLabel(song(next.songId).title, next.at, next.of)}>
        <Cover songId={next.songId} size="md" />
        <span class="check-board__song-text" aria-hidden="true">
          <span class="check-board__song-title">{song(next.songId).title}</span>
          <span class="check-board__song-artist">{S.check.nextLine(song(next.songId).artist, next.at, next.of)}</span>
        </span>
      </span>
    {/key}
  {/if}
  {#if backNotice}<span class="check-board__notice" role="status">{backNotice}</span>{/if}
{/snippet}

<div
  class="check-board"
  data-testid="check-board"
  data-stage={phase?.stage ?? 'none'}
  data-revealed={check?.revealed.length ?? 0}
  data-cue={check?.cue ?? undefined}
  data-card-id={check?.cardId ?? undefined}
>
  <div class="check-board__left">
    <NowLine />
    {#if showClaims}<ClaimsStrip items={claims.items} {startable} />{/if}
    {#if check}
      <CheckCard {check} {claim} {of} {nowMs} {visible} {preview} onpreview={(on) => (previewKey = on ? cardKey : null)} />
    {:else}
      <section class="panel check-card check-card--none"><p class="note">{noneNote}</p></section>
    {/if}
  </div>

  {#if check && phase?.stage === 'review'}
    <ReviewPanel {check} {claim} />
  {:else}
    <div class="check-board__right" data-stage={phase?.stage ?? 'none'} data-top={storm ?? undefined}>
      <Button {...ACTIONS.checkBack} note={back?.step === -1 ? S.check.discardNote : S.check.backNote} class="check-board__back" disabled={!back || !model.can('checkBack')} onclick={() => back && model.act('checkBack', back)} />
      {#if storm}<div class="check-board__storm"><ThrowButton song={storm} variant="top" /></div>{/if}
      <Button {...ACTIONS.checkReview} class="check-board__review" disabled={!review || !model.can('checkReview')} onclick={() => review && model.act('checkReview', review)} />
      <div class="check-board__talk">
        <HoldModeButton mode="talk" active={talk} enabled={model.controls.hold.enabled} isDefault={pauseIsDefault} />
      </div>
      <Button {...ACTIONS.addCandidate} class="check-board__add" disabled={!model.can('claim')} onclick={onclaim} />

      {#if heartbeat && !autoOn}
        <Button {...asDefault(ACTIONS.checkResolve, isDefault)} class="check-board__go" data-anim="check-pace" disabled={!press || !model.can(press.cmd)} onclick={go} />
      {:else if form?.form === 'reveal' || form?.form === 'seguides'}
        {@const look = asDefault(autoOn ? ACTIONS.checkRevealing : ACTIONS.checkReveal, isDefault)}
        <TwoLevelButton
          {...look}
          class="check-board__go"
          note={revealHeldBy !== null ? S.cluster.heldElsewhere(revealHeldBy) : next ? null : autoOn ? S.check.big.revealingNote : S.check.big.revealNote}
          lead={S.cluster.holdFor}
          busy={autoOn}
          active={autoOn ? 2 : null}
          canEscalate={form.form === 'reveal' && form.latch && model.can('checkAuto')}
          holdMs={CONSOLE.escalateHoldMs}
          data-anim="check-pace"
          data-stage={phase?.stage}
          disabled={!press || !model.can(press.cmd) || revealHeldBy !== null}
          badge={revealHeldBy !== null ? { icon: 'lock', label: S.cluster.heldElsewhereLong(revealHeldBy) } : null}
          ontap={go}
          onescalate={() => model.act('checkAuto', { on: true })}
          onpress={() => model.twoLevelPress('reveal', 'touch')}
          onletgo={() => model.twoLevelRelease('reveal', 'touch')}
        >
          {@render nextSong()}
        </TwoLevelButton>
      {:else if cue}
        <Button {...asDefault(cue, isDefault)} class="check-board__go" data-anim="check-pace" disabled={!press || !model.can(press.cmd)} onclick={go}>
          {@render nextSong()}
        </Button>
      {/if}
    </div>
  {/if}
</div>
