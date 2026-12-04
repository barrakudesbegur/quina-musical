<!--
  G4 · SponsorList (the phone): every sponsor as its sticker (D309), the prepared file as it is, all at the phone's one
  zoom (D328, D336, D343: PHONE_STICKERS.zoom × the prepared files' size, whatever the upload's factor:
  sticker-zoom.ts phoneStickerSize) so their sizes stay in proportion; a very long one gets the flow's max width
  (`flowMaxWidth`), its aspect kept. `layout='grid'` («Col·laboren aquesta nit», D343 (b)): a
  centred wrapping flow, no tiles or cells, each row centred, the same gap both ways; `layout='row'`: one row that
  scrolls sideways (the Break and the end of the night, boards M31, M32, so 55 sponsors never push the player's cards
  down). A sponsor without a file shows its name plate. A tap opens the sticker larger in a modal dialog with the
  sponsor's name; it grows out of its place and shrinks back into it on close (ANIMATIONS.md › logo-open: a
  same-document view transition; reduced motion fades). The dialog is native (showModal, Esc, back, a tap outside),
  named by the sponsor's name.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import IconButton from './IconButton.svelte';
  import { lightDismiss } from './top-layer.ts';
  import { CA } from '../i18n/ca.ts';
  import { imageSources } from '../data/media.ts';
  import SponsorSticker from './SponsorSticker.svelte';
  import { logoStickers, readSticker, uploadScale, type LogoSticker } from './logo-sticker.ts';
  import type { SponsorLogo } from './sponsor-types.ts';
  import { PHONE_STICKERS, phoneStickerSize } from './sticker-zoom.ts';
  import './sponsors.css';

  let {
    sponsors,
    label = CA.sponsors.list,
    layout = 'grid',
  }: {
    sponsors: readonly SponsorLogo[];
    label?: string;
    /** grid: a centred wrapping flow, the page scrolls; row: one row that scrolls sideways, snapping, the next peeking. */
    layout?: 'grid' | 'row';
  } = $props();

  const uid = $props.id();
  const NAME = 'sponsor-logo';
  /** The files read since this list mounted, in order. */
  let loaded = $state<(LogoSticker | null)[] | null>(null);
  /** Every sponsor's file once all are read: since mount, else already by the page (a list mounted again draws them in
   * its first frame); null until then (the list waits, so the stickers never jump from name plates to files). */
  const stickers = $derived.by((): (LogoSticker | null)[] | null => {
    if (loaded) return loaded;
    const known = sponsors.map((s) => (s.logo ? readSticker(s.logo) : null));
    return known.every((k) => k !== undefined) ? known.map((k) => k ?? null) : null;
  });
  $effect(() => {
    const list = sponsors;
    let live = true;
    void logoStickers(list.map((s) => s.logo)).then((all) => {
      if (live) loaded = all;
    });
    return () => {
      live = false;
    };
  });
  /** The scale the files are at (1 as prepared; the upload's common factor). */
  const scale = $derived(stickers ? uploadScale(stickers) : 1);
  const sizeOf = (s: LogoSticker | null) => phoneStickerSize(s, scale, PHONE_STICKERS.flowMaxWidth);
  let dialog: HTMLDialogElement | undefined = $state();
  /** The sponsor shown in the dialog, and which tile it came from. */
  let open: number | null = $state(null);
  /** Which side of the morph carries the shared name: the tile (before opening, after closing) or the dialog. */
  let morph: 'tile' | 'dialog' | null = $state(null);
  const shown = $derived(open === null ? null : (sponsors[open] ?? null));
  const sources = $derived(shown?.logo ? imageSources(shown.logo) : null);

  type Transition = { finished: Promise<void> };
  const startViewTransition = (update: () => Promise<void>): Transition | null => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    return 'startViewTransition' in document && !reduced ? document.startViewTransition(update) : null;
  };

  async function show(index: number): Promise<void> {
    open = index;
    morph = 'tile';
    await tick();
    const transition = startViewTransition(async () => {
      morph = 'dialog';
      await tick();
      dialog?.showModal();
    });
    if (!transition) {
      morph = null;
      await tick();
      dialog?.showModal();
      return;
    }
    await transition.finished.catch(() => {});
    morph = null;
  }

  // A tap outside closes it where `closedby` is missing (Safari), as the Sheet and the Dialog do.
  $effect(() => (dialog ? lightDismiss(dialog, () => void hide()) : undefined));

  /** Closed without hide() (a second Esc the browser didn't let us intercept): no morph, just tidy up. */
  let closing = false;
  function closed(): void {
    if (closing) return;
    morph = null;
    open = null;
  }

  /** ✕, Esc, back or a tap outside: the logo shrinks back into its tile, then the dialog is gone. */
  async function hide(): Promise<void> {
    if (!dialog?.open || closing) return;
    closing = true;
    morph = 'dialog';
    await tick();
    document.documentElement.dataset.logoClosing = '';
    const transition = startViewTransition(async () => {
      dialog?.close();
      morph = 'tile';
      await tick();
    });
    if (transition) await transition.finished.catch(() => {});
    else dialog?.close();
    delete document.documentElement.dataset.logoClosing;
    morph = null;
    open = null;
    closing = false;
  }
</script>

<ul class="sponsor-list" data-layout={layout} aria-label={label}>
  {#if stickers}
    {#each sponsors as sponsor, i (`${sponsor.name}|${sponsor.logo}`)}
      <li>
        <SponsorSticker {sponsor} sticker={stickers[i] ?? null} size={sizeOf(stickers[i] ?? null)} label={CA.sponsors.show(sponsor.name)} onclick={() => show(i)} imgStyle={morph === 'tile' && open === i ? `view-transition-name: ${NAME}` : undefined} />
      </li>
    {/each}
  {/if}
</ul>

<dialog
  bind:this={dialog}
  class="logo-dialog"
  closedby="any"
  aria-labelledby="{uid}-name"
  data-morph={morph ? '' : undefined}
  oncancel={(e) => {
    e.preventDefault();
    void hide();
  }}
  onclose={closed}
>
  {#if shown}
    <IconButton class="logo-dialog__close" icon="close" label={CA.sponsors.close} variant="bare" onclick={hide} />
    {#if sources}
      <picture class="logo-tile__picture">
        {#if sources.jxl}<source type="image/jxl" srcset={sources.jxl} />{/if}
        <img class="logo-dialog__logo" src={sources.src} alt="" decoding="async" style:view-transition-name={morph === 'dialog' ? NAME : undefined} />
      </picture>
    {/if}
    <h1 class="logo-dialog__name" id="{uid}-name">{shown.name}</h1>
  {/if}
</dialog>
