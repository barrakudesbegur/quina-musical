<script lang="ts">
  import { guardPickerDismissal } from '../../../packages/ui/components/picker-dismiss.ts';
  import { SFX_NAMES, type SfxName } from '@quina/protocol';
  import { alternateFor, DPAD, FX_FIELD, dpadSounds } from '../wii/dpad.ts';
  import { soundText } from '../strings.ts';
  import WiiKey from '../../../packages/ui/components/WiiKey.svelte';
  import SoundPad from '../../../packages/ui/components/SoundPad.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import SoundIcon from './SoundIcon.svelte';
  import { getConsole, getConsoleSounds } from '../context.ts';
  const model = getConsole();
  const sounds = getConsoleSounds();
  type Direction = (typeof DPAD)[number];
  const dpad = $derived(dpadSounds(model.show.state?.game));
  const alternating = $derived(model.show.state?.game.fxAlternate === true);
  const columns = $derived(alternating ? 2 : 4);
  // Vite fingerprints local preview clips for both the offline show and the cloud console.
  const clips = import.meta.glob<string>('../../../data/media/fx/*.mp3', { eager: true, query: '?url', import: 'default' });

  import { onDestroy } from 'svelte';
  const names = ['Amunt', 'Dreta', 'Avall', 'Esquerra'];
  const uid = $props.id();
  const items = SFX_NAMES.map((id) => ({ id, label: soundText(id) }));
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
    message = [dir, other]
      .filter((k): k is Direction => !!k)
      .map((k) => directionName(k))
      .join(', ');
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
    active = dir;
    aim();
  }
  function assign(id: string, dir: Direction) {
    if (!model.can('setGame')) return;
    const name = id as SfxName;
    const other = DPAD.find((k) => dpad[k] === name);
    if (dir !== other) {
      const sent = model.act('setGame', { [FX_FIELD[dir]]: name, ...(other ? { [FX_FIELD[other]]: dpad[dir] } : {}) });
      if (!sent) return;
      confirmChange(dir, other);
    }
    stop();
    // The Mac's default output can be the PA. Never send 'sfx' to audition an assignment.
    if (sounds.showLaptop) return;
    err = false;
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
  {@const other = DPAD.find((k) => dpad[k] === id)}
  <SoundIcon name={id as SfxName} />
  {#if other === active}<span class="current-pad"></span>{/if}
  {#if other}<span class="pad-corner"><WiiKey spec={{ keys: [other], size: 'sm' }} /></span>{/if}
{/snippet}
<div class="fxrow" data-alternating={alternating || undefined} bind:this={row} role="group" aria-label="Assigna els efectes de la creu" style:--fx-row={'--group-' + uid}>
  {#each DPAD as dir, i}
    {@const other = alternateFor(dir, dpad, alternating)}
    {@const label = names[i] + ' · ' + soundText(dpad[dir]) + (other ? ' / ' + soundText(other) : '')}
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
        {#if alternating}
          <span class="fx-names">
            <span><SoundIcon name={dpad[dir]} />{soundText(dpad[dir])}</span>
            {#if other}<span><SoundIcon name={other} />{soundText(other)}</span>{/if}
          </span>
        {:else}
          <SoundIcon name={dpad[dir]} />
        {/if}
      </span>
      <span class="assignment-line" aria-hidden="true"></span>
    </button>
  {/each}
  <div
    class="flyout fx-pop"
    bind:this={popup}
    data-anim="picker"
    style:--fx-row={'--group-' + uid}
    style:--key-pos={(DPAD.indexOf(active) % columns + 0.5) / columns}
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
        <span class="visually-hidden" role="status">{message}</span>
        {#if err}<p role="status">No s’ha pogut reproduir el so aquí.</p>{/if}
      </div>
    </div>
  </div>
</div>
