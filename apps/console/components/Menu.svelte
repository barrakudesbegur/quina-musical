<!--
  The rarely used things, in a sheet from the right (the Consola-Menu board): a title with this device and the
  round, then cards in three columns (two, then one, on narrower screens):
  - this device (label, theme), the connections, the Wii remote (its status, Connectar, and the Comandament
    dialog), a QR to open the console on another phone;
  - the night (its expected end with the header's Drift chip, and «Guió de la nit», the presenters' running script:
    NightScript), the game (the
    technical pause, which is the Pausa, the phones' «LÍNIA!»/«QUINA!» announce (D289), a Phase override), the tools (a Line
    confirmed without a Check);
  - the Game's Winners, plan B resume, and the Plan B cheat sheet (the laptop's keys) behind a disclosure; last,
    «Proves» (TestsPanel), only while the relay runs with `--test`. The night's setup checklist is the Mac app's
    (Comprovacions › Preparació, F1).
  The remote's card also has the shake gesture's switch (D144, D148; the Consola-Menu board). The night's card is
  followed by «Cartrons venuts» (CardsAdd, D234: «Afegeix» the sold cards, «Treu» one entered by mistake) and «Avís als
  mòbils» (PhonesNotice: the «Avís» every phone shows, the user's 5 Dec 2026, as Admin's banner). Under the
  three columns, across them: «Sons automàtics» (AutoSounds, D237; the «Última volta» switch lives there
  now), «Prova de so» (SoundTest, D229) and the volume sliders (VolumeSliders; D139).
  Panic and "Acabar la nit" sit apart at the bottom, in a danger zone under a hazard stripe.
  The design system's Sheet (packages/ui/components, C3) from the right edge (origin side-right, hook menu-sheet): ✕
  «Tanca», Esc and a tap on the dimmed console outside it close it (light dismiss, the user's call of 28 Nov; the Wii
  dialog still doesn't, U188); it slides back out as it closes.
  `spotCards` (D335): the «Cap cartró en joc» banner opened it for «Cartrons venuts», which comes into view and rings
  (CardsAdd's `spot`, ANIMATIONS.md › cards-spot); it goes back to false as the menu closes.
-->
<script lang="ts">
  import SpotifyMenu from './SpotifyMenu.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import { PHASE_NAMES, roundOnScreen, type PhaseName } from '@quina/protocol';
  import { untrack } from 'svelte';
  import { formatClock } from '../../../packages/rules/time.ts';
  import { CONSOLE, type Theme } from '../config.ts';
  import { getConsole, getWii } from '../context.ts';
  import { normalizeLabel } from '../logic/device.ts';
  import { LINK_NAMES, nightDriftChip, linksOf } from '../logic/status.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';
  import LanQr from './LanQr.svelte';
  import { ACTIONS, MINI } from '../actions.ts';
  import LongPressButton from '../../../packages/ui/components/LongPressButton.svelte';
  import ResumePanel from './ResumePanel.svelte';
  import TestsPanel from './TestsPanel.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import VolumeSliders from './VolumeSliders.svelte';
  import AutoSounds from './AutoSounds.svelte';
  import CardsAdd from './CardsAdd.svelte';
  import PhonesNotice from './PhonesNotice.svelte';
  import SoundTest from './SoundTest.svelte';
  import { autoSoundsNow } from '../logic/auto-sounds.ts';
  import CelebrationMusic from './CelebrationMusic.svelte';
  import { announceWinsArgs, announceWinsNow } from '../logic/announce-wins.ts';
  import { getConsoleSounds } from '../context.ts';
  import { touchPress, touchRelease } from '../../../packages/ui/sounds/touch.ts';
  import Sheet from '../../../packages/ui/components/Sheet.svelte';
  import WinnersList from './WinnersList.svelte';

  /** `onwii`, `onscript`: open the Comandament dialog or «Guió de la nit» (the menu closes). `spotCards`: opened for «Cartrons venuts» (D335). */
  let { open = $bindable(false), spotCards = $bindable(false), onwii, onscript }: { open: boolean; spotCards?: boolean; onwii: () => void; onscript: () => void } = $props();

  const model = getConsole();
  const wii = getWii();
  const sounds = getConsoleSounds();
  const uid = $props.id();
  let labelDraft = $state('');
  let planBOpen = $state(false);
  const snap = $derived(model.show.state);
  const flow = $derived(model.show.flow);
  /** The header's night Drift chip, the same one (logic/status.ts nightDriftChip). */
  const drift = $derived(snap ? nightDriftChip(snap.schedule) : null);
  const links = $derived(linksOf(model.show.connected, model.show.showOnline, wii.linkStatus, model.cloud));
  const THEMES: readonly Theme[] = ['light', 'dark'];
  // The round the header names (F73: in a Break the round after; none at the doors or after the night).
  const onScreen = $derived(snap ? roundOnScreen(snap, model.plan) : null);
  const subtitle = $derived(S.menu.subtitle(model.label, onScreen ? S.round(onScreen, model.plan) : null));

  // Opening: fresh fields, and `menu-sheet`'s sound (☰ played its press, its release gives way to this).
  let shown = false;
  $effect(() => {
    if (open === shown) return;
    shown = open;
    if (!open) {
      untrack(() => (spotCards = false));
      return;
    }
    untrack(() => {
      labelDraft = model.label ?? '';
      planBOpen = false;
    });
    touchRelease('drawerOpen');
  });

  // The label saves as it's typed (F12): a moment after the last key, at once on Enter or when the field is left.
  let labelTimer: ReturnType<typeof setTimeout> | undefined;
  function typeLabel(): void {
    clearTimeout(labelTimer);
    labelTimer = setTimeout(saveLabel, CONSOLE.autosave.textMs);
  }
  function saveLabel(): void {
    clearTimeout(labelTimer);
    if (normalizeLabel(labelDraft, CONSOLE.labelMaxLength) !== model.label) model.setLabel(labelDraft);
  }
  function submitLabel(e: SubmitEvent): void {
    e.preventDefault();
    saveLabel();
  }

  const setPhase = (phaseOverride: PhaseName | null) => model.act('setGame', { phaseOverride });
</script>

<Sheet
  bind:open
  class="menu-sheet"
  title={S.menu.title}
  {subtitle}
  origin="side-right"
  dismiss="any"
  closeLabel={S.menu.close}
  closeText
  closeSound={null}
  onclose={() => touchPress('drawerClose')}
>
    <div class="menu-sheet__column">
      <section class="menu-group" aria-labelledby="{uid}-device">
        <h3 class="menu-group__title" id="{uid}-device"><Icon name="device" />{S.menu.device}</h3>
        <form class="menu-group__row" onsubmit={submitLabel}>
          <TextField class="menu-group__name" label={S.menu.labelField} maxlength={CONSOLE.labelMaxLength} autocomplete="off" enterkeyhint="done" bind:value={labelDraft} oninput={typeLabel} onblur={saveLabel} />
        </form>
        <SegmentedControl size="s" label={S.menu.labelField} options={CONSOLE.labelPresets.map((preset) => ({ id: preset, label: preset }))} value={model.label} onchange={(preset) => ((labelDraft = preset), model.setLabel(preset))} />
        <p class="note">{S.menu.labelNote}</p>
        <SegmentedControl size="s" label={S.menu.theme} options={THEMES.map((theme) => ({ id: theme, label: S.menu.themes[theme], icon: theme === 'light' ? 'sun' : 'moon' }))} value={model.theme} onchange={(theme) => model.setTheme(theme)} />
      </section>

      <section class="menu-group" aria-labelledby="{uid}-links">
        <h3 class="menu-group__title" id="{uid}-links"><Icon name="wifi" />{S.links.title}</h3>
        <dl class="link-list">
          {#each LINK_NAMES as name (name)}
            <div class="link-list__item" data-state={links[name]}><dt>{S.links.names[name]}</dt><dd>{S.links.states[links[name]]}</dd></div>
          {/each}
        </dl>
      </section>

      {#if open && model.spotify.view?.connected}<SpotifyMenu />{/if}
      <section class="menu-group menu-wii" data-state={wii.status} aria-labelledby="{uid}-wii">
        <h3 class="menu-group__title" id="{uid}-wii"><Icon name="remote" />{S.wii.title}</h3>
        <p class="menu-wii__row">
          <span class="wii-status" data-state={wii.status}>{S.wii.status[wii.status]}</span>
          {#if wii.status === 'disconnected' || wii.status === 'lost'}
            <MiniButton {...MINI.wiiConnect} onclick={() => void wii.connect()} />
          {/if}
          <MiniButton {...MINI.wiiOpen} onclick={onwii} />
        </p>
        <p class="note">{S.menu.wiiNote}</p>
        <Switch label={S.wii.shake} note={`${S.wii.shakeNote}. ${S.wii.shakeDefault}`} checked={wii.shake} disabled={!wii.canSetShake} onchange={(on) => wii.setShake(on)} />
      </section>

      <section class="menu-group" aria-labelledby="{uid}-lan">
        <h3 class="menu-group__title menu-group__title--plain" id="{uid}-lan">{S.menu.lan}</h3>
        {#if open}<LanQr />{/if}
      </section>
    </div>

    <div class="menu-sheet__column">
      <section class="menu-group" aria-labelledby="{uid}-night">
        <h3 class="menu-group__title" id="{uid}-night"><Icon name="moon" />{S.menu.night}</h3>
        {#if snap}
          <p class="menu-end">
            <span class="menu-end__text">
              <span class="menu-end__label">{S.menu.gameEnd}</span>
              <span class="menu-end__clock">{formatClock(snap.schedule.gameEndMs)}</span>
            </span>
            {#if drift}<span class="menu-end__drift" data-tone={drift.tone}>{drift.text}</span>{/if}
          </p>
        {/if}
        <p class="menu-script"><MiniButton {...MINI.scriptOpen} data-testid="script-open" onclick={onscript} /></p>
        <p class="note">{S.menu.scriptNote}</p>
      </section>

      {#if snap}
        <CardsAdd
          inPlay={snap.cards.inPlay}
          count={snap.cards.inPlayCount}
          rules={{ known: model.padRules.known, max: CONSOLE.cardMax }}
          disabled={!model.can('addCardsInPlay')}
          removeDisabled={!model.can('removeCardsInPlay')}
          outcome={model.cardsAddOutcome}
          onadd={(ranges) => model.addCards(ranges)}
          onremove={(ranges) => model.removeCards(ranges)}
          spot={open && spotCards}
        />
      {/if}

      <!-- The phones' «Avís» (the user, 5 Dec 2026): the cloud keeps it, so it can change with no show page on. -->
      {#if open}<PhonesNotice now={model.notice} sent={model.noticeSent} status={model.noticeStatus} onsend={(text) => model.sendNotice(text)} />{/if}

      {#if snap}
        <section class="menu-group" aria-labelledby="{uid}-music">
          <h3 class="menu-group__title" id="{uid}-music"><Icon name="music" />{S.celebration.music}</h3>
          {#each ['line', 'bingo'] as kind (kind)}
            <span class="menu-group__field">{kind === 'line' ? 'Línia' : 'Quina'}</span>
            <CelebrationMusic kind={kind === 'line' ? 'line' : 'bingo'} menu />
          {/each}
        </section>
        <section class="menu-group" aria-labelledby="{uid}-game">
          <h3 class="menu-group__title" id="{uid}-game"><Icon name="gauge" />{S.menu.game}</h3>
          <Switch label={S.menu.pause} note={S.menu.pauseNote} checked={flow.pause !== null} disabled={!model.can('pause')} onchange={(on) => model.act('pause', { on })} />
          <Switch label="Parlem automàtic" note="Abaixar la música al cap de 2,5 s entre cançons de la comprovació." checked={snap.game.checkTalkAuto !== false} disabled={!model.can('setGame')} onchange={(checkTalkAuto) => model.act('setGame', { checkTalkAuto })} />
          <Switch label={S.menu.announceWins} note={S.menu.announceWinsNote} checked={announceWinsNow(snap.game)} disabled={!model.can('setGame')} data-testid="announce-wins" onchange={(on) => model.act('setGame', announceWinsArgs(on))} />
          <Switch label={S.menu.safetyNet} note={S.menu.safetyNetNote} checked={snap.game.safetyNet !== false} disabled={!model.can('setGame')} data-testid="safety-net" onchange={(safetyNet) => model.act('setGame', { safetyNet })} />
          <span class="menu-group__field" id="{uid}-phase">{S.menu.phase}</span>
          <div class="choice-group" role="group" aria-labelledby="{uid}-phase">
            <MiniButton size="s" label={S.menu.phaseAuto} pressed={snap.game.phaseOverride === null} disabled={!model.can('setGame')} onclick={() => setPhase(null)} />
            {#each PHASE_NAMES as phase (phase)}
              <MiniButton size="s" label={S.phase[phase]} pressed={snap.game.phaseOverride === phase} disabled={!model.can('setGame')} onclick={() => setPhase(phase)} />
            {/each}
          </div>
        </section>

        <section class="menu-group" aria-labelledby="{uid}-tools">
          <h3 class="menu-group__title" id="{uid}-tools"><Icon name="check" />{S.menu.tools}</h3>
          <LongPressButton {...ACTIONS.confirmLine} disabled={snap.round.lineConfirmed || !model.can('confirmLine')} onconfirm={() => model.act('confirmLine')} />
        </section>
      {/if}
    </div>

    <div class="menu-sheet__column">
      <section class="menu-group" aria-labelledby="{uid}-winners">
        <h3 class="menu-group__title" id="{uid}-winners"><Icon name="fanfare" />{S.menu.winners}</h3>
        {#if open}<WinnersList />{/if}
      </section>

      {#if open}<ResumePanel />{/if}

      <section class="menu-group menu-group--disclosure">
        <button type="button" class="menu-plan-b" aria-expanded={planBOpen} aria-controls="{uid}-plan-b" onclick={() => (planBOpen = !planBOpen)}>
          <Icon name="keyboard" />
          <span class="menu-plan-b__text">
            <span class="menu-plan-b__title">{S.menu.planB}</span>
            <span class="menu-plan-b__note">{S.menu.planBNote}</span>
          </span>
          <Icon name="chevron" />
        </button>
        <div class="menu-plan-b__body" id="{uid}-plan-b" hidden={!planBOpen}>
          <h4 class="menu-group__field">{S.cheatSheet.keys}</h4>
          <dl class="key-list">
            {#each S.showKeys as k (k.keys)}
              <div class="key-list__item"><dt><kbd>{k.keys}</kbd></dt><dd>{k.action}</dd></div>
            {/each}
          </dl>
        </div>
      </section>

      {#if open && model.testMode}<TestsPanel onjump={() => (open = false)} />{/if}
    </div>

    <section class="menu-group menu-ui-sounds" aria-label={S.menu.uiSounds}>
      <Switch
        label={S.menu.uiSounds}
        note={sounds.showLaptop ? S.menu.uiSoundsLaptop : S.menu.uiSoundsNote}
        checked={model.uiSounds && !sounds.showLaptop}
        disabled={sounds.showLaptop}
        onchange={(on) => model.setUiSounds(on)}
      />
    </section>
    {#if snap}
      <AutoSounds values={autoSoundsNow(snap.game)} disabled={!model.can('setAutoSound')} onchange={(key, on) => model.act('setAutoSound', { key, on })} />
      <SoundTest
        kind={snap.soundTest?.kind ?? null}
        enabled={model.can('soundTest')}
        volumes={snap.game.volumes}
        volumesEnabled={model.can('setVolume')}
        autoSounds={autoSoundsNow(snap.game)}
        onkind={(kind) => model.act('soundTest', { kind })}
        onvolume={(key, percent) => model.act('setVolume', { key, percent })}
      />
      <VolumeSliders />
    {/if}

  {#snippet footer()}
    <section class="menu-danger" aria-label={S.menu.danger}>
      <LongPressButton {...ACTIONS.panic} disabled={!model.can('panic')} onconfirm={() => model.act('panic')} />
      <span class="menu-danger__end">
        <LongPressButton {...ACTIONS.endNight} disabled={flow.scene === 'after' || !model.can('endGame')} onconfirm={() => model.act('endGame')} />
      </span>
    </section>
  {/snippet}
</Sheet>
