<!--
  G4 · SponsorDialog (the phone): a sponsor's sticker larger on white, with its name (ANIMATIONS.md › logo-open), for the
  lists of stickers (SponsorList, SponsorLoop). The list calls `show(sponsor, tile)` at a tap and puts `tileStyle(tile)` on
  each sticker's face: the logo grows out of that tile and shrinks back into it on close (a same-document view
  transition; reduced motion fades). `tile` is the list's own name for the sticker tapped. The dialog is native
  (showModal, Esc, back, a tap outside), named by the sponsor's name.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import IconButton from './IconButton.svelte';
  import { lightDismiss } from './top-layer.ts';
  import { CA } from '../i18n/ca.ts';
  import { imageSources } from '../data/media.ts';
  import type { SponsorLogo } from './sponsor-types.ts';
  import './sponsors.css';

  let {
    open = $bindable(false),
  }: {
    /** Out: a sponsor is shown, from the tap until the logo is back in its tile. */
    open?: boolean;
  } = $props();

  const uid = $props.id();
  const NAME = 'sponsor-logo';
  let dialog: HTMLDialogElement | undefined = $state();
  /** The sponsor shown in the dialog, and which tile it came from. */
  let shown = $state<SponsorLogo | null>(null);
  let from = $state<string | number | null>(null);
  /** Which side of the morph carries the shared name: the tile (before opening, after closing) or the dialog. */
  let morph: 'tile' | 'dialog' | null = $state(null);
  const sources = $derived(shown?.logo ? imageSources(shown.logo) : null);

  type Transition = { finished: Promise<void> };
  const startViewTransition = (update: () => Promise<void>): Transition | null => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || dialog?.closest("[data-motion='reduced']") != null;
    return 'startViewTransition' in document && !reduced ? document.startViewTransition(update) : null;
  };

  /** The inline style of a tile's face: the transition's name while the logo leaves it or comes back. */
  export function tileStyle(tile: string | number): string | undefined {
    return morph === 'tile' && from === tile ? `view-transition-name: ${NAME}` : undefined;
  }

  export async function show(sponsor: SponsorLogo, tile: string | number): Promise<void> {
    shown = sponsor;
    from = tile;
    open = true;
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
    shown = null;
    from = null;
    open = false;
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
    shown = null;
    from = null;
    open = false;
    closing = false;
  }
</script>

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
