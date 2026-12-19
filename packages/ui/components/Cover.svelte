<!--
  D4 · Cover: a song's cover art, one component for the phone and the console (components-v2.md § 5); the projector
  builds the same markup with cover.ts › coverElement and shares cover.css.

  Props say what it draws: `songId` (null = no song: the Hold's music), `src` (a music track's own cover, a JPEG at a path
  the state names, F23: drawn instead of a song's), `size` (a step of the ladder, any px, or none:
  the context sizes it), `alt` (decorative by default: the title sits beside it), `fallback` (a navy tile with a note,
  or the surface's own empty box), `blurred` (the phone's drum while it turns; set once, never animated), and `morph`
  (the console's next-to-now hook), and `eager` (load it now, before the rest, even out of view: the drum's next song).
  A file that fails is asked for again, as a JPEG, after a few seconds (17 Dec: one lost request left a card back for the
  whole round). JPEG XL with a JPEG fallback where the app's provider says the server has it
  (`provideDs({ covers })`, R2-Q28: never WebP). Native attributes and `class` pass through to the root.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { COVER_RETRY_MS, coverFiles, coverPx, type CoverFallback, type CoverSize } from './cover.ts';
  import { useDs } from './providers.ts';
  import './cover.css';

  interface Props extends Omit<HTMLAttributes<HTMLSpanElement>, 'class'> {
    songId: number | null;
    src?: string | null;
    size?: CoverSize | number | null;
    alt?: string;
    fallback?: CoverFallback;
    blurred?: boolean;
    morph?: string | null;
    eager?: boolean;
    class?: string;
  }

  let { songId, src = null, size = null, alt = '', fallback = 'note', blurred = false, morph = null, eager = false, class: className = '', ...rest }: Props = $props();

  const { covers } = useDs();
  // A <source> assigned in an inert template can leave Chromium tracking its image
  // after removal, retaining an entire closed card. Mount the JXL picture in the
  // live document, with both candidates together so we don't fetch the JPEG first.
  let mounted = $state(false);
  onMount(() => { mounted = true; });
  const files = $derived(src !== null ? coverFiles({ src }, covers) : songId === null ? null : coverFiles(songId, covers));
  const px = $derived(coverPx(size));
  /** The file that failed, how many times, and whether it waits for its next try; a new song starts afresh. */
  let failed = $state.raw<{ jpg: string; times: number; waiting: boolean } | null>(null);
  const failure = $derived(files !== null && failed?.jpg === files.jpg ? failed : null);
  const missing = $derived(files === null || failure?.waiting === true);
  const onerror = (event: Event & { currentTarget: Element }): void => {
    // A slow request can fail after this tile was replaced. Only retry the
    // file on the original, still-mounted image.
    const image = event.currentTarget;
    const jpg = image.getAttribute('src');
    if (!image.isConnected || !jpg) return;
    failed = { jpg, times: failed?.jpg === jpg ? failed.times + 1 : 1, waiting: true };
  };
  $effect(() => {
    const f = failure;
    if (!f?.waiting) return;
    const timer = setTimeout(() => (failed = { ...f, waiting: false }), COVER_RETRY_MS[Math.min(f.times, COVER_RETRY_MS.length) - 1]);
    return () => clearTimeout(timer);
  });
</script>

<span
  {...rest}
  class="cover {className}"
  data-size={typeof size === 'string' ? size : px !== null ? 'px' : undefined}
  data-state={missing ? 'missing' : 'ok'}
  data-fallback={fallback}
  data-blurred={blurred || undefined}
  data-morph={morph ?? undefined}
  style:--cover-px={px}
  role={alt && !missing ? 'img' : undefined}
  aria-label={alt && !missing ? alt : undefined}
  aria-hidden={alt ? undefined : 'true'}
>
  {#if files && !missing && (!files.jxl || mounted)}
    {#key files.jpg}
      <picture class="cover__picture">
        {#if files.jxl && !failure}<source type="image/jxl" srcset={files.jxl} />{/if}
        <img class="cover__img" src={files.jpg} alt="" loading={eager ? 'eager' : 'lazy'} fetchpriority={eager ? 'high' : undefined} decoding="async" draggable="false" {onerror} />
      </picture>
    {/key}
  {/if}
  <svg class="cover__note" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M9 18V5l11-2v13" /><path d="M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" /><path d="M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />
  </svg>
</span>
