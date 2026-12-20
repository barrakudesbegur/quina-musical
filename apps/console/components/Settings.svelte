<script lang="ts">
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
  import { SOUND_TEST_ORDER, soundTestPlace, soundTestAutoOff } from '../logic/sound-test.ts';
  import { AUTO_SOUND_ORDER, autoSoundsNow } from '../logic/auto-sounds.ts';

  import { getConsole, getConsoleSounds, getWii } from '../context.ts';
  import { CONSOLE, WII } from '../config.ts';
  import { linksOf, phonesCount } from '../logic/status.ts';
  import type { VolumeKey } from '@quina/protocol';
  import type { IconName } from '../../../packages/ui/components/types.ts';
  import CardsAdd from './CardsAdd.svelte';
  import PhonesNotice from './PhonesNotice.svelte';
  import VolumeSlider from './VolumeSlider.svelte';
  import SpotifyVolume from './SpotifyVolume.svelte';
  import TestsPanel from './TestsPanel.svelte';
  import RemoteStatus from './RemoteStatus.svelte';
  import FxPicker from './FxPicker.svelte';
  import DeviceName from './DeviceName.svelte';
  import MusicChoice from './MusicChoice.svelte';

  let { spotCards, close, reference = $bindable('') }: { spotCards: boolean; close: () => void; reference: string } = $props();
  const model = getConsole(),
    touchSounds = getConsoleSounds(),
    wii = getWii(),
    player = model.spotify;
  const snap = $derived(model.show.state);
  const status = $derived(player.view);
  const local = $derived(status?.phase === 'local' && !player.switching);
  const step = $derived(snap?.soundTest?.kind);
  const place = $derived(step ? soundTestPlace(step) : null);
  const auto = $derived(autoSoundsNow(snap?.game));
  const links = $derived(linksOf(model.show.connected, model.show.showOnline, wii.linkStatus, model.cloud));
  const phones = $derived(phonesCount(model.show.connected, model.cloud));
  const connections = ['relay', 'show', 'cloud', 'feed'] as const;
  const code = $derived(snap?.resume?.text ?? model.savedResume);
  const wiiLow = $derived(wii.batteryLevel !== null && wii.batteryLevel < WII.batteryLow);
  const phone = $derived((screenWidth.current ?? 1024) < 700);
  const layout = $derived(phone ? 'P' : 'A');
  const phoneTest = $derived(phone && (step || model.can('soundTest')));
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
    const y = nav.getBoundingClientRect().bottom + 15;
    const nodes = Array.from(body.querySelectorAll<HTMLElement>('[data-anchor]'));
    current =
      (body.scrollTop + body.clientHeight >= body.scrollHeight - 2
        ? nodes.at(-1)
        : nodes.filter((x) => x.getBoundingClientRect().top <= y).at(-1)
      )?.id || 'sold';
  }
  function find(id: string) {
    const node = body?.querySelector<HTMLElement>(
      id === 'entered' ? 'input[name="cards"]' : '#' + (id === 'sold' && model.testMode ? 'preparation' : id),
    );
    if (!node || !body) return;
    node.focus({ preventScroll: true });
    const offset = node.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
    const motion = matchMedia('(prefers-reduced-motion:no-preference)').matches;
    body.scrollTo({ top: Math.max(0, offset - 6), behavior: 'instant' });
    if (phone) mark();
    if (jumps.some((a) => a[0] === id)) {
      current = id;
      const title = node.querySelector('h2');
      if (motion && title) {
        title.getAnimations().forEach((x) => x.cancel());
        title.animate(
          [
            { opacity: 0.55, transform: 'translateX(-5px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 240, easing: 'ease-out' },
        );
      }
    }
  }
  onMount(() => {
    const watch = new ResizeObserver(mark);
    if (body) watch.observe(body);
    if (spotCards) tick().then(() => find('entered'));
    return () => watch.disconnect();
  });
</script>

{#snippet ledger()}
  <CardsAdd
    inPlay={snap?.cards.inPlay ?? ''}
    count={snap?.cards.inPlayCount ?? 0}
    rules={{ known: model.padRules.known, max: CONSOLE.cardMax }}
    special={(id) => model.catalog?.cards.get(id)?.type === 'especial'}
    {code}
    saved={!snap?.resume || !model.online}
    disabled={!model.can('addCardsInPlay')}
    removeDisabled={!model.can('removeCardsInPlay')}
    outcome={model.cardsAddOutcome}
    onadd={(r) => model.addCards(r)}
    onremove={(r) => model.removeCards(r)}
    spot={spotCards}
  />
{/snippet}
{#snippet notice()}
  <PhonesNotice
    now={model.notice}
    sent={model.noticeSent}
    status={model.noticeStatus}
    onsend={(text) => model.sendNotice(text)}
    game={snap?.game}
    disabled={!model.can('setGame')}
    ongame={(args) => model.act('setGame', args)}
    onsounds={(on) => model.setPlayerSounds(on)}
  />
{/snippet}
{#snippet toggle(label: string, checked: boolean, onchange: (on: boolean) => void, title: string, disabled: boolean, testid?: string)}
  <Switch layout="inline" size="s" class="inline-toggle" {label} {disabled} {title} {checked} {onchange} data-testid={testid} />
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
    </div>
  </section>
{/snippet}
{#snippet fader(channel: VolumeKey, test = false)}
  <div
    class="fader"
    class:playing={step === channel}
    data-ch={channel}
    title={[S.volumes.keys[channel].label, S.volumes.keys[channel].note].filter(Boolean).join(' · ')}
  >
    <VolumeSlider
      bare
      key={channel}
      volumes={snap?.game.volumes}
      disabled={!model.can('setVolume')}
      testid={test ? 'sound-test-slider' : undefined}
      onvolume={(key, percent) => model.act('setVolume', { key, percent })}
    />
  </div>
{/snippet}
{#snippet bank(name: string, keys: readonly VolumeKey[], tone: number)}
  <section
    class="block bank"
    data-tone={tone}
    id={tone === 0 && !phoneTest ? 'volumes' : undefined}
    tabindex="-1"
    data-anchor={tone === 0 && !phoneTest ? '' : undefined}
  >
    <SectionTitle icon={['speaker', 'music', 'trophy', 'pulse'][tone] as IconName}>{name}</SectionTitle>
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
  {#if model.can('soundTest') || !!step}
    <section
      class="block test"
      class:testing={!!step}
      id={phoneTest ? 'volumes' : undefined}
      tabindex="-1"
      data-anchor={phoneTest ? '' : undefined}
    >
      {#if !!step}
        {#key step}<SectionTitle data-anim="notice" aria-live="polite" icon="speaker-loud">{S.soundTest.plays[step]}</SectionTitle>{/key}
        {#if soundTestAutoOff(step, auto)}<p>Automàtic apagat</p>{/if}
        <div class="hrow">
          <MiniButton
            class="tool"
            size="xs"
            color="grey"
            disabled={!place?.prev || !model.can('soundTest')}
            onclick={() => place?.prev && model.act('soundTest', { kind: place.prev })}
            label="Anterior"
          />
          {@render fader(step, true)}<MiniButton
            class="tool primary"
            size="xs"
            color="gold"
            disabled={!place?.next || !model.can('soundTest')}
            onclick={() => place?.next && model.act('soundTest', { kind: place.next })}
            label="Següent"
          />
        </div>
      {:else}
        <div class="hrow">
          <SectionTitle icon="speaker-loud">Prova de so</SectionTitle>
          <MiniButton
            class="tool primary"
            size="xs"
            color="gold"
            onclick={() => model.act('soundTest', { kind: SOUND_TEST_ORDER[0] })}
            label="Comença la prova"
          />
        </div>
        <p>{SOUND_TEST_ORDER.length} sons en bucle. Substitueix la música d’entrada.</p>
      {/if}
    </section>
  {/if}
{/snippet}

{#snippet spotify()}
  {#if status?.connected}
    <section class="block spotify" data-tone="1">
      <div class="hrow">
        <SectionTitle icon="music">Spotify</SectionTitle>
        {#if status.ready && status.eligible}<MiniButton
            class="tool primary"
            size="xs"
            color="gold"
            onclick={() => player.request(local ? 'play' : 'local')}
            label={player.switching ? 'Cancel·la' : local ? 'Fes sonar Spotify' : 'Torna al so local'}
          />{/if}
      </div>
      {#if player.error || status.problem || !status.ready}<p>
          {player.error || status.problem || 'Prepara el so al Mac a «Quina Musical → So».'}
        </p>{/if}
      <div class="fader" data-ch="volume"><SpotifyVolume /></div>
      <div class="fader" data-ch="backgroundVolume"><SpotifyVolume level="backgroundVolume" /></div>
      {@render toggle(
        'Música local si Spotify està en pausa',
        status.background,
        (on) => player.request('background', on),
        'Sona la llista de pausa fins que reprenguis Spotify.',
        !model.online,
      )}
    </section>
  {/if}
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
  {#if model.testMode}<TestsPanel onjump={close} />{/if}
{/snippet}
{#snippet alert()}
  {#if !model.online || snap?.status === 'locked' || links.cloud === 'down' || links.wii === 'down' || wiiLow || snap?.cards.inPlayCount === 0}
    <div role="status" class="alert">
      {#if !model.online}Sense portàtil · Ordres desactivades {#if code}<button onclick={() => find('code')}>Codi desat</button>{/if}
      {:else if snap?.status === 'locked'}Show blocat · Desbloca el so al Mac
      {:else if !snap?.cards.inPlayCount}Cap cartró en joc <button onclick={() => find('entered')}>Afegeix cartrons</button>
      {:else if links.cloud === 'down'}Sense núvol · El so local continua <button onclick={() => find('connections')}>Connexions</button>
      {:else}Wii · {wiiLow ? S.wii.battery(wii.batteryLevel ?? 0) : 'Desconnectada'}
        <button onclick={() => find('equipment')}>Comandament</button>
      {/if}
    </div>
  {/if}
{/snippet}
{#snippet equipment()}
  <section class="block equip" id="connections" tabindex="-1">
    <SectionTitle icon="wifi">Connexions</SectionTitle>
    <div class="connections">
      {#each connections as key, i}
        {@const ok = links[key] === 'up'}
        {@const info = S.links.names[key] + ' · ' + S.links.states[links[key]]}
        <span class="statusline" class:lost={!ok} title={info}>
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
    <RemoteStatus />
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
  {@render alert()}
  {#if step}<div class="alert test-progress">
      Prova de so · {place?.number}/{SOUND_TEST_ORDER.length} <button onclick={() => model.act('soundTest', { kind: null })}>Atura</button>
    </div>{/if}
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
    {#if phone}
      <div class="stacked">
        {@render rehearsal()}{@render ledger()}{@render game()}{@render notice()}
        {@render soundcheck()}{@render music()}{@render sounds()}
        {@render interventions()}
        {@render remote()}{@render device()}{@render equipment()}
      </div>
    {:else}
      {@render rehearsal()}{@render soundcheck()}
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
