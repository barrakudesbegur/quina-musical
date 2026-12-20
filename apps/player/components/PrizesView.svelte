<script lang="ts">
  // The Premis drawer's content (D244, answering U30; board Mobil-Premis-D244; components-v2.md § 11.11): one round at
  // a time. P1's round selector stays at the top (‹ Quina 3 ARA ›: the round's name and mark, «Ara» on the round being
  // played, a lock while its prizes are secret; no tag on the round coming: the user, 5 Dec 2026, "when it is the next
  // round, remove the pill that says seguent, it is unnecessary"). The special rounds are named by their kind alone
  // («Desgraciat», «Especial»: roundPagerTitle), so every name there is about as long; screen readers hear the full
  // name (roundTitle). Under it, P2's page: the Line's and the
  // Quina's bundles (the Desgraciat round's one), or, on a locked round, «Premis sorpresa» and the night's sponsors as
  // big logos (the user: larger, and the drawer scrolls). It opens on the round Horari asked for, else the round in
  // focus. A step turns the page towards the arrow pressed (ANIMATIONS.md `prizes-step`).
  import { tick } from 'svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import TitleRule from '../../../packages/ui/components/TitleRule.svelte';
  import SponsorList from '../../../packages/ui/components/SponsorList.svelte';
  import PlayerSponsors from './PlayerSponsors.svelte';
  import StickerIcon from '../../../packages/ui/icons/StickerIcon.svelte';
  import { roundPagerTitle } from '../../../packages/ui/plan.ts';
  import { PLAYER_ICONS } from '../actions.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { prizesStartRound, stepRound } from '../logic/prizes.ts';
  import { prizeRounds, roundNameOf } from '../logic/view.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';
  import PrizeBundle from './PrizeBundle.svelte';
  import RoundMark from '../../../packages/ui/components/RoundMark.svelte';
  import './prizes.css';

  let { app, round: asked }: { app: PlayerApp; round?: number | undefined } = $props();
  const rounds = $derived(prizeRounds(app.plan, app.state, app.data.cards.map((c) => c.id)));
  /** The round the player stepped to; until then the drawer follows the round asked for or in focus. */
  let picked: number | null = $state(null);
  const shown = $derived(picked !== null && rounds.some((r) => r.number === picked) ? picked : prizesStartRound(rounds, asked, app.focusRound));
  const page = $derived(rounds.find((r) => r.number === shown) ?? null);
  const prev = $derived(shown === null ? null : stepRound(rounds, shown, -1));
  const next = $derived(shown === null ? null : stepRound(rounds, shown, 1));
  const nameOf = (n: number | null): string | null => (n === null ? null : roundNameOf(n, app.state, app.plan));
  const sponsors = $derived((app.plan?.sponsors ?? []).map((s) => ({ name: s.name, logo: s.logo })));
  const looping = $derived(!!page?.lockedUntil && sponsors.length > 0 && !app.reducedMotion);
  /** The side the last step came from (prizes-step); none when the page changes by itself or on opening. */
  let from: 'left' | 'right' | null = $state(null);
  let root: HTMLElement | undefined = $state();
  let sponsorsBox: HTMLElement | undefined = $state();

  async function step(by: -1 | 1): Promise<void> {
    if (shown === null) return;
    const to = stepRound(rounds, shown, by);
    if (to === null) return;
    const kept = sponsorsBox;
    from = by < 0 ? 'left' : 'right';
    picked = to;
    // The new page starts at its top, the selector still stuck above it.
    root?.closest('.sheet__body')?.scrollTo({ top: 0 });
    // The sponsors' list stayed (a locked round after a locked round): it turns with the new page, its step played again.
    await tick();
    if (kept && kept === sponsorsBox) {
      for (const turn of kept.getAnimations()) {
        turn.currentTime = 0;
        turn.play();
      }
    }
  }
</script>

<section class="prizes" bind:this={root} data-loop={looping || undefined}>
  {#if !page}
    <p class="prizes__empty">{S.noPlan}</p>
  {:else}
    <nav class="prizes__pager" aria-label={S.prizesRounds}>
      <IconButton {...PLAYER_ICONS.prizesPrev} label={S.prizesPrev(nameOf(prev))} disabled={prev === null} onclick={() => void step(-1)} />
      <p class="prizes__round" aria-live="polite" data-kind={page.kind}>
        <RoundMark kind={page.kind} />
        <span class="prizes__name" aria-hidden="true">{roundPagerTitle(page, app.plan)}</span><span class="visually-hidden">{nameOf(page.number)}</span>
        {#if page.state === 'current'}
          <Chip class="prizes__tag" label={S.roundState.current} color="orange" variant="solid" size="s" />
        {/if}
        <!-- Its prizes still secret: the lock, beside its tag (an all-secret plan's round being played has both). -->
        {#if page.lockedUntil}
          <span class="prizes__lock"><Icon name="lock" /><span class="visually-hidden">{S.prizesSecretName}</span></span>
        {/if}
      </p>
      <IconButton {...PLAYER_ICONS.prizesNext} label={S.prizesNext(nameOf(next))} disabled={next === null} onclick={() => void step(1)} />
    </nav>
    {#key page.number}
      <div class="prizes__page" data-anim="prizes-step" data-from={from ?? undefined} data-locked={page.lockedUntil ? 'true' : undefined}>
        {#if page.lockedUntil}
          <div class="prizes__surprise">
            <span class="prizes__gift" aria-hidden="true"><StickerIcon name="gift" /><span class="prizes__question">?</span></span>
            <h3 class="prizes__surprise-title">{S.prizesSurprise}</h3>
            <p class="prizes__surprise-note">{S.prizesSurpriseNote(page.lockedUntil, roundNameOf(page.number, app.state, app.plan))}</p>
            <!-- A round one of the phone's cards won before its prizes were revealed (an all-secret plan) still says so. -->
            {#each page.lines.filter((l) => l.won && l.ownCardIds.length > 0) as line (line.kind)}
              <PrizeBundle {line} mine={app.data.cards} locked />
            {/each}
          </div>
        {:else}
          {#each page.lines as line (line.kind)}
            <PrizeBundle {line} mine={app.data.cards} />
          {/each}
          {#if page.financialSponsors.length}
            <div class="prizes__sponsors">
              <TitleRule class="prizes__sponsors-title" label={S.prizesSupport} />
              <SponsorList layout="named" sponsors={page.financialSponsors} label={S.prizesSupport} />
            </div>
          {/if}
        {/if}
      </div>
    {/key}
    <!-- The night's sponsors under every locked round: one list, kept from a locked round to the next (laying 77
         stickers out again was most of a step's work), turning with the page. -->
    {#if page.lockedUntil && sponsors.length}
      <div class="prizes__sponsors" data-anim="prizes-step" data-from={from ?? undefined} bind:this={sponsorsBox}>
        <TitleRule class="prizes__sponsors-title" label={S.prizesSponsors} />
        <!-- The looping wall scrolls natively in both directions. A downward flick here must never drag the drawer. -->
        <div class="prizes__wall" data-own-gesture={looping || undefined}>
          <PlayerSponsors {sponsors} label={S.prizesSponsors} reduced={app.reducedMotion} covered={app.drawers.at(-1)?.kind !== 'info'} fullscreen />
        </div>
      </div>
    {/if}
  {/if}
</section>
