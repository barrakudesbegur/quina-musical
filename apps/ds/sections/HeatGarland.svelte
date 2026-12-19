<!--
  The gallery's E2 · Garland, HeatMeter section: the Heat as each screen draws it, with the apps' own components. The
  phone's garland (apps/player/components/Heat.svelte) and the projector's (apps/stage/render/garland.ts, on the stage's
  own CSS lifted by stage-garland.ts) play the light patterns of packages/ui/motion/garland.ts (ANIMATIONS.md › "The
  garland's lights", D-t); the console's HeatMeter is the real Heat as a bar with its Phase zones. The captions name the
  pattern garlandLights picks for each value and mood. Captions in English (GLOSSARY.md); the meter's words are Catalan.
  `bulb-beat` and `beat-glide` (ANIMATIONS.md): one garland on each page pulses on a made-up beat that changes every 7 s,
  as songs do: 120 bpm, then 92 bpm reached on a landing 4 s ahead, then no beat (the idle pulse), round again; the pulse
  glides through each change (packages/ui/motion/beat-pulse.ts).
-->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import type { PhaseName, WinKind } from '@quina/protocol';
  import { garlandLights, type GarlandMood, type GarlandPattern } from '../../../packages/ui/motion/garland.ts';
  import HeatMeter from '../../console/components/HeatMeter.svelte';
  import { HEAT_BANDS } from '../../console/logic/engine-rules.ts';
  import { phaseZones } from '../../console/logic/phase-zones.ts';
  import Heat from '../../player/components/Heat.svelte';
  import { PLAYER_CONFIG } from '../../player/config.ts';
  import { STAGE } from '../../stage/config.ts';
  import { garlandLook } from '../../stage/model/garland.ts';
  import { Garland } from '../../stage/render/garland.ts';
  import { STAGE_ROOT_CLASS } from '../stage-garland.ts';
  import { BeatPulseDriver } from '../../../packages/ui/motion/beat-pulse.ts';
  import { HEAT_CALM, HEAT_COOL_MS, heatAt } from '../../../packages/rules/heat.ts';
  import { bulbPulseCss, sidePulseGrid, type BulbPulseCss } from '../../../packages/rules/beat-glide.ts';

  let { density }: { density: 'console' | 'phone' | 'projector' } = $props();
  const mode = untrack(() => density);

  /** What each pattern does (ANIMATIONS.md's table). */
  const PATTERN: Record<GarlandPattern, string> = {
    none: 'the lights out, nothing moves',
    breathe: 'each lamp fades 100 → 55 % and back at its own phase',
    wave: 'a swell of light rolls left to right',
    chase: 'the three-step chase: one bulb in three lit, running left to right',
    fire: 'the lamps flicker; flames behind every {n} bulb',
    party: 'the six party colours blink in three groups, stepping along',
    win: 'the party colours at 50 %, a burst of light running along the string',
  };
  /** The heats shown: one per level, mid-level. */
  const HEATS = [
    { name: 'cool', value: 0.15 },
    { name: 'warm', value: 0.38 },
    { name: 'hot', value: 0.62 },
    { name: 'very hot', value: 0.88 },
  ] as const;
  const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;
  /** A caption: the case, the pattern garlandLights picks and its period, and what it does. */
  function caption(what: string, heat: number, mood: GarlandMood, flameEvery: number): string {
    const lights = garlandLights(heat, mood);
    const does = PATTERN[lights.pattern].replace('{n}', flameEvery === 2 ? 'other' : `${flameEvery === 3 ? 'third' : `${flameEvery}th`}`);
    const flames = lights.fire && lights.pattern !== 'fire' ? `, with flames behind every ${flameEvery === 2 ? 'other' : 'third'} bulb` : '';
    return `${what}: ${lights.pattern === 'none' ? 'no pattern' : lights.pattern}${lights.periodMs ? `, ${seconds(lights.periodMs)}` : ''} (${does}${flames})`;
  }

  // ---- the beat (`bulb-beat`, `beat-glide`) ----
  /** The made-up songs' beats, one every BEAT_EVERY_MS, each reached on a landing BEAT_AHEAD_MS after it comes (null: no beat). */
  const BEATS = [120, 92, null] as const;
  const BEAT_EVERY_MS = 7000;
  const BEAT_AHEAD_MS = 4000;
  const BEAT_CAPTION = `on the beat (bulb-beat): ${BEATS.map((b) => (b === null ? 'no beat, the idle pulse' : `${b} bpm`)).join(', then ')}, a change every ${BEAT_EVERY_MS / 1000} s, gliding to each (to a landing ${BEAT_AHEAD_MS / 1000} s ahead)`;
  let beat = $state.raw<BulbPulseCss | null>(null);
  /** The projector's garlands on the beat. */
  const onBeat = new Set<Garland>();
  $effect(() => {
    const driver = new BeatPulseDriver((state, t) => {
      const css = bulbPulseCss(state, t);
      beat = css;
      for (const g of onBeat) g.pulse(css);
    });
    let i = 0;
    const next = () => {
      const bpm = BEATS[i++ % BEATS.length];
      driver.hear(bpm === null ? null : sidePulseGrid({ bpm, beatsPerBar: 4, downbeatMs: performance.now() + BEAT_AHEAD_MS }), Date.now());
    };
    next();
    const timer = setInterval(next, BEAT_EVERY_MS);
    return () => {
      clearInterval(timer);
      driver.stop();
    };
  });

  // ---- the phone's cool-down (`heat-cool`) ----
  const COOL_FROM = 0.88;
  /** A round very hot for COOL_AFTER_MS, over at 0, then calm a while: round again. */
  const COOL_AFTER_MS = 4000;
  const COOL_LOOP_MS = COOL_AFTER_MS + HEAT_COOL_MS + 4000;
  let coolingMs = $state(-COOL_AFTER_MS);
  const cooling = $derived(heatAt([{ value: HEAT_CALM, fromMs: 0, toMs: HEAT_COOL_MS }], coolingMs, COOL_FROM));
  $effect(() => {
    if (mode !== 'phone') return;
    const startedAt = performance.now();
    const timer = setInterval(() => (coolingMs = ((performance.now() - startedAt) % COOL_LOOP_MS) - COOL_AFTER_MS), PLAYER_CONFIG.tickMs);
    return () => clearInterval(timer);
  });

  // ---- the phone ----
  const PHONE: { caption: string; value: number | null; off?: boolean; party?: boolean; win?: boolean; beat?: boolean }[] = [
    { caption: caption(`idle · no Heat yet, the projector’s calm glow (Heat ${HEAT_CALM})`, HEAT_CALM, 'idle', PLAYER_CONFIG.garland.flameEvery), value: null },
    ...HEATS.map((h) => ({ caption: caption(`${h.name} · Heat ${h.value}`, h.value, 'live', PLAYER_CONFIG.garland.flameEvery), value: h.value })),
    { caption: caption('party · your song, Heat 0.62', 0.62, 'party', PLAYER_CONFIG.garland.flameEvery), value: 0.62, party: true },
    { caption: caption('win · a Celebration’s scene, Heat 0.62', 0.62, 'win', PLAYER_CONFIG.garland.flameEvery), value: 0.62, win: true },
    { caption: `${caption('win · very hot, Heat 0.88', 0.88, 'win', PLAYER_CONFIG.garland.flameEvery)}: no flames with the party colours (F66)`, value: 0.88, win: true },
    { caption: caption('off · offline, Heat 0.38', 0.38, 'off', PLAYER_CONFIG.garland.flameEvery), value: 0.38, off: true },
    { caption: `${caption('warm · Heat 0.38', 0.38, 'live', PLAYER_CONFIG.garland.flameEvery)}, ${BEAT_CAPTION}`, value: 0.38, beat: true },
    { caption: `${caption('very hot · Heat 0.88', 0.88, 'live', PLAYER_CONFIG.garland.flameEvery)}, ${BEAT_CAPTION}`, value: 0.88, beat: true },
  ];

  // ---- the projector ----
  const STAGE_CASES: { caption: string; heat: number; mood: 'live' | 'win'; beat?: boolean }[] = [
    { caption: caption(`calm · before a round’s first Heat (Heat ${HEAT_CALM})`, HEAT_CALM, 'live', STAGE.garland.flameEvery), heat: HEAT_CALM, mood: 'live' },
    ...HEATS.map((h) => ({ caption: caption(`${h.name} · Heat ${h.value}`, h.value, 'live', STAGE.garland.flameEvery), heat: h.value, mood: 'live' as const })),
    { caption: caption('win · the Celebration, Heat 0.62', 0.62, 'win', STAGE.garland.flameEvery), heat: 0.62, mood: 'win' },
    { caption: `${caption('win · the Celebration, very hot, Heat 0.88', 0.88, 'win', STAGE.garland.flameEvery)}: no flames with the party colours (F66)`, heat: 0.88, mood: 'win' },
    { caption: `${caption('cool · Heat 0.15', 0.15, 'live', STAGE.garland.flameEvery)}, ${BEAT_CAPTION}`, heat: 0.15, mood: 'live', beat: true },
    { caption: `${caption('hot · Heat 0.62', 0.62, 'live', STAGE.garland.flameEvery)}, ${BEAT_CAPTION}`, heat: 0.62, mood: 'live', beat: true },
  ];
  /** The stage's own garland DOM, painted before it is attached (so it doesn't ease in from cold). */
  function stageGarland(heat: number, mood: 'live' | 'win', onTheBeat = false) {
    return (node: HTMLElement) => {
      const garland = new Garland(STAGE.garland, Math.random);
      garland.paint(garlandLook(heat, mood));
      if (onTheBeat) {
        garland.pulse(untrack(() => beat));
        onBeat.add(garland);
      }
      node.append(garland.root);
      return () => {
        onBeat.delete(garland);
        garland.root.remove();
      };
    };
  }

  // ---- the console ----
  const ZONES = phaseZones(HEAT_BANDS);
  const METERS: { percent: number; phase: PhaseName; climbing: WinKind }[] = (ZONES ?? []).map((zone) => ({
    percent: Math.round(((zone.start + zone.end) / 2) * 100),
    phase: zone.phase,
    climbing: zone.phase === 'early' || zone.phase === 'mid' ? 'line' : 'bingo',
  }));
</script>

{#snippet cell(caption: string, body: Snippet)}
  <figure class="ds-gallery__cell">
    <div class="ds-gallery__stage" lang="ca">{@render body()}</div>
    <figcaption>{caption}</figcaption>
  </figure>
{/snippet}

<section class="ds-gallery__section" aria-labelledby="s-e2">
  <h2 id="s-e2">E2 · Garland, HeatMeter</h2>
  {#if mode === 'console'}
    <p class="ds-prose">
      The console shows the real Heat as a bar (HeatMeter): the ▼ points at it, a mark where each Phase starts (the engine’s
      Heat bands) and the Phase names under it, the current one bold. The label names the engine’s Phase, never one read off the
      bar. The phones and the projector show the Heat as the garland instead (on their pages).
    </p>
    <div class="ds-gallery__grid ds-gallery__grid--wide">
      {#each METERS as m (m.phase)}
        {#snippet b()}
          <div class="header__panel header__panel--round ds-e2__meter">
            <p class="header__round">Quina 3</p>
            <HeatMeter percent={m.percent} phase={m.phase} zones={ZONES} fixed={false} climbing={m.climbing} />
          </div>
        {/snippet}
        {@render cell(`${m.percent} %: the ${m.phase} zone, climbing to a ${m.climbing === 'line' ? 'Line' : 'Bingo'}`, b)}
      {/each}
    </div>
  {:else}
    <p class="ds-prose">
      The Heat as a garland of lights across the top, never a bar that fills (D-t): its colour and glow follow the value (the
      phone and the projector mix the same tones for the same Heat, garlandTones: cool to gold over its first half, gold to red
      over its second), and its
      lights play a pattern for the Heat’s level ({mode === 'phone' ? '13 bulbs on 2 swags, 390 px wide, stretched to the screen' : '34 bulbs on 4 swags across the boards’ 1440 px, centred on the screen with its wings past them on a wider one, hung from the screen’s top edge so every bulb shows whole (F5)'}).
      Only each bulb’s lamp moves, by opacity, on CSS keyframes (with motion allowed{mode === 'phone' ? ' and the phone’s data-motion="full"' : ''}),
      and on the song’s beat every halo swells and settles (bulb-beat), gliding through each change of song (beat-glide).
      Reduced motion: the lights stand still and still show the Heat.
    </p>
    {#if mode === 'phone'}
      <div class="ds-gallery__grid ds-gallery__grid--wide ds-e2__grid">
        {#each PHONE as p (p.caption)}
          {#snippet b()}
            <div class="ds-e2__phone"><Heat value={p.value} off={p.off} party={p.party} win={p.win} pulse={p.beat ? beat : null} /></div>
          {/snippet}
          {@render cell(p.caption, b)}
        {/each}
        {#snippet cool()}
          <div class="ds-e2__phone"><Heat value={cooling} calm={coolingMs >= 0} /></div>
        {/snippet}
        {@render cell(`the round ends (heat-cool): from very hot, Heat ${COOL_FROM}, the flames die down and the bulbs cool to the calm glow in ${HEAT_COOL_MS / 1000} s, breathing, and stay calm through the Break, the Intro and the end`, cool)}
      </div>
    {:else}
      <div class="ds-e2__stack">
        {#each STAGE_CASES as s (s.caption)}
          {#snippet b()}
            <div class="ds-e2__wide"><div class="ds-e2__projector {STAGE_ROOT_CLASS}" {@attach stageGarland(s.heat, s.mood, s.beat)}></div></div>
          {/snippet}
          {@render cell(s.caption, b)}
        {/each}
      </div>
      <p class="ds-gallery__note">The stage has no <code>party</code> (a phone’s own song) and no <code>off</code> (it has no offline look of its own), and no cool-down: its Break, Intro and end show no garland.</p>
    {/if}
  {/if}
</section>

<style>
  @layer app {
  /* The phone's garland in a box as wide as the phone, on the night sky (it is fixed to the screen's top in the app). */
  .ds-e2__grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 390px), 1fr));
  }

  .ds-e2__phone {
    position: relative;
    inline-size: 390px;
    max-inline-size: 100%;
    block-size: calc(var(--player-garland-height) + var(--space-4));
    overflow: hidden;
    border-radius: var(--radius-md);
    background-color: var(--color-night);
    background-image: var(--sky-stars);
    background-size: var(--sky-stars-size);
    background-position: var(--sky-stars-position);

    & :global(.heat) {
      position: absolute;
      top: 0;
    }
  }

  /* The projector's: the top of the screen's middle 1440 px, the hooks on its top edge (F5). */
  .ds-e2__stack {
    display: grid;
    gap: var(--space-6);
  }

  .ds-e2__wide {
    max-inline-size: 100%;
    overflow-x: auto;
  }

  .ds-e2__projector {
    position: relative;
    inline-size: 1440px;
    block-size: 136px;
    overflow: hidden;
    border-radius: var(--radius-md);
    background-color: var(--color-night);
    background-image: var(--sky-stars);
    background-size: var(--sky-stars-size);
    background-position: var(--sky-stars-position);
  }

  /* The console's header panel, at a header's width */
  .ds-e2__meter {
    max-inline-size: 34rem;
  }
  }
</style>
