<!--
  G4 · SponsorList (the phone): every sponsor as its sticker (D309), the prepared file as it is, all at the phone's one
  zoom (D328, D336, D343: PHONE_STICKERS.zoom × the prepared files' size, whatever the upload's factor:
  sticker-zoom.ts phoneStickerSize) so their sizes stay in proportion; a very long one gets the flow's max width
  (`flowMaxWidth`), its aspect kept. `layout='grid'` («Col·laboren aquesta nit», D343 (b)): a
  centred wrapping flow, no tiles or cells, each row centred, the same gap both ways; `layout='row'`: one row that
  scrolls sideways (the Break and the end of the night, boards M31, M32, so 55 sponsors never push the player's cards
  down). A sponsor without a file shows its name plate. A tap opens the sticker larger in a modal dialog with the
  sponsor's name; it grows out of its place and shrinks back into it on close (SponsorDialog; ANIMATIONS.md ›
  logo-open). The phone's page after the night moves by itself and has no end: SponsorLoop. While the files arrive
  (ANIMATIONS.md › logo-reveal; sponsor-reveal.ts, sponsor-files.svelte.ts) the list shows its lines from the top as soon
  as every sticker in a line is read, each sticker's box at its own size with a quiet placeholder until its file has
  decoded, then the sticker fades in (SponsorSticker); a shown line never moves.
-->
<script lang="ts">
  import { CA } from '../i18n/ca.ts';
  import SponsorDialog from './SponsorDialog.svelte';
  import { SponsorFiles } from './sponsor-files.svelte.ts';
  import SponsorSticker from './SponsorSticker.svelte';
  import { shownOf } from './sponsor-reveal.ts';
  import type { SponsorLogo } from './sponsor-types.ts';
  import './sponsors.css';

  let {
    sponsors,
    label = CA.sponsors.list,
    layout = 'grid',
  }: {
    sponsors: readonly SponsorLogo[];
    label?: string;
    /** A wrapping flow, a horizontal strip, or a grid of logos with their names underneath. */
    layout?: 'grid' | 'row' | 'named';
  } = $props();

  const files = new SponsorFiles(() => sponsors);
  let listBox: HTMLUListElement | undefined = $state();
  let width = $state(0);
  /** How many of them show: all but the last line until the whole list is laid out (a row never wraps: all). */
  let visible = $state(0);
  $effect(() => {
    const count = files.ready;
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
  /** The tapped sticker, larger. */
  let dialog: SponsorDialog | undefined = $state();
</script>

<ul class="sponsor-list" data-layout={layout} aria-label={label} aria-busy={visible < sponsors.length || undefined} bind:this={listBox} bind:clientWidth={width}>
  {#each sponsors.slice(0, files.ready) as sponsor, i (`${sponsor.name}|${sponsor.logo}`)}
    <li data-held={i >= visible || undefined}>
      <SponsorSticker {sponsor} sticker={files.sticker(i)} size={files.size(i)} label={CA.sponsors.show(sponsor.name)} onclick={() => dialog?.show(sponsor, i)} imgStyle={dialog?.tileStyle(i)} />
      {#if layout === 'named' && files.sticker(i)}
        <!-- The button already names the sponsor. A missing logo uses the name plate instead. -->
        <span class="sponsor-list__name" aria-hidden="true">{sponsor.name}</span>
      {/if}
    </li>
  {/each}
</ul>

<SponsorDialog bind:this={dialog} />
