<!-- Silent design system example using the same sliders and floating transport as Settings. -->
<script lang="ts">
  import { AUTO_SOUNDS_DEFAULT, type AutoSounds, type SoundTestKind, type VolumeKey } from '@quina/protocol';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import { SOUND_TEST_ORDER } from '../logic/sound-test.ts';
  import SoundCheck from './SoundCheck.svelte';
  import VolumeSlider from './VolumeSlider.svelte';

  interface Props {
    /** The kind playing (the state's `soundTest.kind`), or null. */
    kind: SoundTestKind | null;
    /** `soundTest` can be sent now (the scene allows it). */
    enabled: boolean;
    volumes: Partial<Record<VolumeKey, number>> | undefined;
    volumesEnabled: boolean;
    /** «Sons automàtics» (the Game's `autoSounds`): a step whose sound is off there says so. */
    autoSounds?: Readonly<AutoSounds>;
    /** Play a kind, or stop the test (null). */
    onkind: (kind: SoundTestKind | null) => void;
    onvolume: (key: VolumeKey, percent: number) => void;
  }

  let { kind, enabled, volumes, volumesEnabled, autoSounds = AUTO_SOUNDS_DEFAULT, onkind, onvolume }: Props = $props();
  let body = $state<HTMLDivElement>();
</script>

<section class="desk example-mixer" data-testid="sound-test">
  {#if kind && body}
    <SoundCheck {body} step={kind} auto={autoSounds} {enabled} {onkind} />
  {/if}
  {#if !kind}
    <MiniButton color="gold" disabled={!enabled} label="Comença la prova" icon="play" onclick={() => onkind(SOUND_TEST_ORDER[0])} />
  {/if}
  <div class="workarea" bind:this={body}>
    <div class="block bank">
      {#each SOUND_TEST_ORDER as key}
        <div class="fader" data-ch={key} data-playing={kind === key || undefined}>
          <VolumeSlider {key} {volumes} {onvolume} bare disabled={!volumesEnabled}
            audition={enabled ? () => onkind(key) : undefined} />
        </div>
      {/each}
    </div>
  </div>
</section>
<style>
  @layer app {
    .example-mixer { height: 24rem; max-width: 32rem; }
    .example-mixer .workarea { padding-inline: 12px; }
  }
</style>
