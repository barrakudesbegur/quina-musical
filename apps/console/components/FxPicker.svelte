<script lang="ts">
  import { guardPickerDismissal } from '../../../packages/ui/components/picker-dismiss.ts';
  import { SFX_NAMES, type SfxName } from '@quina/protocol';
  import { DPAD, FX_FIELD, dpadSounds, pendingEffects } from '../wii/dpad.ts';
  import { WII } from '../config.ts';
  import { soundText } from '../strings.ts';
  import WiiKey from '../../../packages/ui/components/WiiKey.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import SoundPad from '../../../packages/ui/components/SoundPad.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import SoundIcon from './SoundIcon.svelte';
  import { getConsole, getConsoleSounds } from '../context.ts';
  const model = getConsole();
  const sounds = getConsoleSounds();
  type Direction = (typeof DPAD)[number];
  const saved = $derived(dpadSounds(model.show.state?.game));
  // A second tap can precede the show's first snapshot. Compose edits on the last order
  // sent for that key. The remote still plays only the show's confirmed assignments.
  let pending = $state.raw<Partial<typeof saved>[]>([]);
  const dpad = $derived(pending.reduce<typeof saved>((map, change) => ({ ...map, ...change }), saved));
  $effect(() => {
    if (!pending.length) return;
    const remaining = model.show.connected ? pendingEffects(pending, saved) : [];
    if (pending !== remaining) pending = remaining;
  });
  // Unrelated snapshots must not extend the wait after a refusal or a concurrent edit.
  $effect(() => {
    if (!pending.length) return;
    const expiry = setTimeout(() => { pending = []; }, WII.assignmentWaitMs);
    return () => clearTimeout(expiry);
  });
  // Vite fingerprints local preview clips for both the offline show and the cloud console.
  const clips = import.meta.glob<string>('../../../data/media/fx/*.mp3', { eager: true, query: '?url', import: 'default' });

  import { onDestroy } from 'svelte';
  const names = ['Amunt', 'Dreta', 'Avall', 'Esquerra'];
  const uid = $props.id();
  const items = $derived(SFX_NAMES.map((id) => {
    const owner = DPAD.find(k => dpad[k].includes(id));
    const selected = owner === active;
    const label = soundText(id) + (owner ? ' · ' + directionName(owner) + ' · ' + (dpad[owner].indexOf(id) + 1) : '');
    return { id, label, selected };
  }));
  let requested = $state<SfxName | null>(null);
  const transfer = $derived.by(() => {
    const name = requested;
    if (!name) return null;
    const other = DPAD.find(k => k !== active && dpad[k].includes(name));
    if (!other) return null;
    return { name, other, swap: dpad[other].length === 1 };
  });
  // The pad, frame and arrow share one persistent popover for all four directions.
  let popup: HTMLDivElement,
    row: HTMLDivElement,
    player: HTMLAudioElement | null = null,
    cleanup: (() => void) | undefined;
  let message = $state('');
  const directionName = (dir: Direction) => names[DPAD.indexOf(dir)];
  // Only changed keys acknowledge the edit. The pad already has a playback light.
  function confirmChange(dir: Direction, other: Direction | undefined) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const keys = [...row.querySelectorAll<HTMLButtonElement>('.fxkey')];
    for (const key of keys) {
      const mark = key.querySelector<HTMLElement>('.assignment-line')!;
      for (const animation of mark.getAnimations()) animation.cancel();
      const which = key.dataset.dir as Direction;
      if (which !== dir && which !== other) continue;
      const to = which === dir ? other : dir;
      mark.style.transformOrigin = !other ? 'center' : DPAD.indexOf(which) < DPAD.indexOf(to!) ? 'right' : 'left';
      mark.animate(
        [
          { opacity: 0, transform: reduced ? 'none' : 'scaleX(0)' },
          { opacity: 1, transform: 'none', offset: 0.27 },
          { opacity: 1, transform: 'none', offset: 0.73 },
          { opacity: 0, transform: 'none' },
        ],
        { duration: 660, easing: 'ease-out' },
      );
    }
    message = '';
  }
  let { shown = $bindable(false) }: { shown?: boolean } = $props();
  let playing = $state({}),
    err = $state(false),
    active = $state<Direction>(DPAD[0]);
  const header = $derived(names[DPAD.indexOf(active)]);
  function stop() {
    player?.pause();
    player = null;
    playing = {};
  }
  // WebKit can resolve anchors against the unscrolled drawer. Compute the
  // anchor coordinates there only. Panel size and clamping are still CSS.
  const legacy = !(CSS.supports('container-type:anchored') && CSS.supports('position-try-fallbacks:flip-block'));
  function aim() {
    if (!legacy) return;
    const r = row.getBoundingClientRect();
    const above = r.top,
      below = innerHeight - r.bottom,
      gap = Math.max(above, below);
    const visible = r.bottom >= 0 && r.top <= innerHeight && gap >= 255;
    popup.dataset.tail = visible ? (above >= below ? 'down' : 'up') : 'none';
    popup.style.setProperty('--group-x', r.left + r.width / 2 + 'px');
    popup.style.setProperty('--space-for-fx', gap + 'px');
  }
  function opening(e: Event & { newState?: string }) {
    requested = null;
    message = '';
    shown = e.newState === 'open';
    cleanup?.();
    if (!shown) {
      stop();
      return;
    }
    err = false;
    if (!legacy) return;
    aim();
    const scope = new AbortController();
    for (const name of ['scroll', 'resize']) window.addEventListener(name, aim, { signal: scope.signal, capture: true, passive: true });
    cleanup = () => scope.abort();
  }
  function choose(e: MouseEvent, dir: Direction) {
    if (shown && dir === active) {
      e.preventDefault();
      if ('showPopover' in HTMLElement.prototype) popup.hidePopover();
      return;
    }
    if (active !== dir) {
      stop();
      err = false;
      message = '';
    }
    requested = null;
    active = dir;
    aim();
  }
  function save(changes: Partial<typeof saved>, dir: Direction, other?: Direction) {
    const fields = Object.fromEntries(DPAD.flatMap(key => {
      const list = changes[key];
      return list ? [[FX_FIELD[key], list.length === 1 ? list[0] : list]] : [];
    }));
    if (!model.act('setGame', fields)) return false;
    pending = [...pending, changes];
    confirmChange(dir, other);
    return true;
  }
  function applyTransfer() {
    if (!transfer || !model.can('setGame')) return;
    const { other, name, swap } = transfer;
    const [first, ...rest] = dpad[active];
    if (!save({
      [active]: swap ? [name, ...rest] : [...dpad[active], name],
      [other]: swap ? [first] : dpad[other].filter(id => id !== name),
    }, active, other)) return;
    requested = null;
    popup.querySelector<HTMLButtonElement>(`[data-sound="${name}"]`)?.focus();
  }
  function assign(id: string, dir: Direction) {
    if (!model.can('setGame')) return;
    stop();
    requested = null;
    message = '';
    err = false;
    const name = id as SfxName;
    const current = dpad[dir];
    if (DPAD.some(k => k !== dir && dpad[k].includes(name))) {
      requested = name;
      return;
    }
    const selected = current.includes(name);
    if (selected && current.length === 1) {
      message = 'Tria un altre so abans de treure aquest.';
      return;
    }
    const next = selected ? current.filter(s => s !== name) : [...current, name];
    if (!save({ [dir]: next }, dir) || selected) return;
    // The Mac's default output can be the PA. Never send 'sfx' to audition an assignment.
    if (sounds.showLaptop) return;
    const clip = new Audio(clips['../../../data/media/fx/' + name + '.mp3']);
    player = clip;
    playing = { [name]: performance.now() };
    clip.onended = () => {
      if (player === clip) playing = {};
    };
    clip.play().catch(() => {
      if (player === clip) {
        err = true;
        playing = {};
      }
    });
  }
  onDestroy(() => {
    cleanup?.();
    stop();
  });
</script>

{#snippet art(id: string)}
  {@const other = DPAD.find((k) => dpad[k].includes(id as SfxName))}
  <SoundIcon name={id as SfxName} />
  {#if other === active}<span class="current-pad">{dpad[active].indexOf(id as SfxName) + 1}</span>{/if}
  {#if other}<span class="pad-corner"><WiiKey spec={{ keys: [other], size: 'sm' }} /></span>{/if}
{/snippet}
<div class="fxrow" data-multiple={DPAD.some(k => dpad[k].length > 1) || undefined} bind:this={row} role="group" aria-label="Assigna els efectes de la creu" style:--fx-row={'--group-' + uid}>
  {#each DPAD as dir, i}
    {@const label = names[i] + ' · ' + dpad[dir].map(soundText).join(' / ')}
    <button
      type="button"
      class="fxkey"
      data-color={shown && active === dir ? 'gold' : 'snow'}
      data-dir={dir}
      aria-label={label}
      title={label}
      disabled={!model.can('setGame')}
      aria-expanded={shown && active === dir}
      popovertarget={uid}
      popovertargetaction="show"
      onclick={(e) => choose(e, dir)}
    >
      <span class="fx-face">
        <WiiKey spec={{ keys: [dir], size: 'sm' }} />
        <span class="fx-icons">
          {#each dpad[dir] as name (name)}<SoundIcon {name} />{/each}
        </span>
      </span>
      <span class="assignment-line" aria-hidden="true"></span>
    </button>
  {/each}
  <div
    class="flyout fx-pop"
    bind:this={popup}
    data-anim="picker"
    style:--fx-row={'--group-' + uid}
    style:--key-pos={(DPAD.indexOf(active) + 0.5) / DPAD.length}
    id={uid}
    popover="auto"
    {@attach guardPickerDismissal}
    data-dir={active}
    onbeforetoggle={opening}
  >
    <div class="fx-card">
      <div class="pad-shell">
        <div class="fxhead">
          <WiiKey spec={{ keys: [active] }} /><b>{header}</b><span role="status">
            <Icon name={sounds.showLaptop ? 'speaker-mute' : 'speaker'} />{sounds.showLaptop ? 'Sense preescolta' : 'Només aquí'}
          </span>
        </div>
        <SoundPad
          class="fxchoices"
          {items}
          {art}
          {playing}
          disabled={!model.can('setGame')}
          onplay={(id) => assign(id, active)}
          aria-label={'Efectes · ' + header}
        />
        <div class="fx-hint" role="status">
          {#if transfer}
            <MiniButton
              size="s"
              color="gold"
              label={transfer.swap ? 'Intercanvia' : `Mou ${soundText(transfer.name)}`}
              sub={transfer.swap ? `${soundText(transfer.name)} ↔ ${soundText(dpad[active][0])}` : `${directionName(transfer.other)} → ${header}`}
              onclick={applyTransfer}
            />
          {:else}
            {message || 'Toca per afegir o treure sons. Si en tries més d’un, s’alternen.'}
          {/if}
        </div>
        {#if err}<p role="status">No s’ha pogut reproduir el so aquí.</p>{/if}
      </div>
    </div>
  </div>
</div>
