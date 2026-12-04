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
  named by the sponsor's name. While the files arrive (ANIMATIONS.md › logo-reveal; sponsor-reveal.ts) the list shows
  its lines from the top as soon as every sticker in a line is read, each sticker's box at its own size with a quiet
  placeholder until its file has decoded, then the sticker fades in (SponsorSticker); a shown line never moves.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import IconButton from './IconButton.svelte';
  import { lightDismiss } from './top-layer.ts';
  import { CA } from '../i18n/ca.ts';
  import { imageSources } from '../data/media.ts';
  import SponsorSticker from './SponsorSticker.svelte';
  import { finalUploadScale, logoFile, readSticker, type LogoSticker } from './logo-sticker.ts';
  import { laidOut, shownOf } from './sponsor-reveal.ts';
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
  /** Bumped (once a frame at most) as files arrive: `files` reads them again. */
  let arrivals = $state(0);
  $effect(() => {
    const list = sponsors;
    let live = true;
    let frame = 0;
    for (const s of list) {
      if (!s.logo || readSticker(s.logo) !== undefined) continue;
      void logoFile(s.logo).then(() => {
        if (live && !frame)
          frame = requestAnimationFrame(() => {
            frame = 0;
            arrivals++;
          });
      });
    }
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  });
  /** Each sponsor's file as read: the file, null (no file, or it can't be read: its name plate), undefined (not yet).
   * Files the page read before are there in the list's first frame (a list mounted again lays them out at once). */
  const files = $derived.by((): (LogoSticker | null | undefined)[] => {
    void arrivals;
    return sponsors.map((s) => (s.logo ? readSticker(s.logo) : null));
  });
  /** The scale the files are at (1 as prepared; the upload's common factor), once later files can't change it. */
  const scale = $derived(finalUploadScale(files));
  /** How many sponsors, from the first, are laid out (sponsor-reveal.ts); none until the scale is known. */
  const ready = $derived(scale === null ? 0 : laidOut(files.map((f) => f !== undefined)));
  let listBox: HTMLUListElement | undefined = $state();
  let width = $state(0);
  /** How many of them show: all but the last line until the whole list is laid out (a row never wraps: all). */
  let visible = $state(0);
  $effect(() => {
    const count = ready;
    void width;
    if (!listBox) return;
    if (layout === 'row' || count >= sponsors.length) {
      visible = count;
      return;
    }
    // One read of the laid-out lines (after this frame's DOM writes), then the attributes are written.
    const items = [...listBox.children].slice(0, count);
    visible = shownOf(
      items.map((li) => (li instanceof HTMLElement ? li.offsetTop + li.offsetHeight / 2 : 0)),
      sponsors.length,
    );
  });
  const sizeOf = (s: LogoSticker | null) => phoneStickerSize(s, scale ?? 1, PHONE_STICKERS.flowMaxWidth);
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

<ul class="sponsor-list" data-layout={layout} aria-label={label} aria-busy={visible < sponsors.length || undefined} bind:this={listBox} bind:clientWidth={width}>
  {#each sponsors.slice(0, ready) as sponsor, i (`${sponsor.name}|${sponsor.logo}`)}
    <li data-held={i >= visible || undefined}>
      <SponsorSticker {sponsor} sticker={files[i] ?? null} size={sizeOf(files[i] ?? null)} label={CA.sponsors.show(sponsor.name)} onclick={() => show(i)} imgStyle={morph === 'tile' && open === i ? `view-transition-name: ${NAME}` : undefined} />
    </li>
  {/each}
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
