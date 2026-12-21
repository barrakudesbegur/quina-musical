<!-- Fader travel is stored in the protocol. All mixer controls edit gain in dB. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { VolumeKey } from '@quina/protocol';
  import { LatestEvery, FADER_SCALE, MUTE, sliderPercent, volumeRow } from '../logic/volumes.ts';
  import { S } from '../strings.ts';
  import Slider from '../../../packages/ui/components/Slider.svelte';

  interface Props {
    key: VolumeKey;
    /** The engine's `game.volumes`. */
    volumes: Partial<Record<VolumeKey, number>> | undefined;
    /** The old Mac's multiplier, only while connected to a pre-unity engine. */
    ratio?: number;
    disabled?: boolean;
    /** Without the note under the label (the sound test says what plays instead). */
    bare?: boolean;
    testid?: string;
    audition?: () => void;
    onvolume: (key: VolumeKey, percent: number) => void;
  }

  let { key, volumes, ratio = 1, disabled = false, bare = false, testid, audition, onvolume }: Props = $props();

  /** The finger's value while it drags (the engine's echo comes a moment later). */
  let draft = $state<number | null>(null);
  const row = $derived(volumeRow(key, volumes, draft, ratio));
  const short: Partial<Record<VolumeKey, string>> = {
    pausa: 'De fons',
    check: 'Comprova',
    doors: 'Entrada',
    intros: 'Presentació',
    breaks: 'Descans',
    end: 'Comiat',
    throws: 'Llançament',
    djFx: 'DJ',
    padFx: 'Manuals',
  };
  const text = $derived(S.volumes.keys[key]);

  /** The drag's `setVolume`s, latest wins (VOLUME_SEND_EVERY_MS). */
  const sender = new LatestEvery<number>((percent) => onvolume(key, percent));
  // A slider that goes mid-drag (the menu closes) still sends its last value.
  let release: ReturnType<typeof setTimeout>;
  onDestroy(() => clearTimeout(release));
  onDestroy(() => sender.flush());

  function oninput(value: number): void {
    const percent = sliderPercent(key, value, ratio);
    if (percent === null) return;
    clearTimeout(release);
    draft = value;
    sender.push(percent);
  }

  /** The finger lifted (or − / +, Page Up / Down): the last value now. */
  function onchange(): void {
    sender.flush();
    // Retain the optimistic position across repeats while the relay echoes the command.
    release = setTimeout(() => (draft = null), 500);
  }
</script>

<Slider
  class="volume"
  label={bare ? (short[key] ?? text.label) : text.label}
  labelAction={audition ? { label: 'Prova ' + (short[key] ?? text.label), run: audition } : undefined}
  hint={bare ? text.note : null}
  note={bare ? null : text.note}
  min={MUTE} scale={FADER_SCALE}
  value={row.db}
  max={row.max}
  defaultValue={row.defaultDb}
  format={S.volumes.value}
  description={S.volumes.defaultValue(row.defaultDb)}
  lessLabel={S.volumes.less(short[key] ?? text.label)}
  moreLabel={S.volumes.more(short[key] ?? text.label)}
  disabled={disabled || ratio === 0}
  data-testid={testid ?? `volume-${key}`}
  {oninput}
  {onchange}
/>
