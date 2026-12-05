<!--
  The presenters' actions, in one cluster that keeps its arrangement in landscape and portrait (the
  Consola-Joc board):
    [ Enrere ][ Comprovar                       ]
    [🔔 ][ Parlem          ][ Aguanta          ]
    [Anunci][ mantén ‖ Pausa ][ mantén ◉ Suspens ]
    [ Següent (full width, the biggest)         ]
  Enrere, a long press, is narrow (a third of its row) with a small "mantén" under its name; Comprovar
  takes the rest. «Anunci» (AnnounceButton, 5 Dec 2026: Parlem with the chime) is narrower still (a sixth of its row),
  right before Parlem wherever Parlem shows: the doors and the end as play, and in a break before Parlem along the top
  ([Anunci][Parlem][«Llançament»]; on a phone's width the three don't fit, so «Llançament» is the doors' slim line along
  the top and [Anunci][Parlem] are under it); none where Parlem isn't (a round's intro), nor on the Check's board, the
  claim pad or the review (focused tasks). Where the buttons are changes with the scene (logic/cluster-layout.ts; the Consola-Llancament-Tempesta
  board): in a break (D195, the user's F55, 30 Nov) Parlem and «Llançament» side by side along the top, short, the
  Efectes pads where Parlem and Aguanta were, and «Introducció» / «següent quina» (F47) as the big button (A's default),
  with no Enrere, Comprovar or Aguanta (none can act there); at a round's intro before its Shuffle (F59) Enrere (held:
  back to the Break, F56; only after one) and Pausa held where Comprovar was (while it's on, a tap there ends it), the
  Efectes pads, and «Barreja» (below): nothing disabled, no Parlem; on the end screen «Tempesta» alone takes the big place under
  Parlem and Aguanta (D194, D199); before the night «Començar la nit» is the big button, a tap only, with «Llançament»
  as the break's slim line (D304); at a round's start, once it's introduced, «Barreja» takes Següent's place as A's default
  until the Shuffle is drawn (the user's F2, 29 Nov), and after a Bingo «Passa al descans» does (F22); in the last
  round's Celebration of its Quina «Acabar la nit» takes Següent's place, a long press, and A does nothing there (D364); in
  the night's last round «Tempesta» joins the top row, between Enrere (which doesn't move) and a narrower Comprovar.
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
-->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { finaleSlot, finaleTabView } from '../logic/finale.ts';
  import { activeHoldMode } from '../logic/hold-modes.ts';
  import { clusterLayout, showsClaim, showsEffects, showsStay, showsTalk } from '../logic/cluster-layout.ts';
  import { roundIntroArgs } from '../logic/show-data.ts';
  import { S } from '../strings.ts';
  import { ACTIONS, asDefault } from '../actions.ts';
  import Button from '../../../packages/ui/components/Button.svelte';
  import LongPressButton from '../../../packages/ui/components/LongPressButton.svelte';
  import EffectsPanel from './EffectsPanel.svelte';
  import FinaleButton from './FinaleButton.svelte';
  import ThrowButton from './ThrowButton.svelte';
  import HoldModeButton from './HoldModeButton.svelte';
  import AnnounceButton from './AnnounceButton.svelte';

  let { onclaim }: { onclaim: () => void } = $props();

  const model = getConsole();
  const c = $derived(model.controls);
  const active = $derived(activeHoldMode(model.show.state));
  const nextIsDefault = $derived(model.defaultAction?.control === 'next');
  const flow = $derived(model.show.flow);
  const layout = $derived(clusterLayout(flow.scene, model.show.state?.lastRound === true, flow.celebration?.kind ?? null, flow.intro !== null, flow.intro?.afterBreak === true));
  const shuffleIsDefault = $derived(model.defaultAction?.control === 'shuffle');
  const intervalIsDefault = $derived(model.defaultAction?.control === 'interval');
  /** The layout's name for console.css (logic/cluster-layout.ts ClusterShape); play's is the default grid. */
  const shape = $derived(layout.shape === 'play' ? undefined : layout.shape);
  const paused = $derived(flow.pause !== null);
  const interval = $derived(model.show.flow.interval);
  const introIsDefault = $derived(model.defaultAction?.control === 'roundIntro');
  const snap = $derived(model.show.state);
  const slot = $derived(model.show.flow.scene === 'play' ? finaleSlot(snap, CONSOLE.finale.sizes) : null);
  const finale = $derived(snap?.finale ?? null);
  /** One finalist left and no cue yet: Següent's place is «Celebrem!». */
  const cue = $derived(finale?.winner && !finale.cued ? finale.winner.cardId : null);
  const cueIsDefault = $derived(model.defaultAction?.control === 'finaleCue');
  /** The last landing's fallen finalists are on screen: Enrere brings the whole landing back (D183). */
  const backBrings = $derived(snap && finale ? finaleTabView(finale, snap, null, false).fallenShown : false);
  /** A phone's width (console.css's narrow layout): in a break «Llançament» is the doors' slim line along the top, with
   *  «Anunci» and Parlem under it, since the three side by side don't fit a phone (5 Dec 2026). */
  const narrow = new MediaQuery('max-width: 47.99rem');
</script>

<section class="thumb-cluster" aria-label={S.cluster.label} data-live={c.live} data-layout={shape} data-back={layout.back || undefined} data-top={layout.top ?? undefined} data-finale={slot?.kind === 'start' ? slot.size : undefined}>
  <span hidden data-testid="hold" data-mode={active ?? 'none'}></span>
  {#if layout.line}
    <div class="thumb-cluster__slot thumb-cluster__slot--line">
      <!-- The doors: a slim line along the top; a break: beside Parlem, as short as it (F55), but on a phone's width the
           slim line again, over «Anunci» and Parlem. -->
      <ThrowButton song={layout.line} variant={layout.shape === 'break' && !narrow.current ? 'half' : 'line'} />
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
        <Button {...ACTIONS.pauseEnd} pressed data-testid="intro-pause" disabled={!model.can('pause')} onclick={() => model.act('pause', { on: false })} />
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
      <Button {...ACTIONS.claim} disabled={!c.claim.enabled} onclick={onclaim} />
    {/if}
  </div>
  {/if}

  {#if showsTalk(layout)}
    <div class="thumb-cluster__slot thumb-cluster__slot--announce">
      <AnnounceButton />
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

  <div class="thumb-cluster__slot thumb-cluster__slot--next">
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
      <Button {...asDefault(ACTIONS.next, nextIsDefault)} note={model.padOpenBy === null ? null : S.cluster.padOpenElsewhere(model.padOpenBy)} disabled={!c.next.enabled} onclick={() => model.pressBig(() => model.act('next'))} />
    {:else if layout.big === 'shuffle'}
      <Button {...asDefault(ACTIONS.shuffle, shuffleIsDefault)} data-testid="shuffle" disabled={!model.can('newRound')} onclick={() => model.pressBig(() => model.act('newRound'))} />
    {:else if layout.big === 'interval'}
      <Button {...asDefault(ACTIONS.toInterval, intervalIsDefault)} data-testid="to-interval" disabled={!model.can('interval')} onclick={() => model.pressBig(() => model.act('interval'))} />
    {:else if layout.big === 'nightStart'}
      <!-- D304: only a tap starts the night (the Wii's A does nothing before it: an A pressed while testing the remote). -->
      <Button
        {...ACTIONS.nightStart}
        class="thumb-cluster__intro"
        data-testid="night-start"
        disabled={!model.can('roundIntro')}
        onclick={() => model.act('roundIntro', roundIntroArgs(model.plan, 1))}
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
