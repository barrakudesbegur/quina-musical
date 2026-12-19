<script lang="ts">
  // The top bar: the edition's name (the plan's title) or where the show is ("Quina 3", "Quina Especial", "Quina del
  // Desgraciat"), and Ajustos (D87): the player's cards, sounds, last year's card and "Esborrar dades" live in its drawer.
  // The special rounds show their short names, «Desgraciat» and «Especial», as in Premis's pager (the user, 5 Dec:
  // "there we can use the short name"); the full one stays the heading's text for screen readers, hidden to the eye.
  // Where the home's own big heading already names the moment (before the Game, a round's start) the title is
  // for screen readers only, and the round name's place says something useful instead (the user, 4 Dec): before the
  // Game the countdown to the plan's start (B5), and during a round's Intro that the presenters are speaking (B11).
  import type { PlayerApp } from '../model.svelte.ts';
  import { S } from '../strings.ts';
  import Countdown from './Countdown.svelte';
  import Icon from './Icon.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import { PLAYER_ICONS } from '../actions.ts';

  let { app }: { app: PlayerApp } = $props();
</script>

<header class="app-header">
  <h1 class="app-header__title">
    {#if app.scene === 'interval'}
      <span class="app-header__round">{S.interval}</span>
    {:else if app.scene === 'before' || app.scene === 'after' || app.focusRound === null}
      {app.plan?.title || S.appTitle}
    {:else}
      {@const round = { number: app.focusRound, kind: app.focusKind }}
      {@const full = S.roundName(round, app.plan)}
      {@const short = S.roundShort(round, app.plan)}
      <span class="app-header__round" data-kind={app.focusKind}>
        {#if short === full}{full}{:else}<span class="visually-hidden">{full}</span><span class="app-header__round-short" aria-hidden="true">{short}</span>{/if}
      </span>
    {/if}
  </h1>
  {#if app.scene === 'before' && app.nightStartMs !== null}
    <p class="app-header__note" data-kind="countdown">
      <Countdown atMs={app.nightStartMs} nowMs={app.cloudNow} label={S.startCountdown} doneLabel={S.startNow} />
    </p>
  {:else if app.intro}
    <p class="app-header__note" data-kind="presenters"><Icon name="presenters" />{S.introSpeaking}</p>
  {/if}
  <!-- On the your-song gold the cog sits on paper, as the corners do (§8 Y1). -->
  <IconButton {...PLAYER_ICONS.settings} color={app.yourSong ? 'snow' : undefined} class="app-header__menu" data-testid="open-settings" aria-haspopup="dialog" onclick={() => app.open({ kind: 'ajustos' })} />
</header>
