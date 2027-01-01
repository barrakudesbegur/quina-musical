<!--
  The presenters' actions, in one cluster that keeps its arrangement in landscape and portrait (the
  Consola-Joc board):
    [ Enrere ][ Comprovar                       ]
    [ 🔔━● Parlem        ][ Aguanta             ]
    [   mantén ‖ Pausa   ][   mantén ◉ Suspens  ]
    [ ⟳━● Següent (full width, the biggest)     ]
  Enrere, a long press, is narrow (a third of its row) with a small "mantén" under its name; Comprovar
  takes the rest. Parlem carries its chime switch in its top-left corner, and reads «Anunci» with the bell while it's on
  (HoldModeButton; the user, 5 Dec 2026, which took the separate «Anunci» button of earlier that day away). Where the buttons are changes with the scene (logic/cluster-layout.ts; the Consola-Llancament-Tempesta
  board): in a break (D195, the user's F55, 30 Nov) Parlem and «Llançament» side by side along the top, short, the
  Efectes pads where Parlem and Aguanta were, and «Introducció» / «següent quina» (F47) as the big button (A's default),
  with no Enrere, Comprovar or Aguanta (none can act there); at a round's intro before its Shuffle (F59) Enrere (held:
  back to the opening screen or the Break) and Pausa held where Comprovar was (while it's on, a tap there ends it), the
  Efectes pads, and «Barreja» (below): nothing disabled, no Parlem; on the end screen «Tempesta» alone takes the big place under
  Parlem and Aguanta (D194, D199); at the night's Welcome the same as a round's intro, with «Premis de la Quina 1» as the
  big button; before the night «Començar la nit» is the big button, a tap only, with «Guió de la nit»
  in the top row (D304); at a round's start, once it's introduced, «Barreja» takes Següent's place as A's default
  until the Shuffle is drawn (the user's F2, 29 Nov), and after a Bingo «Passa al descans» does (F22); in the last
  round's Celebration of its Quina «Acabar la nit» takes Següent's place, a long press, and A does nothing there (D364); in
  the night's last round «Tempesta» joins the top row, between Enrere (which doesn't move) and a narrower Comprovar, in
  play and in its Celebration (D155, D642).
  The throw songs' taps are logic/throw-songs.ts. Parlem and Aguanta are one pair (logic/hold-modes.ts): a tap on the active one releases
  it, a tap on the other switches (`hold { on, duck }`). Each has a second level on a strip along its
  bottom, reached by holding it (HoldModeButton, on the generic TwoLevelButton): Parlem → Pausa (`pause`), Aguanta → Suspens (`suspense`,
  landing when let go). Següent stays at the bottom, under the thumbs. During Aguanta it takes a press, which ends Aguanta
  and starts the Spin (the user's F41: Aguanta stops the auto-advance, not a press); the remote's A, the → key and the
  Mac's ⏭ (the default action) still wait through it, as before (logic/scene.ts, `next.byDefault`). While another
  console has its claim pad or finalists' pad open (Q33, `padOpen`) Següent is greyed, its note «teclat obert a Tauleta».
  While a Wii remote is connected each button shows its Wii button (WiiBadge): 1·2 held on Enrere, −+ and B on
  Parlem and Aguanta (their presets), and A on the big button (Següent, «Barreja», «Passa al descans», «Introducció»)
  when it's the default action. The big buttons never wear the orange ring (the user's F35): it marks the one control A
  presses among several (R11), and the big place is A's by itself. One press is one step: a tap on the big button just
  after the default action changed to another step (a Bingo's Celebration passing to the Break by itself turns «Passa al
  descans» into «Introducció» under the finger) is ignored for CONSOLE.defaultSettleMs (ConsoleModel.pressBig).
  The Desgraciat's finale (logic/finale.ts; the Consola-Desgraciat-Final board): in that round the claim slot is «Final
  a l'escenari» (FinaleButton, podium icon), which grows once, when 10 or fewer stand and it becomes the recommended action
  (the user's F75: two sizes; `data-finale`: the top row widens, Enrere stays small at its top), and opens the
  finalists' pad; once the finale is on it is «+ Finalista». With one finalist left, Següent's place
  is «Celebrem!» (the cue, the default action) until the presenters give it. A stays «Següent» otherwise (D187).
  «Avança sol» (auto-advance; the approved console of 19 Dec 2026): a switch on Següent's top-left corner, built as
  Parlem's chime switch (the DS Switch, small, the loop arrows as on the song ring; Button's `corner`, beside the
  button, never in it, its own 44 px target), only while the big place is Següent (in play, a Hold or Pausa, a Line's
  Celebration, the final Phase, the Desgraciat); none elsewhere.
-->
<script lang="ts">
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { finaleSlot, finaleTabView } from '../logic/finale.ts';
  import { activeHoldMode } from '../logic/hold-modes.ts';
  import { clusterLayout, showsClaim, showsEffects, showsStay, showsTalk } from '../logic/cluster-layout.ts';
  import { nightStartArgs, roundIntroArgs } from '../logic/show-data.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { S } from '../strings.ts';
  import { ACTIONS, WII, asDefault } from '../actions.ts';
  import Button from '../../../packages/ui/components/Button.svelte';
  import LongPressButton from '../../../packages/ui/components/LongPressButton.svelte';
  import EffectsPanel from './EffectsPanel.svelte';
  import FinaleButton from './FinaleButton.svelte';
  import ThrowButton from './ThrowButton.svelte';
  import HoldModeButton from './HoldModeButton.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';

  let { onclaim, onscript }: { onclaim: () => void; onscript: () => void } = $props();

  const model = getConsole();
  const c = $derived(model.controls);
  const active = $derived(activeHoldMode(model.show.state));
  const nextIsDefault = $derived(model.defaultAction?.control === 'next');
  const flow = $derived(model.show.flow);
  const layout = $derived(clusterLayout(flow.scene, model.show.state?.lastRound === true, flow.celebration?.kind ?? null, flow.intro !== null, flow.intro?.afterBreak === true || flow.intro?.afterDoors === true, flow.intro?.welcome === true));
  const shuffleIsDefault = $derived(model.defaultAction?.control === 'shuffle');
  const toPrizesIsDefault = $derived(model.defaultAction?.control === 'toPrizes');
  const intervalIsDefault = $derived(model.defaultAction?.control === 'interval');
  /** The layout's name for console.css (logic/cluster-layout.ts ClusterShape); play's is the default grid. */
  const shape = $derived(layout.shape === 'play' ? undefined : layout.shape);
  const paused = $derived(flow.pause !== null);
  const interval = $derived(model.show.flow.interval);
  const introIsDefault = $derived(model.defaultAction?.control === 'roundIntro');
  const snap = $derived(model.show.state);
  const wait = $derived(snap?.waitingForTablet);
  const nextNote = $derived(model.padOpenBy !== null ? S.cluster.padOpenElsewhere(model.padOpenBy) : null);
  const slot = $derived(model.show.flow.scene === 'play' ? finaleSlot(snap, CONSOLE.finale.sizes) : null);
  const finale = $derived(snap?.finale ?? null);
  /** One finalist left and no cue yet: Següent's place is «Celebrem!». */
  const cue = $derived(finale?.winner && !finale.cued ? finale.winner.cardId : null);
  const cueIsDefault = $derived(model.defaultAction?.control === 'finaleCue');
  /** The last landing's fallen finalists are on screen: Enrere brings the whole landing back (D183). */
  const backBrings = $derived(snap && finale ? finaleTabView(finale, snap, null, false).fallenShown : false);
</script>

{#snippet advanceSwitch()}
  <Switch
    size="s"
    layout="track"
    icon="cycle"
    label={S.pace.advance}
    note={wait ? S.pace.waitingForTablet : S.pace.advanceNote}
    checked={!wait && snap?.game.autoAdvance === true}
    disabled={!!wait || !model.can('setGame')}
    data-testid="advance-switch"
    onchange={(on) => model.act('setGame', { autoAdvance: on })}
  />
  <span role="status" class="thumb-cluster__wait">
    {#if wait}<Chip color="gold" variant="solid" label={S.pace.waitingForTablet} value={S.pace.possiblePrize(wait)} />{/if}
  </span>
{/snippet}

<section class="thumb-cluster" inert={model.stale} aria-label={S.cluster.label} data-live={c.live} data-layout={shape} data-back={layout.back || undefined} data-top={layout.top ?? undefined} data-finale={slot?.kind === 'start' ? slot.size : undefined}>
  <span hidden data-testid="hold" data-mode={active ?? 'none'}></span>
  {#if layout.line}
    <div class="thumb-cluster__slot thumb-cluster__slot--line">
      {#if layout.line === 'script'}
        <Button {...ACTIONS.scriptOpen} data-testid="opening-script" aria-haspopup="dialog" onclick={onscript} />
      {:else}
        <ThrowButton song={layout.line} variant="half" />
      {/if}
    </div>
  {/if}

  {#if layout.back}
  <div class="thumb-cluster__slot thumb-cluster__slot--back">
    <LongPressButton {...ACTIONS.back} note={backBrings ? S.finale.backNote : ACTIONS.back.note} disabled={!c.back.enabled} onconfirm={() => model.act('back')} />
  </div>
  {/if}

  {#if layout.top}
    <div class="thumb-cluster__slot thumb-cluster__slot--top">
      <ThrowButton song={layout.top} variant="top" />
    </div>
  {/if}

  {#if layout.shape === 'intro'}
    <!-- A round's intro (F59): Pausa held where «Comprovar» is; while it's on, a tap ends it (as Parlem's tap does). -->
    <div class="thumb-cluster__slot thumb-cluster__slot--claim thumb-cluster__slot--pause">
      {#if paused}
        <HoldModeButton mode="talk" {active} enabled={false} testId="intro-pause" />
      {:else}
        <LongPressButton {...ACTIONS.pause} data-testid="intro-pause" disabled={!model.can('pause')} onconfirm={() => model.act('pause', { on: true })} />
      {/if}
    </div>
  {/if}

  {#if showsClaim(layout)}
  <!-- «Final a l'escenari» at its largest is ringed in gold (R1: the ring is the slot's, round the whole button). -->
  <div class="thumb-cluster__slot thumb-cluster__slot--claim" data-ring={slot?.kind === 'start' && slot.size === 'large' ? 'gold' : undefined}>
    {#if slot?.kind === 'start'}
      <FinaleButton size={slot.size} standing={slot.standing} disabled={!model.can('finale')} onclick={() => model.openFinalePad()} />
    {:else if slot?.kind === 'add'}
      <Button {...ACTIONS.finaleAdd} data-testid="finale-add" disabled={!slot.enabled || !model.can('finale')} onclick={() => model.openFinalePad()} />
    {:else}
      <Button {...ACTIONS.claim} wii={flow.scene === 'play' && !snap?.suspense ? WII.home : null} disabled={!c.claim.enabled} onclick={onclaim} />
    {/if}
  </div>
  {/if}

  {#each ['talk', 'stay'] as const as mode (mode)}
    {#if mode === 'talk' ? showsTalk(layout) : showsStay(layout)}
      <div class="thumb-cluster__slot thumb-cluster__slot--{mode}">
        <HoldModeButton {mode} {active} enabled={mode === 'stay' ? c.stay.enabled : c.hold.enabled} />
      </div>
    {/if}
  {/each}

  {#if showsEffects(layout)}
    <!-- A break and a round's intro (F55, F59): the Efectes pads where Parlem and Aguanta were. -->
    <section class="thumb-cluster__slot thumb-cluster__slot--fx panel" aria-label={S.tabs.effects} data-testid="cluster-effects">
      <EffectsPanel />
    </section>
  {/if}

  <div class="thumb-cluster__slot thumb-cluster__slot--next" data-wait={wait}>
    {#if cue !== null && layout.big === 'next'}
      <Button
        {...asDefault(ACTIONS.finaleCue, cueIsDefault)}
        class="finale-cue"
        note={S.finale.celebrateNote(cue)}
        data-anim="finale-win"
        data-testid="finale-cue"
        disabled={!model.can('finaleCue')}
        onclick={() => model.pressBig(() => model.act('finaleCue'))}
      />
    {:else if layout.big === 'next'}
      <!-- Q33: greyed while another console has its claim pad or finalists' pad open, which says where. -->
      <Button {...asDefault(ACTIONS.next, nextIsDefault)} corner={snap ? advanceSwitch : null} note={nextNote} disabled={!c.next.enabled} onclick={() => model.pressBig(() => model.act('next'))} />
    {:else if layout.big === 'shuffle'}
      <Button {...asDefault(ACTIONS.shuffle, shuffleIsDefault)} data-testid="shuffle" disabled={!model.can('newRound')} onclick={() => model.pressBig(() => model.act('newRound'))} />
    {:else if layout.big === 'toPrizes'}
      {@const round = roundAt(model.plan, flow.intro?.round ?? 1, flow.intro?.kind)}
      <Button
        {...asDefault(ACTIONS.toPrizes, toPrizesIsDefault)}
        sub={S.roundStart.prizesOf(S.round(round, model.plan))}
        data-testid="to-prizes"
        disabled={!model.can('roundIntro')}
        onclick={() => model.pressBig(() => model.act('roundIntro', roundIntroArgs(model.plan, round.number)))}
      />
    {:else if layout.big === 'interval'}
      <Button {...asDefault(ACTIONS.toInterval, intervalIsDefault)} data-testid="to-interval" disabled={!model.can('interval')} onclick={() => model.pressBig(() => model.act('interval'))} />
    {:else if layout.big === 'nightStart'}
      <!-- D304: only a tap starts the night (the Wii's A does nothing before it: an A pressed while testing the remote). -->
      <Button
        {...ACTIONS.nightStart}
        class="thumb-cluster__intro"
        data-testid="night-start"
        disabled={!model.can('roundIntro')}
        onclick={() => model.act('roundIntro', nightStartArgs(model.plan, model.show.state))}
      />
    {:else if layout.big === 'nightEnd'}
      <!-- D364: a long press ends the night; the Wii's A does nothing here (logic/default-action.ts). The menu keeps it too. -->
      <LongPressButton
        {...ACTIONS.nightEnd}
        class="thumb-cluster__intro"
        data-testid="night-end"
        disabled={!model.can('endGame')}
        onconfirm={() => model.act('endGame')}
      />
    {:else if layout.big === 'roundIntro'}
      <Button
        {...asDefault(ACTIONS.roundIntro, introIsDefault)}
        class="thumb-cluster__intro"
        disabled={!interval || !model.can('roundIntro')}
        onclick={() => interval && model.pressBig(() => model.act('roundIntro', roundIntroArgs(model.plan, interval.nextRound)))}
      />
    {:else}
      <ThrowButton song={layout.big} />
    {/if}
  </div>
</section>
