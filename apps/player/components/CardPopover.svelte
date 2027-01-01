<script lang="ts">
  // A collapsed card opened (D289, board Mobil-Plegats-A-Graella ⑤): the whole card (CardPanel, the normal grid: never
  // «LÍNIA!» or «QUINA!») over the dimmed home. The native <dialog> shown modal (modern-web-guidance: dialog,
  // light-dismiss-a-dialog, platform-controls-dismiss-dialog): the top layer, the page inert, the focus kept inside and
  // given back to the tile; a tap outside (`closedby="any"`, Safari: lightDismiss), Esc and the phone's Back close it.
  // It stays open while songs land, so a player watching a card never loses it (the card updates in place).
  // Motion (ANIMATIONS.md `tile-open`, `tile-peek`): the card grows from the tile on its own layers
  // and folds back into the tile as it closes (here: device/card-morph.ts); `peek` opens it by
  // itself with a closing countdown (a ring that empties over the hold, and «Es tanca»), which a touch on the card
  // stops. Reduced motion: a fade, and never a peek.
  import { onMount } from 'svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import { lightDismiss } from '../../../packages/ui/components/top-layer.ts';
  import { touchRelease } from '../../../packages/ui/sounds/touch.ts';
  import { PLAYER } from '../actions.ts';
  import { PLAYER_CONFIG } from '../config.ts';
  import { morphCard } from '../device/card-morph.ts';
  import { inStep } from '../device/in-step.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { standUpPlace } from '../logic/desgraciat.ts';
  import { S } from '../strings.ts';
  import CardPanel from './CardPanel.svelte';

  let {
    app,
    cardId,
    origin,
    peek = false,
    morphs,
    onclosed,
  }: {
    app: PlayerApp;
    cardId: number;
    /** The tile it opens out of (and closes back into). */
    origin: HTMLElement | null;
    /** It opened by itself (`tile-peek`): it closes by itself after the hold, unless touched. */
    peek?: boolean;
    /** It opened as a morph from its tile and closes as one into it (motion allowed); else it fades. */
    morphs: boolean;
    /** It has closed: `byItself` when the peek's countdown ran out. */
    onclosed: (byItself: boolean) => void;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let card: HTMLElement | undefined = $state();
  /** The peek's countdown runs (until a touch on the card, or the end). */
  let counting = $state(false);
  let closing = false;
  // A manually opened card shares a scrollable dialog with Editar. The gaps inside
  // that dialog must dismiss just like its backdrop, only for a press and release there.
  let outsidePointer: number | null = null;
  let opening: Animation[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const index = $derived(app.playingViews.findIndex((v) => v.saved.id === cardId));
  const view = $derived(index >= 0 ? app.playingViews[index] : null);
  const playing = $derived(app.scene === 'play' && !app.paused ? (app.latest?.songId ?? null) : null);
  const FADE_MS = 200;

  onMount(() => {
    if (!dialog) return;
    dialog.showModal();
    // The focus rests on the card (its close button is the first stop for a keyboard or a screen reader).
    card?.focus({ preventScroll: true });
    touchRelease('drawerOpen');
    if (morphs && card && origin?.isConnected) opening = morphCard(card, origin, false);
    else if (card) opening = [card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, fill: 'backwards' })];
    if (peek) {
      counting = true;
      timer = setTimeout(() => void close(true), PLAYER_CONFIG.tileOpenMs + PLAYER_CONFIG.peekHoldMs);
    }
    const undoDismiss = lightDismiss(dialog, () => void close(false));
    // Its playing song's dashes in step with the tiles' under it (`cell-playing`).
    const el = dialog;
    requestAnimationFrame(() => inStep(el));
    return () => {
      clearTimeout(timer);
      for (const animation of opening) animation.cancel();
      undoDismiss();
    };
  });

  /** Morph back into the tile (a fade with reduced motion), then close and say so. */
  async function close(byItself: boolean): Promise<void> {
    if (closing || !dialog) return;
    closing = true;
    clearTimeout(timer);
    counting = false;
    if (!byItself) touchRelease('drawerClose');
    const finish = () => {
      dialog?.close();
      onclosed(byItself);
    };
    dialog.dataset.state = 'closing';
    // Reverse the running layers together, including a reduced-motion fade. Reversing at
    // time zero would start at the far end, flashing the fully open card.
    if (opening.some((animation) => animation.playState === 'running')) {
      if (opening[0]?.currentTime === 0) return finish();
      for (const animation of opening) animation.reverse();
    } else if (morphs && card && origin?.isConnected) {
      opening = morphCard(card, origin, true);
    } else if (card) {
      opening = [card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, fill: 'forwards' })];
    }
    await Promise.allSettled(opening.map(animation => animation.finished));
    finish();
  }

  /** A touch or keyboard interaction stops the preview's countdown. */
  function hold(): void {
    if (!counting) return;
    clearTimeout(timer);
    counting = false;
  }

  // A new song playing: its dashes join the tiles' step.
  $effect(() => {
    void playing;
    const el = dialog;
    if (!el) return;
    const raf = requestAnimationFrame(() => inStep(el));
    return () => cancelAnimationFrame(raf);
  });

  // The editor can remove or renumber the open card. Dismiss its empty dialog immediately
  // so focus can return to the new tile, even if the remaining cards still use tiles.
  $effect(() => {
    if (!view && dialog?.open && !closing) {
      dialog.close();
      onclosed(false);
    }
  });
</script>

<dialog
  class="card-pop"
  data-morph={morphs || undefined}
  bind:this={dialog}
  aria-label={view ? S.tileLabel(view.saved) : undefined}
  {...{ closedby: 'any' }}
  data-anim="tile-open"
  onpointerdown={e => { outsidePointer = !peek && e.button === 0 && e.target === dialog ? e.pointerId : null; }}
  onpointerup={e => { if (outsidePointer === e.pointerId && e.target === dialog) void close(false); }}
  oncancel={(e) => {
    e.preventDefault();
    void close(false);
  }}
>
  <!-- Its way out for screen readers (the focus starts here); a tap outside, Esc and Back close it too. -->
  <button type="button" class="card-pop__close visually-hidden" onclick={() => void close(false)}>{S.closeCard}</button>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="card-pop__card"
    bind:this={card}
    tabindex="-1"
    onpointerdown={hold}
    onkeydown={e => { if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') hold(); }}
  >
    {#if view}
      <CardPanel
        {view}
        catalog={app.catalog}
        catalogFailed={app.catalogFailed}
        fresh={app.freshMarks}
        stagger={0}
        fall={app.falls.get(view.saved.id) ?? null}
        standUp={standUpPlace(index, app.standUp)}
        {playing}
      />
    {/if}
  </div>
  {#if peek}
    <!-- Reserve the countdown's room before measuring the card and keep it when the player stops the timer. -->
    <p class="card-pop__countdown" data-anim="tile-peek" style:visibility={counting ? undefined : 'hidden'} style:--peek-hold="{PLAYER_CONFIG.peekHoldMs}ms" style:--peek-delay="{PLAYER_CONFIG.tileOpenMs}ms">
      <svg class="card-pop__arc" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle class="card-pop__arc-track" cx="12" cy="12" r="9" />
        <circle class="card-pop__arc-left" cx="12" cy="12" r="9" pathLength="100" />
      </svg>
      <span>{S.peekClosing}</span>
    </p>
  {/if}
  {#if view && !peek}
    <!-- Only an explicit tile tap offers editing. Even a held preview stays read-only. -->
    <Button
      {...PLAYER.editCard}
      class="card-pop__edit"
      aria-label={S.editCard(cardId)}
      aria-haspopup="dialog"
      onclick={() => { if (!closing) app.open({ kind: 'rename', cardId }); }}
    />
  {/if}
</dialog>
