<script lang="ts">
  // The Heat as a garland of lights across the top of every screen (ANIMATIONS.md `heat` and "The garland's lights",
  // D-t). Its colour and glow follow the value (eased on its own clock, so it never moves at a landing); its lights play
  // a pattern for the Heat's level, `party` while the landed song is the player's (`your-song`) and `win` in a
  // Celebration's scene. It never fills like a bar. Each bulb is its dark glass, a lamp (its halo and its light: the
  // only parts that move, by opacity) and its outline with the cap; its part in the pattern is set once as custom
  // properties, so the CSS keyframes run it with no JS per frame. With no Heat yet it is calm decoration, hidden from
  // screen readers. `calm`: no round is on, so it is that decoration whatever the value: as a round ends its lights go
  // straight to the calm breathing and the flames die down, while the value (the model's) cools the colour and the glow
  // (ANIMATIONS.md `heat-cool`). `off`: the phone is offline, so the lights go out.
  // `bulb-beat` (the user, 4 Dec 2026: "the light bulbs can be made animated to the beat?"): on top of the pattern, each
  // bulb's halo swells and brightens on every beat (one pulse a side, as `mark-bob`), from the phone's pulse (`pulse`:
  // device/pulse.svelte.ts, gliding through a change of song, the idle pulse with no beat); each halo's start time is
  // pinned as it starts, so they all pulse together. The pulse is set on the lamps' groups, not the whole garland: each
  // write (a few a second while it glides through a Spin) restyles everything under the element that holds it.
  import { PLAYER_CONFIG } from '../config.ts';
  import { garlandBulbs, garlandLayout, garlandLights, garlandTones, type GarlandBulb, type GarlandMood } from '../../../packages/ui/motion/garland.ts';
  import { HEAT_CALM } from '../../../packages/rules/heat.ts';
  import { GarlandClock } from '../../../packages/ui/motion/garland-clock.ts';
  import { pinToTimelineZero } from '../../../packages/ui/motion/beat-pulse.ts';
  import type { BulbPulseCss } from '../../../packages/rules/beat-glide.ts';
  import { pulseStyle } from '../logic/beat.ts';
  import { S } from '../strings.ts';

  let {
    value,
    calm = false,
    off = false,
    party = false,
    win = false,
    pulse = null,
    clockOffsetMs = 0,
  }: { value: number | null; calm?: boolean; off?: boolean; party?: boolean; win?: boolean; pulse?: BulbPulseCss | null; clockOffsetMs?: number } = $props();
  const pulseCss = $derived(pulse && !off ? pulseStyle(pulse) : null);
  const shape = PLAYER_CONFIG.garland;
  const layout = garlandLayout(shape);
  const bulbs = garlandBulbs(shape.bulbs, shape.flameEvery);
  const patterns = new GarlandClock();
  let wire: HTMLDivElement;
  $effect(() => patterns.update(wire, Date.now() + clockOffsetMs));
  /** The `party` pattern blinks these groups (3 animated elements); the other patterns move each lamp. */
  const GROUPS = [0, 1, 2] as const;
  // With no Heat yet, the projector's calm glow; the tones are the projector's mapping (garlandTones), so a phone's bulbs
  // are the colour of the projector's at the same Heat.
  const shown = $derived(value ?? HEAT_CALM);
  const tones = $derived(garlandTones(shown));
  /** No Heat to tell: decoration. */
  const idle = $derived(calm || value === null);
  const mood: GarlandMood = $derived(off ? 'off' : party ? 'party' : win ? 'win' : idle ? 'idle' : 'live');
  const lights = $derived(garlandLights(shown, mood));
  /** A bulb's place on the wire and in the pattern, the same on each of its pieces. */
  const place = (bulb: GarlandBulb) => {
    const light = layout.lights[bulb.index];
    return `--x:${light.x};--y:${light.y}px;--tilt:${light.angle}deg;--i:${bulb.index};--seed:${bulb.seed}`;
  };
</script>

<div
  bind:this={wire}
  class="heat"
  data-testid="heat"
  data-heat={value === null ? '' : value.toFixed(3)}
  data-level={lights.level}
  data-state={off ? 'off' : idle ? 'idle' : 'live'}
  data-pattern={lights.pattern}
  data-palette={lights.palette}
  data-fire={lights.fire ? 'on' : 'off'}
  style:--heat={shown.toFixed(3)}
  style:--heat-warm={tones.warm}
  style:--heat-hot={tones.hot}
  style:--period="{lights.periodMs}ms"
  style:--n={bulbs.length}
  onanimationstart={(e) => {
    pinToTimelineZero(e, 'player-garland-beat');
    patterns.started(e);
  }}
  role={idle ? undefined : 'img'}
  aria-label={idle ? undefined : `${S.heatTitle}: ${S.heatLevel[lights.level]}`}
  aria-hidden={idle ? 'true' : undefined}
>
  <svg class="heat__wire" viewBox="0 0 {shape.width} {shape.height}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d={layout.wire} vector-effect="non-scaling-stroke" />
  </svg>
  <!-- Each bulb's pieces in layers, bottom first: its flame, its glass, its lamp (in its third's group, so `party` can
       blink a group by one opacity) and its outline. One layer per piece keeps every halo above every glass and
       under every outline, and dims only the light, never the ink. -->
  <div class="heat__garland" aria-hidden="true">
    <div class="heat__layer heat__flames">
      {#each bulbs as bulb (bulb.index)}
        {#if bulb.flame}<span class="heat__flame" style={place(bulb)}></span>{/if}
      {/each}
    </div>
    <div class="heat__layer">
      {#each bulbs as bulb (bulb.index)}
        <span class="heat__piece heat__glass" data-tone={bulb.step} data-party={bulb.party} style={place(bulb)}></span>
      {/each}
    </div>
    {#each GROUPS as group (group)}
      <div
        class="heat__layer heat__group"
        style:--step={group}
        data-beat={pulseCss ? '' : undefined}
        style:--pulse-period={pulseCss?.period}
        style:--pulse-delay={pulseCss?.delay}
        style:--sweep-period={pulse && !off ? pulse.sweep.periodMs + 'ms' : undefined}
        style:--sweep-delay={pulse && !off ? pulse.sweep.delayMs + 'ms' : undefined}
      >
        {#each bulbs as bulb (bulb.index)}
          {#if bulb.step === group}
            {#each ['halo', 'light'] as part (part)}
              <span
                class="heat__piece heat__lamp heat__lamp--{part}"
                data-tone={bulb.step}
                data-party={bulb.party}
                data-dim={bulb.index % 4 === 1 ? '' : undefined}
                style={place(bulb)}
              ></span>
            {/each}
          {/if}
        {/each}
      </div>
    {/each}
    <div class="heat__layer">
      {#each bulbs as bulb (bulb.index)}
        <span class="heat__piece heat__shell" style={place(bulb)}></span>
      {/each}
    </div>
  </div>
</div>
