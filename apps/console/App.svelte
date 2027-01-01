<!--
  The console: the presenters' control page (the Consola-Joc and Consola-Comprovacio boards). Layout
  (console.css):
  - landscape: the header's three panels across the top; the scene's panels in a column on the left, the
    helpers' tabs filling the rest of it; the action cluster on the right. A round's Shuffle, and the wait for its
    first song after it, look exactly like the play screen that follows (the user's F60, 30 Nov): no panel of their own.
    In a break the column is «Ara sona», the Break's time and the next round's prizes, with no tabs (F50; the questions
    page's Q25, the user's (b): the Efectes pads are the cluster's); at a round's intro, «Ara sona» and its prizes, with
    no tabs either (F57, F58); at the doors, «Ara sona» and the doors panel (the start, round 1's
    prizes), with no tabs (the user, 4 Dec 2026; the remote still plays the effects); after the night, «Ara sona» and the
    goodbye with the winners, with no tabs either (the user, 17 Dec 2026). Ritme shows only on the round's
    screen, its Shuffle's included (the user, 4 Dec 2026: "the ritme panel is not needed when outside a round. remove it,
    and only show in round screen"); + and − still change the Pace anywhere. The playback opens the column on every
    screen (D196): «Ara sona», one panel (IntervalMusic while the breaks', Pausa's or the end's playlist plays, also at
    the doors; else NowPlaying, which names a throw song playing on its own; in play both, the ring being NowPlaying's),
    and in one line (NowLine) where the full panel has no room: over Cerca while its box has the focus, and at the top
    of the Check board and the pads (D199). In a Check, the Check board takes the whole body, and so do the claim pad
    and the finalists' pad (the Desgraciat's finale) while they're open;
  - portrait (a phone): the header, then one scrolling column, and the cluster fixed at the bottom.
  Under the header, the one console-wide alert (logic/status.ts consoleAlert). The last of them, no valid cards in play
  for the round (D335), is a button as a whole: it opens the menu at «Cartrons venuts».
  Everything shown comes from the engine through the ConsoleModel; the root carries data-theme, data-scene
  and data-status hooks for themes, data-wii while a Wii remote is connected (its badges show), and data-settling while
  a press of the default action would be ignored (it has just changed to another step: one press is one step).
  The Wii remote's controller is made here, once, and shared through context (context.ts › getWii). The keyboard's
  fallback (→ or PageDown: the default action, as the remote's A; logic/keys.ts) and the screen wake lock (the
  tablet mustn't dim mid-show; only where the browser allows it) are set up here too, and so is how each command was given
  (input-via.ts: a tap or a key, in its reqId for the activity log).
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { LIVE_UPDATE, reloadNow } from '../../packages/ui/client/live-update.ts';
  import { watchSiteUpdates } from '../../packages/ui/client/update-watch.ts';
  import { consoleHolds } from './logic/update-holds.ts';
  import { roundOnScreen, SPOTIFY_RECOVERING } from '@quina/protocol';
  import { setConsole, setConsoleSounds, setWii } from './context.ts';
  import { provideDs } from '../../packages/ui/components/providers.ts';
  import DsWii from './components/DsWii.svelte';
  import { CONSOLE_TOUCH } from './touch-rules.ts';
  import { ConsoleSounds } from './ui-sounds.ts';
  import { wireTouchSounds } from '../../packages/ui/sounds/delegate.ts';
  import { registerTouchSounds } from '../../packages/ui/sounds/touch.ts';
  import { ConsoleModel } from './model.svelte.ts';
  import { WiiController } from './wii/controller.svelte.ts';
  import { keyCommand } from './logic/keys.ts';
  import { autoPace, paceStep } from './logic/pace-panel.ts';
  import { sendDefault } from './logic/default-action.ts';
  import { nowPanels } from './logic/now-line.ts';
  import { hasTabs } from './logic/scene.ts';
  import { RecoveryNotice } from './logic/spotify-notice.ts';
  import { keepScreenOn } from '../../packages/ui/client/wake-lock.ts';
  import { guardPresses } from '../../packages/ui/client/press-guard.ts';
  import { trackInputVia } from './input-via.ts';
  import { S } from './strings.ts';
  import AfterPanel from './components/AfterPanel.svelte';
  import BeforePanel from './components/BeforePanel.svelte';
  import CelebrationPanel from './components/CelebrationPanel.svelte';
  import CheckPanel from './components/CheckPanel.svelte';
  import { createAttention, setAttention } from './attention.svelte.ts';
  import type { WarningTarget } from './logic/warnings.ts';
  import Header from './components/Header.svelte';
  import HelperTabs from './components/HelperTabs.svelte';
  import Icon from './components/Icon.svelte';
  import IntervalPanel from './components/IntervalPanel.svelte';
  import IntervalMusic from './components/IntervalMusic.svelte';
  import Menu from './components/Menu.svelte';
  import NextSong from './components/NextSong.svelte';
  import NowLine from './components/NowLine.svelte';
  import NowPlaying from './components/NowPlaying.svelte';
  import ClaimPad from './components/ClaimPad.svelte';
  import DisconnectedControls from './components/DisconnectedControls.svelte';
  import FinalePad from './components/FinalePad.svelte';
  import PacePanel from './components/PacePanel.svelte';
  import RoundPrizes from './components/RoundPrizes.svelte';
  import ThumbCluster from './components/ThumbCluster.svelte';
  import Toasts from './components/Toasts.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import Reference from './components/Reference.svelte';
  import Winners from './components/Winners.svelte';
  import SpotifyQueue from './components/SpotifyQueue.svelte';
  import NightScript from './components/NightScript.svelte';

  const model = setConsole(new ConsoleModel());
  // The generic components (packages/ui/components) draw the console's Wii keys.
  provideDs({ wii: DsWii });
  const wii = setWii(new WiiController(model));
  const attention = setAttention(createAttention());
  // First of the page's input listeners: a finger lifted over a control it didn't press presses nothing.
  onMount(() => guardPresses(window));
  // The tablet's touch sounds (U182): this device's taps only, never on the show laptop.
  const sounds = setConsoleSounds(new ConsoleSounds(() => model.uiSounds));
  onMount(() => {
    registerTouchSounds(sounds);
    const unwire = wireTouchSounds(document, CONSOLE_TOUCH);
    const stop = sounds.start();
    return () => {
      stop();
      unwire();
      registerTouchSounds(null);
    };
  });
  onMount(() => model.spotify.start(model.show.client, model.cloud.viaCloud));
  onMount(() => wii.start());
  onMount(() => keepScreenOn((held) => (model.address.awake = held)));
  onMount(() => model.show.demo ? undefined : model.address.start(model.show.client));
  // How each command was given (a tap or a key) rides in its reqId, for the activity log; the remote says 'wii' itself.
  onMount(() => {
    const input = trackInputVia(window);
    const client = model.show.client;
    client.inputVia = input.current;
    return () => {
      client.inputVia = null;
      input.stop();
    };
  });
  // A console the cloud serves moves to a newer build by itself, never mid-Check (logic/update-holds.ts); it looks again
  // when its socket comes back (a deploy drops it). The laptop's relay pages aren't stamped: they update with the Mac app.
  onMount(() => {
    const updates = watchSiteUpdates({ page: 'console', safe: (activity) => reloadNow(consoleHolds(model.updateMoment()), activity, LIVE_UPDATE.quietMs) });
    if (!updates) return;
    const client = model.show.client;
    let connected = client.connected;
    return client.onChange(() => {
      if (client.connected && !connected) updates.check();
      connected = client.connected;
    });
  });

  function onKey(e: KeyboardEvent): void {
    // WebKit can forward the same Escape to the enclosing dialog.
    if (e.key === 'Escape' && !e.isComposing && 'showPopover' in HTMLElement.prototype) {
      const flyout = document.querySelector<HTMLElement>('.control-hint:popover-open, .flyout:popover-open');
      if (flyout) {
        e.preventDefault();
        flyout.hidePopover();
        return;
      }
    }
    if (model.stale) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    const command = keyCommand({
      key: e.key,
      repeat: e.repeat,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
      targetTag: target && target !== document.body ? target.tagName.toLowerCase() : null,
      targetEditable: target?.isContentEditable ?? false,
      dialogOpen: document.querySelector('dialog[open]') !== null,
    });
    if (command === null) return;
    e.preventDefault();
    if (command === 'default') {
      if (model.defaultSettled()) sendDefault(model.act, model.keyDefaultAction);
    }
    // + and −: «Ritme»'s ‹ and › (Q35; the slider's next stop or sub-step), in any scene, the panel on screen or not.
    else if (model.can('setPace') && snap) {
      const to = paceStep(snap.pace, autoPace(snap.pace, snap.schedule, snap.round.kind), command === 'paceSlower' ? -1 : 1);
      if (to !== null) model.act('setPace', { pace: to });
    }
  }
  const snap = $derived(model.show.state);
  const flow = $derived(model.show.flow);
  const alert = $derived(model.stale && !model.showAbsent ? 'disconnected' : model.alert === 'noCards' && attention.sold.muted ? null : model.alert);
  const panels = $derived(snap ? nowPanels(snap, flow.scene) : null);
  const board = $derived(model.pad ? 'pad' : model.finalePad ? 'finalePad' : snap !== null && flow.scene === 'check' ? 'check' : 'play');
  const openPad = () => model.openPad();
  let menuOpen = $state(false);
  const spotifyProblem = $derived.by(() => {
    const problem = model.spotify.error || model.spotify.view?.problem;
    return problem === SPOTIFY_RECOVERING ? '' : problem;
  });
  $effect(() => {
    const problem = spotifyProblem;
    if (problem) untrack(() => { if (!menuOpen) model.toast('error', problem); });
  });
  const spotifyRecovery = new RecoveryNotice();
  $effect(() => {
    if (spotifyRecovery.due(model.spotify.view)) untrack(() => { if (!menuOpen) model.toast('info', SPOTIFY_RECOVERING); });
  });
  let destination = $state<WarningTarget | null>(null);
  const warning = $derived(alert === 'noCards' ? attention.pending.find(item => item.target === 'entered') :
    !alert && model.online ? attention.active : null);
  let reference = $state('');
  let winnersOpen = $state(false);
  const darkSystem = new MediaQuery('prefers-color-scheme: dark');
  const theme = $derived(model.theme === 'auto' ? (darkSystem.current ? 'dark' : 'light') : model.theme);
  $effect(() => {
    if (wii.justConnected) {
      wii.justConnected = false;
      reference = 'wii';
    }
  });
  let scriptOpen = $state(false);
  let winnerRound = $state<number | null>(null);
  function openScript(): void {
    winnerRound = null;
    scriptOpen = true;
  }
  function openWarning(target: WarningTarget) {
    destination = target;
    menuOpen = true;
  }

  // A rejection of one of this console's commands becomes a toast (untracked: toasting writes state).
  $effect(() => {
    const rejection = model.show.lastRejection;
    if (rejection) untrack(() => model.rejected(rejection));
  });
  // One press is one step: each change of the default action's step starts its wait here (logic/default-action.ts
  // DefaultSettle), as it reaches this console (untracked: noting writes state).
  $effect(() => {
    const step = model.defaultStep;
    untrack(() => model.noteDefault(step));
  });
  // Q33: this console's open pad goes to the engine as it opens, changes and closes, and again while it stays open, so
  // every console greys «Següent» (untracked: sending writes state).
  $effect(() => {
    const own = model.padHere;
    const shown = model.show.state?.padOpen ?? null;
    const nowMs = model.show.now;
    untrack(() => model.syncPadOpen(own, shown, nowMs));
  });
</script>

<svelte:window onkeydown={onKey} />

<div
  class="console"
  data-density="console"
  data-theme={theme}
  data-ground={theme === 'dark' ? 'night' : 'paper'}
  data-scene={flow.scene}
  data-board={board}
  data-status={snap?.status ?? 'none'}
  data-online={model.online}
  data-stale={model.stale || undefined}
  data-paused={flow.pause !== null || undefined}
  data-alert={alert ?? undefined}
  data-wii={wii.badges || undefined}
  data-settling={model.defaultSettling}
>
  <div class="console__top">
    <Header {menuOpen} onscript={openScript} onprize={() => (winnersOpen = true)} onmenu={() => (menuOpen = true)} />
    {#if warning}
      {@const item = warning}
      <button type="button" class="alert-banner alert-banner--action" data-state={alert ?? item.target}
        data-level={item.level} aria-haspopup="dialog" onclick={() => openWarning(item.target)}>
        <Icon name="alert" />
        <span class="alert-banner__text">{alert === 'noCards' ? S.alerts.noCards : item.detail}</span>
        <span class="alert-banner__fix">{item.action}<Icon name="chevron" /></span>
      </button>
    {:else if alert === 'disconnected' && model.address.lost}
      <!-- D684: the https address may be what's missing, not the laptop. -->
      <button type="button" class="alert-banner alert-banner--action" data-state="disconnected" data-level="urgent" onclick={() => model.address.toPlain()}>
        <Icon name="alert" />
        <span class="alert-banner__text" role="alert">{S.address.lost}</span>
        <span class="alert-banner__fix">{S.address.toPlain}<Icon name="chevron" /></span>
      </button>
    {:else if !alert && model.address.secure && (flow.scene === 'before' || flow.scene === 'interval' || flow.scene === 'after' || flow.pause !== null)}
      <!-- D684: only when no song waits for a finger: the doors, a Break, Pausa. In a round it's in the menu. -->
      <button type="button" class="alert-banner alert-banner--action" data-state="secure" data-level="warning" onclick={() => model.toSecure()}>
        <Icon name="alert" />
        <span class="alert-banner__text">{S.address.sleeps}</span>
        <span class="alert-banner__fix">{S.address.toSecure}<Icon name="chevron" /></span>
      </button>
    {:else if alert}
      <!-- D366: a song that didn't load is named (PRIVATE: the consoles only), but not to presenters who hid the next one:
           it still is. -->
      {@const failed = alert === 'loadFailed' && !model.nextHidden ? snap?.musicAlert?.song?.title : null}
      <p class="alert-banner" data-state={alert}>
        {#if alert !== 'waiting'}<Icon name={alert === 'disconnected' ? 'disconnected' : 'alert'} />{/if}
        <span class="alert-banner__text" role={alert === 'waiting' ? 'status' : 'alert'}>{S.alerts[alert]}{failed ? ` · «${failed}»` : ''}</span>
        {#if model.stale && snap}
          <!-- Keep the ticking age outside the announcement. -->
          <span class="alert-banner__age">{S.offline.age(model.show.now - snap.atMs)}</span>
        {/if}
      </p>
    {/if}
  </div>

  {#if board !== 'play'}
    <main class="console__board" inert={model.stale}>
      {#if board === 'pad'}<ClaimPad />
      {:else if board === 'finalePad'}<FinalePad />
      {:else}<CheckPanel onclaim={openPad} />{/if}
    </main>
  {:else}
    <main class="console__main" data-scene={flow.scene}>
      {#if panels?.music || flow.celebration}<IntervalMusic />{:else if panels?.song}<NowPlaying />{/if}
      {#if !snap}
        <p class="console__waiting">{S.alerts.waiting}</p>
      {:else if flow.scene === 'before'}
        <BeforePanel />
      {:else if flow.scene === 'roundStart' && flow.intro}
        <!-- A round's intro: its prizes to announce (F57). -->
        <RoundPrizes round={flow.intro.round} kind={flow.intro.kind} />
      {:else if flow.scene === 'play' || flow.scene === 'roundStart'}
        <!-- The Shuffle and the wait for the first song look like the play screen after them (the user's F60). -->
        <NextSong><PacePanel /></NextSong>
      {:else if flow.scene === 'celebration'}
        {#if flow.celebration?.kind === 'line'}<NextSong><CelebrationPanel /></NextSong>{:else}<CelebrationPanel />{/if}
      {:else if flow.scene === 'interval'}
        <!-- The Break: its time and the prizes of the round after it (F50, F53; F73: the round the header names). -->
        {@const after = roundOnScreen(snap, model.plan)}
        <IntervalPanel />
        {#if after}<RoundPrizes round={after.number} kind={after.kind} />{/if}
      {:else if flow.scene === 'after'}
        <AfterPanel />
      {/if}
      {#if snap}
        <NowLine />
        <!-- No tabs at the doors (the user, 4 Dec 2026: "Before starting the night, remove the tabs panel"), at a round's
             intro (F58), in a break (Q25) nor after the night (the user, 17 Dec 2026: "at the end, on the console, the
             bottom tabs panel should not show"): the doors panel, the prizes or the winners take the column. -->
        {#if hasTabs(flow)}
          <HelperTabs />
        {/if}
      {/if}
    </main>

    <ThumbCluster onclaim={openPad} onscript={openScript} />
  {/if}

  {#if model.stale}
    <DisconnectedControls />
  {/if}

  <Menu bind:open={menuOpen} bind:destination bind:reference />
  <Winners bind:open={winnersOpen} onprizes={round => { winnerRound = round; scriptOpen = true; }} />
  {#if reference}<Reference bind:which={reference} />{/if}
  <NightScript bind:open={scriptOpen} {winnerRound} />
  {#if model.spotify.view}<SpotifyQueue />{/if}
  <Toasts />
</div>
