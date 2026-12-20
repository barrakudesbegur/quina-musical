<!--
  One volume slider (logic/volumes.ts; D139, D157–D159): a sound the engine mixes, 0–150 %, with a mark at its default
  and its value (the Slider, B10: − and + step 1%, Page Up / Down 10). A drag calls `onvolume` (the parent sends
  `setVolume`; the engine journals once the sliders are still) for its first step at once, then at most every 100 ms
  with the latest value (LatestEvery), and with the last one when the finger lifts (− and + at once); while the finger
  is down the slider shows the finger's value, then the engine's (`volumes`). Used by the menu's volume sliders and the
  sound test (D229). Hook: data-testid="volume-<key>" (and the sound test's own, `testid`).
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { VolumeKey } from '@quina/protocol';
  import { LatestEvery, sliderPercent, volumeRow } from '../logic/volumes.ts';
  import { S } from '../strings.ts';
  import Slider from '../../../packages/ui/components/Slider.svelte';

  interface Props {
    key: VolumeKey;
    /** The engine's `game.volumes`. */
    volumes: Partial<Record<VolumeKey, number>> | undefined;
    disabled?: boolean;
    /** Without the note under the label (the sound test says what plays instead). */
    bare?: boolean;
    testid?: string;
    audition?: () => void;
    onvolume: (key: VolumeKey, percent: number) => void;
  }

  let { key, volumes, disabled = false, bare = false, testid, audition, onvolume }: Props = $props();

  /** The finger's value while it drags (the engine's echo comes a moment later). */
  let draft = $state<number | null>(null);
  const row = $derived(volumeRow(key, volumes, draft));
  const short: Partial<Record<VolumeKey, string>> = {
    songsParlem: 'Parlem',
    check: 'Comprova',
    doors: 'Entrada',
    intros: 'Presentació',
    breaks: 'Descans',
    pausa: 'Pausa',
    end: 'Comiat',
    chime: 'Campana',
    throws: 'Llançament',
    finalLap: 'Última volta',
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
    const percent = sliderPercent(key, value);
    if (percent === null) return;
    clearTimeout(release);
    draft = percent;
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
  labelAction={audition ? { label: 'Prova ' + text.label, run: audition } : undefined}
  note={bare ? null : text.note}
  value={row.percent}
  max={row.max}
  defaultValue={row.defaultPercent}
  format={S.volumes.value}
  description={S.volumes.defaultValue(row.defaultPercent)}
  lessLabel={S.volumes.less(text.label)}
  moreLabel={S.volumes.more(text.label)}
  {disabled}
  data-testid={testid ?? `volume-${key}`}
  {oninput}
  {onchange}
/>
