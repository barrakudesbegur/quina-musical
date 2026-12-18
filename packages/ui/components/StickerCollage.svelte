<!--
  G4 · StickerCollage (D285, D287, D312): a Celebration's sponsors as their stickers, spread out in its box by
  sticker-collage.ts around what the box holds (`obstacles`, in the box's px; F9), within the look's size and tilt
  thresholds; the same `seed` (the Celebration's key) draws the same collage. Each sponsor's `logo` is its prepared
  sticker file (D328), shown as it is at its natural size × the collage's one zoom (D336), packed by the hull of its
  alpha (logo-sticker.ts); a sponsor with no logo gets its name on a white sticker of the set's average size. The box
  is the space it may fill: it measures itself and packs again when its size changes. With `grow` it may grow downward
  to that height when even the floor needs more room; without it, only the first page shows. The projector builds the
  same markup in sticker-collage-dom.ts. Entry: sticker-collage.css. `area` narrows where they go inside the box and
  `sizes` overrides the look's fill and ceiling, as the projector's round intro does (apps/stage render/round-start.ts:
  smaller stickers round a 120 px name, one or two in a band under it).
-->
<script lang="ts">
  import { COLLAGE_LOOKS, stickerCollage, type Box, type Collage, type CollageLook, type CollageObstacle } from './sticker-collage.ts';
  import { logoStickers, stickerHull, type LogoSticker } from './logo-sticker.ts';
  import { keepFitted } from './fit-text.ts';
  import type { SponsorLogo } from './sponsor-types.ts';
  import './sticker-collage.css';

  let {
    sponsors,
    seed,
    look = 'phone',
    obstacles = [],
    grow = null,
    area = null,
    sizes = {},
    label,
  }: {
    sponsors: readonly SponsorLogo[];
    /** The Celebration's key: the same key, the same collage. */
    seed: string;
    look?: keyof typeof COLLAGE_LOOKS;
    /** What the stickers keep off, in the box's px (a title's corners, a nino's outline). */
    obstacles?: readonly CollageObstacle[];
    /** The tallest the box may grow to (px) when the floor needs it. */
    grow?: number | null;
    /** Where in the box they may go (px); null: the whole box. */
    area?: Box | null;
    /** The look's fill and ceiling, overridden. */
    sizes?: Partial<Pick<CollageLook, 'fill' | 'ceiling'>>;
    /** The group's accessible name («Patrocinadors del premi»). */
    label: string;
  } = $props();

  /** A name sticker's shape: the projector's tile, 240 × 150. */
  const NAME_ASPECT = 1.6;

  let width = $state(0);
  let height = $state(0);
  /** The box's height before it grew, so growing never feeds back into the packing. */
  let base = $state(0);
  let made: (LogoSticker | null)[] | null = $state(null);

  $effect(() => {
    const list = sponsors;
    let live = true;
    made = null;
    void logoStickers(list.map((s) => s.logo)).then((all) => {
      if (live) made = all;
    });
    return () => {
      live = false;
    };
  });

  const collage: Collage | null = $derived.by(() => {
    if (!made || !width || !base) return null;
    const items = sponsors.map((s, i) => {
      const sticker = made?.[i];
      return sticker ? { id: String(i), width: sticker.width, height: sticker.height, hull: stickerHull(sticker) } : { id: String(i), aspect: NAME_ASPECT };
    });
    return stickerCollage(items, {
      ...COLLAGE_LOOKS[look],
      ...sizes,
      region: area ?? { x: 0, y: 0, width, height: base },
      obstacles,
      seed,
      ...(grow ? { grow } : {}),
    });
  });
  const grew = $derived(!!collage && collage.height > base + 0.5);
  $effect(() => {
    if (!grew) base = height;
  });
  const gap = $derived(collage && collage.placed.length > 1 ? `${Math.min(look === 'projector' ? 110 : 80, (look === 'projector' ? 1000 : 700) / (collage.placed.length - 1))}ms` : undefined);
</script>

<div
  class="sticker-collage"
  role="group"
  aria-label={label}
  bind:clientWidth={width}
  bind:clientHeight={height}
  style:min-height={grew && collage ? `${collage.height}px` : undefined}
  style:--collage-gap={gap}
>
  {#if collage}
    {#each collage.placed as p (p.id)}
      {@const sponsor = sponsors[p.index]}
      {@const sticker = made?.[p.index] ?? null}
      {@const style = `left:${p.x - p.width / 2}px;top:${p.y - p.height / 2}px;width:${p.width}px;height:${p.height}px;--h:${p.height}px;--tilt:${p.rotation}deg;--turn:${p.rotation < 0 ? -8 : 8}deg;--order:${p.order};z-index:${p.order + 1}`}
      {#if sticker}
        <!-- the format the browser already read (logo-sticker.ts): from its cache -->
        <img class="sticker-collage__sticker" src={sticker.src} alt={sponsor.name} {style} draggable="false" />
      {:else}
        <span class="sticker-collage__sticker sticker-collage__name" {@attach (plate) => keepFitted(plate, plate.firstElementChild as HTMLElement)} role="img" aria-label={sponsor.name} {style}><span aria-hidden="true">{sponsor.name}</span></span>
      {/if}
    {/each}
  {/if}
</div>
