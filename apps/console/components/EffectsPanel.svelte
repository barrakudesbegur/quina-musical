<!-- The live FX pads and the remote legend share the Game's D-pad assignments. -->
<script lang="ts">
  import { SFX_NAMES, type SoundName } from '@quina/protocol';
  import { onDestroy } from 'svelte';
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { FX } from '../actions.ts';
  import { S, soundText } from '../strings.ts';
  import { dpadOf } from '../wii/guide.ts';
  import SoundIcon from './SoundIcon.svelte';
  import SoundPad from '../../../packages/ui/components/SoundPad.svelte';

  const model = getConsole();
  const enabled = $derived(model.can('sfx'));
  const item = (name: SoundName) => {
    const dpad = dpadOf(name, model.show.state?.game);
    return { id: name, label: soundText(name), wii: dpad ? { keys: [dpad], size: 'sm' as const } : null };
  };
  const effects = $derived(SFX_NAMES.map(item));

  /** The cells sounding now (their tap's time), each cleared after CONSOLE.padPlayingMs. */
  let playing = $state<Record<string, number>>({});
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function play(id: string): void {
    model.act('sfx', { name: id as SoundName });
    clearTimeout(timers.get(id));
    playing = { ...playing, [id]: performance.now() };
    timers.set(
      id,
      setTimeout(() => {
        const { [id]: _done, ...rest } = playing;
        playing = rest;
        timers.delete(id);
      }, CONSOLE.padPlayingMs),
    );
  }

  onDestroy(() => timers.forEach((t) => clearTimeout(t)));
</script>

{#snippet art(id: string)}<SoundIcon name={id as SoundName} />{/snippet}

<div class="sound-pad-tab" data-group="effects">
  <SoundPad {...FX.effects} items={effects} {art} {playing} disabled={!enabled} onplay={play} aria-label={S.sounds.effects} />
</div>
