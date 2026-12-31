<script lang="ts">
  import { legacyVolumeRatio, unityVolumes } from '@quina/protocol';
  import type { WarningTarget } from '../logic/warnings.ts';
  import { getAttention } from '../attention.svelte.ts';
  import Reminder from './Reminder.svelte';
  import SectionTitle from './SectionTitle.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  const themes = [
    { id: 'auto', label: 'Auto', icon: 'cycle' },
    { id: 'light', label: 'Clar', icon: 'sun' },
    { id: 'dark', label: 'Fosc', icon: 'moon' },
  ] as const;
  import { innerWidth as screenWidth } from 'svelte/reactivity/window';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import Hold from '../../../packages/ui/components/LongPressButton.svelte';
  import { S } from '../strings.ts';
  import { onMount, tick } from 'svelte';
  import { VOLUME_GROUPS } from '../logic/volumes.ts';
  import { SOUND_TEST_ORDER } from '../logic/sound-test.ts';
  import { AUTO_SOUND_ORDER, autoSoundsNow } from '../logic/auto-sounds.ts';

  import { getConsole, getConsoleSounds, getWii } from '../context.ts';
  import { CONSOLE } from '../config.ts';
  import { linksOf, phonesCount } from '../logic/status.ts';
  import type { VolumeKey } from '@quina/protocol';
  import type { IconName } from '../../../packages/ui/components/types.ts';
  import CardsAdd from './CardsAdd.svelte';
  import PhonesNotice from './PhonesNotice.svelte';
  import VolumeSlider from './VolumeSlider.svelte';
  import SpotifyVolume from './SpotifyVolume.svelte';
  import SoundCheck from './SoundCheck.svelte';
  import TestsPanel from './TestsPanel.svelte';
  import RemoteStatus from './RemoteStatus.svelte';
  import FxPicker from './FxPicker.svelte';
  import DeviceName from './DeviceName.svelte';
  import MusicChoice from './MusicChoice.svelte';

  let { destination, close, reference = $bindable('') }: { destination: WarningTarget | null; close: () => void; reference: string } = $props();
  const model = getConsole(),
    touchSounds = getConsoleSounds(),
    wii = getWii(),
    player = model.spotify;
  const snap = $derived(model.show.state);
  const status = $derived(player.view);
  const attention = getAttention();
  const local = $derived(status?.phase === 'local' && !player.switching);
  const mixer = $derived(snap?.game.volumes);
  const legacyMixer = $derived(!!mixer && mixer.scale !== 'unity' && !model.show.demo);
  const levels = $derived(legacyMixer && mixer ? unityVolumes(mixer) : mixer);
  const step = $derived(model.online ? snap?.soundTest?.kind : undefined);

  const auto = $derived(autoSoundsNow(snap?.game));
  const links = $derived(linksOf(model.show.connected, model.show.showOnline, wii.linkStatus, model.cloud));
  const phones = $derived(phonesCount(model.show.connected, model.cloud));
  const connections = ['relay', 'show', 'cloud', 'feed'] as const;
  const code = $derived(snap?.resume?.text ?? model.savedResume);
  const phone = $derived((screenWidth.current ?? 1024) < 700);
  const layout = $derived(phone ? 'P' : 'A');
  const cols = $derived((screenWidth.current ?? 1024) >= 1240 ? 4 : (screenWidth.current ?? 1024) >= 945 ? 3 : 2);
  const song = VOLUME_GROUPS[1].keys,
    ambient = VOLUME_GROUPS[2].keys,
    moments = VOLUME_GROUPS[3].keys,
    fx = VOLUME_GROUPS[4].keys;
  const main: VolumeKey[] = ['master', ...song];
  const autoLabels = {
    drumTicks: 'Tics del bombo',
    djFx: 'Efectes de DJ',
    finalLap: 'Última volta',
    winFanfare: 'Fanfàrria de victòria',
    failFanfare: 'Fanfàrria de fallada',
  };

  let body = $state<HTMLDivElement>();
  let check = $state<SoundCheck>();
  let current = $state('sold'),
    nav = $state<HTMLElement>();
  const jumps = [
    ['sold', 'Partida', 'ticket'],
    ['volumes', 'So', 'speaker'],
    ['actions', 'Accions', 'hand'],
    ['equipment', 'Equip', 'wii-remote'],
  ] as const;
  function mark() {
    if (!phone || !body || !nav) return;
    const inset = parseFloat(getComputedStyle(body).scrollPaddingTop) || 0;
    const y = body.getBoundingClientRect().top + inset + 2;
    const nodes = Array.from(body.querySelectorAll<HTMLElement>('[data-anchor]'));
    current =
      (body.scrollTop + body.clientHeight >= body.scrollHeight - 2
        ? nodes.at(-1)
        : nodes.filter((x) => x.getBoundingClientRect().top <= y + (parseFloat(getComputedStyle(x).scrollMarginTop) || 0)).at(-1)
      )?.id || 'sold';
  }
  let navigation = 0;
  let highlighted: HTMLElement | null = null;
  async function find(id: string, opening = false) {
    const target = id === 'entered' ? 'sold' : id === 'sold' && model.testMode ? 'preparation' : id;
    const node = body?.querySelector<HTMLElement>('#' + target);
    if (!node || !body) return;
    if (id === 'volumes' && step && check) { check.reveal(); return; }
    const turn = ++navigation;
    highlighted?.removeAttribute('data-located');
    const motion = matchMedia('(prefers-reduced-motion:no-preference)').matches;
    // Focus first, so Tab during motion follows the destination and never gets pulled back.
    const input = id === 'entered' ? node.querySelector<HTMLInputElement>('input[name="cards"]:enabled') : null;
    const focus = input ?? node;
    focus.focus({ preventScroll: true });
    if (opening) {
      // The drawer is already sliding in. Position its own scrollport before the reveal.
      const offset = node.getBoundingClientRect().top - body.getBoundingClientRect().top;
      const inset = parseFloat(getComputedStyle(body).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(node).scrollMarginTop) || 0;
      body.scrollTop += offset - inset - margin;
    } else {
      await node.scrollIntoView({ block: 'start', inline: 'nearest', behavior: motion ? 'smooth' : 'instant' });
    }
    if (navigation !== turn || !node.isConnected || document.activeElement !== focus) return;
    if (phone) mark();
    highlighted = node.closest<HTMLElement>('.block') ?? node;
    highlighted.setAttribute('data-located', '');
  }
  onMount(() => {
    const watch = new ResizeObserver(mark);
    if (body) watch.observe(body);
    const start = destination;
    if (start) void tick().then(() => find(start, true));
    return () => watch.disconnect();
  });
</script>

{#snippet ledger()}
  <CardsAdd
    issue={attention.sold}
    inPlay={snap?.cards.inPlay ?? ''}
    live={snap?.cards.liveCards}
    onlive={snap?.cards.liveGame && !model.testMode ? (on) => {
      const targetGame = snap?.cards.liveGame;
      if (targetGame) model.act('setLiveCards', { targetGame, on });
    } : undefined}
    liveOffline={!model.show.demo && links.feed !== 'up'}
    liveDisabled={!model.can('setLiveCards')}
    liveMismatch={snap?.cards.liveEditionMismatch}
    count={snap?.cards.inPlayCount ?? 0}
    rules={{ known: model.padRules.known, max: CONSOLE.cardMax }}
    typeOf={(id) => model.catalog?.cards.get(id)?.type}
    standing={snap?.round.kind === 'desgraciat' && !snap.outOfPlay}
    {code}
    recovery={snap?.resume ? snap.resume.recovery : model.savedRecovery?.includes('|') ? model.savedRecovery : null}
    saved={!snap?.resume || !model.online}
    disabled={!model.can('addCardsInPlay')}
    removeDisabled={!model.can('removeCardsInPlay')}
    outcome={model.cardsAddOutcome}
    onadd={(r) => model.addCards(r)}
    onremove={(r) => model.removeCards(r)}
  />
{/snippet}
{#snippet notice()}
  <PhonesNotice
    now={model.notice}
    canPublish={model.canPublish}
    sent={model.noticeSent}
    status={model.noticeStatus}
    onsend={(text) => model.sendNotice(text)}
    game={snap?.game}
    disabled={!model.can('setGame')}
    ongame={(args) => model.act('setGame', args)}
    onsounds={(on) => model.setPlayerSounds(on)}
  />
{/snippet}
{#snippet toggle(label: string, checked: boolean, onchange: (on: boolean) => void, hint: string, disabled: boolean, testid?: string)}
  <Switch layout="inline" size="s" class="inline-toggle" {label} {disabled} {hint} {checked} {onchange} data-testid={testid} />
{/snippet}
{#snippet game()}
  <section class="block game" id="game" tabindex="-1">
    <SectionTitle icon="rosette">Joc i celebració</SectionTitle>
    <div class="choices"><MusicChoice kind="line" /><MusicChoice kind="bingo" /></div>
    <div class="flags">
      {@render toggle(
        'Parlem en comprovar',
        snap?.game.checkTalkAuto !== false,
        (checkTalkAuto) => model.act('setGame', { checkTalkAuto }),
        'Abaixa la música al cap de 2,5 s en una comprovació manual.',
        !model.can('setGame'),
      )}
      {@render toggle(
        'Recupera la música si falla',
        snap?.game.safetyNet !== false,
        (safetyNet) => model.act('setGame', { safetyNet }),
        S.menu.safetyNetNote,
        !model.can('setGame'),
        'safety-net',
      )}
      {@render toggle(
        S.menu.shuffleEveryRound,
        snap?.game.shuffleEveryRound !== false,
        (shuffleEveryRound) => model.act('setGame', { shuffleEveryRound }),
        S.menu.shuffleEveryRoundNote,
        !model.can('setGame'),
        'shuffle-every-round',
      )}
    </div>
  </section>
{/snippet}
{#snippet fader(channel: VolumeKey)}
  {@const test = SOUND_TEST_ORDER.find(k => k === channel)}
  <div
    class="fader"
    data-playing={step === channel || undefined}
    data-ch={channel}
  >
    <VolumeSlider
      bare
      key={channel}
      volumes={levels}
      ratio={legacyMixer ? legacyVolumeRatio(channel, mixer?.songsParlem) : 1}
      disabled={!model.can('setVolume')}
      audition={step && test && model.can('soundTest') ? () => check?.audition(test) : undefined}
      onvolume={(key, percent) => model.act('setVolume', { key, percent })}
    />
  </div>
{/snippet}
{#snippet bank(name: string, keys: readonly VolumeKey[], tone: number)}
  <section
    class="block bank"
    data-tone={tone}
    id={tone === 0 ? 'volumes' : undefined}
    tabindex="-1"
    data-anchor={tone === 0 ? '' : undefined}
  >
    <SectionTitle icon={['speaker', 'music', 'trophy', 'pulse'][tone] as IconName}>{name}</SectionTitle>
    {#if tone === 0}
      {@render soundcheck()}
      {#if legacyMixer}<p>Aquest Mac fa servir l’escala anterior. Alguns canals tenen menys marge.</p>{/if}
    {/if}
    {#each keys as channel}{@render fader(channel)}{/each}
  </section>
{/snippet}
{#snippet automatic()}
  <section class="block automatic">
    <SectionTitle icon="cycle">Sons automàtics</SectionTitle>
    <div class="flags">
      {#each AUTO_SOUND_ORDER as key}
        {@render toggle(
          autoLabels[key],
          auto[key],
          (on) => model.act('setAutoSound', { key, on }),
          S.autoSounds.keys[key].note,
          !model.can('setAutoSound'),
        )}
      {/each}
    </div>
  </section>
{/snippet}
{#snippet soundcheck()}
  {#if model.can('soundTest') || step}
    {#if step}
      <button class="audition running" type="button" onclick={() => check?.reveal()}>
        <Icon name="speaker-loud" />Prova de so · ← → · Retorn<Icon name="chevron-right" />
      </button>
    {:else}
      <Hold layout="row" variant="plain" color="orange" icon="speaker-loud" label="Prova de so"
        class="audition" data-testid="start-sound-check" disabled={!model.can('soundTest')}
        onconfirm={() => model.act('soundTest', { kind: SOUND_TEST_ORDER[0] })} />
    {/if}
  {/if}
{/snippet}

{#snippet spotify()}
  <section class="block spotify" data-tone="1" id="spotify" tabindex="-1">
      <div class="hrow">
        <SectionTitle icon="spotify">Spotify</SectionTitle>
        {#if status?.connected && status.ready && status.eligible && !status.testing && !step}<MiniButton
            class="tool primary"
            size="xs"
            color="gold"
            disabled={!player.controllable}
            onclick={() => player.request(local ? 'play' : 'local')}
            label={player.switching ? 'Cancel·la' : local ? 'Fes sonar Spotify' : 'Torna al so local'}
          />{/if}
      </div>
      {#if !status?.connected}
        <p class="spotify-setup">
          {#if model.cloud.viaCloud && !status}
            {#if !model.online}Sense connexió amb el Mac.
            {:else if player.waitingForMac}Consultant Spotify al Mac…
            {:else}El Mac no envia l’estat de Spotify. Actualitza Quina Musical al Mac o obre la consola local.{/if}
          {:else if !status}
            Obre la consola des de <b>Quina Musical</b> al Mac. A <b>So → Spotify</b> hi pots connectar el compte.
          {:else}
            Al Mac, ves a <b>Quina Musical → So</b> i tria <b>Connecta Spotify…</b>
          {/if}
        </p>
      {:else}
      {#if player.error || status.problem || !status.ready}<p>
          {player.error || status.problem || 'Al Mac, ves a Quina Musical → So → Spotify i tria «Activa el receptor».'}
        </p>
      {:else if status.testing}<p>Prova de Spotify en curs al Mac.</p>
      {:else if step}<p>Atura la prova de so per fer sonar Spotify.</p>
      {:else if !status.eligible}<p>Disponible a l’entrada, als descansos, en pausa i al comiat.</p>{/if}
      <div class="fader" data-ch="volume"><SpotifyVolume /></div>
      <div class="fader" data-ch="backgroundVolume"><SpotifyVolume level="backgroundVolume" /></div>
      {@render toggle(
        'Música local si Spotify està en pausa',
        status.background,
        (on) => player.request('background', on),
        'Sona música de fons fins que reprenguis Spotify.',
        !player.controllable,
      )}
      {/if}
    </section>
{/snippet}
{#snippet device()}
  <section class="block device">
    <SectionTitle icon="tablet">Aquest dispositiu</SectionTitle>
    <DeviceName />
    <SegmentedControl
      class="theme-options"
      size="xs"
      label="Tema"
      options={themes}
      value={model.theme}
      onchange={(v) => model.setTheme(v)}
    />
    {@render toggle(
      'Sons dels botons',
      model.uiSounds && !touchSounds.showLaptop,
      (on) => model.setUiSounds(on),
      'Només aquí. Al Mac del show sempre estan apagats.',
      touchSounds.showLaptop,
    )}
    {#if model.address.plain}
      <div class="screen-on">
        <p>{model.address.awake ? S.address.awake : S.address.notAwake}</p>
        <MiniButton size="xs" label={S.address.back} onclick={() => model.address.toPlain()} />
      </div>
    {:else if model.address.secure}
      <div class="screen-on"><MiniButton size="xs" color="gold" icon="sun" label={S.address.keepOn} onclick={() => model.toSecure()} /></div>
    {/if}
  </section>
{/snippet}
{#snippet interventions()}
  <section class="block interventions" id="actions" data-anchor tabindex="-1">
    <SectionTitle icon="hand">Intervencions</SectionTitle>
    <div class="cue-actions">
      <Hold
        layout="row"
        color="red"
        class="emergency"
        icon="speaker-mute"
        label="Silenci absolut"
        sub="Mantén per aturar tot el so"
        disabled={!model.can('panic')}
        onconfirm={() => model.act('panic')}
      />
    </div>
    {#if snap && snap.round.kind !== 'desgraciat' && (snap.round.lineConfirmed || model.can('confirmLine'))}
      <Hold
        variant="plain"
        color="gold"
        layout="row"
        icon="check"
        label={snap.round.lineConfirmed ? 'Línia confirmada' : 'Confirma la línia'}
        sub="Mantén · Sense guanyador"
        disabled={snap.round.lineConfirmed || !model.can('confirmLine')}
        onconfirm={() => model.act('confirmLine')}
      />
    {/if}
    <Hold
      variant="plain"
      color="red"
      icon="flag-finish"
      layout="row"
      label="Acaba la nit"
      sub="Mantén · Tanca el joc i posa el comiat"
      disabled={!model.can('endGame') || model.show.flow.scene === 'after'}
      onconfirm={() => model.act('endGame')}
    />
  </section>
{/snippet}

{#snippet rehearsal()}
  {#if model.testMode}<TestsPanel onjump={close} oncards={() => find('entered')} />{/if}
{/snippet}
{#snippet alert()}
  {#if attention.count}
    <nav class="attention-strip" aria-label="Avisos pendents" data-count={attention.count}>
      <strong class="attention-label"><Icon name="warning" />{attention.count === 1 ? 'Avís' : 'Avisos'}</strong>
      {#each attention.pending as item (item.target)}
        <button type="button" data-level={item.level} aria-describedby={'warning-' + item.target} onclick={() => find(item.target)}>
          <Icon name={item.icon} />
          <span class="full">{item.label}</span><span class="brief">{item.short}</span>
          <span hidden id={'warning-' + item.target}>{item.detail}</span>
          <Icon name="chevron-right" />
        </button>
      {/each}
      {#if attention.network.pending && !model.online && code}
        <button type="button" class="recovery-jump" onclick={() => find('code')}><span class="full">Codi desat</span><span class="brief">Codi</span><Icon name="chevron-right" /></button>
      {/if}
    </nav>
  {/if}
{/snippet}
{#snippet equipment()}
  <section class="block equip" id="connections" tabindex="-1">
    <SectionTitle icon="wifi">Connexions</SectionTitle>
    <Reminder issue={attention.network} />
    <div class="connections">
      {#each connections as key, i}
        {@const ok = links[key] === 'up'}
        {@const info = S.links.names[key] + ' · ' + S.links.states[links[key]]}
        <span class="statusline" class:lost={!ok}>
          <Icon name={ok ? (i === 3 ? 'tablet' : 'check') : 'close'} />
          <b>{['Mac', 'Show', 'Núvol', phones ?? 'Mòbils'][i]}</b><span class="visually-hidden"> {info}</span>
        </span>
      {/each}
    </div>
  </section>
{/snippet}
{#snippet remote()}
  <section class="block remote" id="equipment" data-anchor tabindex="-1">
    <div class="hrow"><SectionTitle icon="wii-remote">Comandament</SectionTitle><small>{S.wii.status[wii.linkStatus]}</small></div>
    {#if attention.controller.reason}
      <Reminder issue={attention.controller}>
        <RemoteStatus />
      </Reminder>
    {:else}
      <RemoteStatus />
    {/if}
    {@render toggle(
      'Sacseja amb B per fer Suspens',
      wii.shake,
      (on) => wii.setShake(on),
      'Sacseja tres vegades amb B premut.',
      !wii.canSetShake,
    )}
    <FxPicker />
    <div class="guides">
      <button type="button" class="helpkey keyslink" aria-haspopup="dialog" onclick={() => (reference = 'keys')}>
        <Icon name="keyboard" />Dreceres de teclat
      </button>
      <button type="button" class="helpkey" aria-haspopup="dialog" onclick={() => (reference = 'wii')}>
        <Icon name="wii-remote" />Botons de la Wii
      </button>
    </div>
  </section>
{/snippet}
{#snippet music()}
  {@render bank('So de la partida', main, 0)}
  {@render bank('Música de la nit', ambient, 1)}
  {@render spotify()}
{/snippet}
{#snippet sounds()}
  {@render bank('Celebració', moments, 2)}
  {@render bank('Efectes', fx, 3)}
  {@render automatic()}
{/snippet}
<div class="desk" data-mode={layout} data-current={phone ? current : undefined}>
  <span class="visually-hidden" role="status" aria-atomic="true">{attention.summary}</span>
  {@render alert()}
  {#if step && body}
    <SoundCheck bind:this={check} {body} {step} {auto} enabled={model.can('soundTest')}
      onkind={(kind) => model.act('soundTest', { kind })} />
  {/if}
  {#if phone}
    <nav data-anim="section" class="phone-jumps" aria-label="Seccions dels ajustos" bind:this={nav}>
      {#each jumps as [id, title, icon]}
        <button class:chosen={current === id} aria-current={current === id ? 'location' : undefined} onclick={() => find(id)}>
          <Icon name={icon} />{title}
        </button>
      {/each}
    </nav>
  {/if}
  <div class="content workarea" bind:this={body} onscroll={mark} tabindex="-1" role="region" aria-label="Controls">
    {@render rehearsal()}
    {#if phone}
      <div class="stacked">
        {@render ledger()}{@render game()}{@render notice()}
        {@render music()}{@render sounds()}
        {@render interventions()}
        {@render remote()}{@render device()}{@render equipment()}
      </div>
    {:else}
      <div class="rack" data-cols={cols}>
        <div class="stacked playbank">
          {@render ledger()}{@render game()}{@render interventions()}
          {#if cols < 4}{@render notice()}{/if}
          {#if cols === 2}{@render remote()}{@render device()}{/if}
        </div>
        <div class="stacked levelbank">
          {@render music()}
          {#if cols === 3}{@render remote()}{/if}
          {#if cols === 2}{@render sounds()}{@render equipment()}{/if}
        </div>
        {#if cols >= 3}<div class="stacked soundbank">
            {@render sounds()}
            {#if cols === 3}{@render device()}{@render equipment()}{/if}
          </div>{/if}
        {#if cols === 4}
          <div class="stacked utilities">
            {@render notice()}{@render remote()}
            <div class="network">{@render device()}{@render equipment()}</div>
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>
