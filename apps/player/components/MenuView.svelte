<script lang="ts">
  import Button from '../../../packages/ui/components/Button.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import { PLAYER, PLAYER_ICONS, PLAYER_LINKS } from '../actions.ts';
  // The Ajustos drawer (D87; it was "Menú"; the J2 look, board Mobil-B-J2): the player's cards as plain rows, each
  // with its grip to reorder it (ANIMATIONS.md `card-reorder`; the home screen shows them in this order), its icon,
  // name and number, and its edit and remove buttons; "Afegir cartró"; the settings panel (the Sons switch,
  // ANIMATIONS.md `switch-toggle`; how much moves, MotionSetting; last year's card); "Esborrar les dades d'aquest mòbil". First among the settings,
  // installing the app (D221; ANIMATIONS.md `install-row`): Chrome's own dialog where it holds a prompt, the steps'
  // drawer on an iPhone, «App instal·lada» once installed, and no row where the browser can't install it. Then, while this
  // Game orders from the bar, «La teva taula» (D406; ordering/components/TableRow.svelte), which opens the table picker.
  // Then «Notificacions» (the user, 4 Dec 2026: NoticesSettings; «Avisos» until 5 Dec): the song pushes and, with the bar on, the orders'.
  // A card's drawers open over this one, and closing them comes back here.
  import { PLAYER_CONFIG } from '../config.ts';
  import { cardLabel } from '../logic/storage.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { S } from '../strings.ts';
  import CardMark from './CardMark.svelte';
  import Icon from './Icon.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import TableRow from '../ordering/components/TableRow.svelte';
  import { OrderPush, pushFor } from '../ordering/push.svelte.ts';
  import MotionSetting from './MotionSetting.svelte';
  import NoticesSettings from './NoticesSettings.svelte';
  import { fade } from 'svelte/transition';
  import './install.css';

  let { app }: { app: PlayerApp } = $props();
  /** Before a bar event is available, only the opt-in is saved. No fictitious customer is registered. */
  const orders = $derived(app.ordering.store ? pushFor(app.ordering.store) : app.songs.publicKey
    ? new OrderPush({ eventId: '', key: app.songs.publicKey, customer: () => null, refreshProof: async () => null })
    : null);
  $effect(() => {
    void orders?.start();
  });

  // Dragging a card by its grip: the row follows the finger, the rows it passes make room, and it lands on let go.
  let drag = $state<{ id: number; from: number; y0: number; dy: number; row: number; pointer: number } | null>(null);
  const target = $derived(drag ? Math.max(0, Math.min(app.data.cards.length - 1, drag.from + Math.round(drag.dy / drag.row))) : -1);
  function shiftOf(index: number): number {
    if (!drag || index === drag.from) return 0;
    if (drag.from < target && index > drag.from && index <= target) return -drag.row;
    if (drag.from > target && index >= target && index < drag.from) return drag.row;
    return 0;
  }

  function startDrag(e: PointerEvent, id: number, from: number): void {
    const li = (e.currentTarget as Element).closest('li');
    if (!li) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const gap = parseFloat(getComputedStyle(li.parentElement ?? li).rowGap) || 0;
    drag = { id, from, y0: e.clientY, dy: 0, row: li.getBoundingClientRect().height + gap, pointer: e.pointerId };
  }
  function moveDrag(e: PointerEvent): void {
    if (drag && e.pointerId === drag.pointer) drag.dy = e.clientY - drag.y0;
  }
  function endDrag(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { id } = drag;
    const to = target;
    drag = null;
    app.moveCard(id, to);
  }
  function keyMove(e: KeyboardEvent, id: number, index: number): void {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    app.moveCard(id, index + (e.key === 'ArrowUp' ? -1 : 1));
  }
</script>

<div class="menu">
  <section class="menu__cards" aria-labelledby="menu-cards">
    <h3 class="menu__heading" id="menu-cards">{S.myCards}</h3>
    {#if app.data.cards.length}
      <ul class="menu__card-list">
        {#each app.data.cards as card, i (card.id)}
          {@const who = cardLabel(card)}
          <li
            class="menu__card"
            data-anim="card-reorder"
            data-dragging={drag?.id === card.id ? 'true' : undefined}
            data-moving={drag && drag.id !== card.id ? 'true' : undefined}
            data-identity={card.color}
            style:--shift="{drag?.id === card.id ? drag.dy : shiftOf(i)}px"
          >
            <!-- The grip owns its gesture (data-own-gesture): a drag on it never drags the drawer (§8 Y3). -->
            <button
              type="button"
              class="menu__grip"
              data-own-gesture
              aria-label={S.moveLabel(who)}
              onpointerdown={(e) => startDrag(e, card.id, i)}
              onpointermove={moveDrag}
              onpointerup={endDrag}
              onpointercancel={endDrag}
              onkeydown={(e) => keyMove(e, card.id, i)}
            >
              <Icon name="grip" alone />
            </button>
            <span class="menu__card-mark"><CardMark identity={card.color} decorative /></span>
            {#if card.name}<span class="menu__card-name">{card.name}</span>{/if}
            <span class="menu__card-number">{S.cardNumber(card.id)}</span>
            <IconButton {...PLAYER_ICONS.cardEdit} label={S.editLabel(who)} class="menu__card-edit" aria-haspopup="dialog" onclick={() => app.open({ kind: 'rename', cardId: card.id })} />
            <IconButton {...PLAYER_ICONS.cardRemove} label={S.removeLabel(who)} class="menu__card-remove" aria-haspopup="dialog" onclick={() => app.open({ kind: 'remove', cardId: card.id })} />
          </li>
        {/each}
      </ul>
    {:else}
      <p class="menu__empty">{S.noCards}</p>
    {/if}
    {#if app.data.cards.length < PLAYER_CONFIG.maxCards}
      <Button {...PLAYER.addCardSmall} class="menu__add" aria-label={S.addCardLabel} aria-haspopup="dialog" onclick={() => app.open({ kind: 'pad' })} />
    {/if}
  </section>

  <ul class="menu__settings">
    {#if app.install.offer === 'installed'}
      <li class="menu__row menu__row--installed" data-anim="install-row">
        <span class="menu__row-content" in:fade={{ duration: 200 }}><Icon name="installed" /><span class="menu__label">{S.installed}</span></span>
      </li>
    {:else if app.install.offer !== 'none'}
      <li class="menu__row" data-anim="install-row">
        <button
          type="button"
          class="menu__row-button"
          aria-haspopup={app.install.offer === 'steps' ? 'dialog' : undefined}
          onclick={() => (app.install.offer === 'steps' ? app.open({ kind: 'install' }) : void app.install.prompt())}
        >
          <Icon name="install" />
          <span class="menu__label">{S.install}</span>
          <span class="menu__chevron"><Icon name="chevron" /></span>
        </button>
      </li>
    {/if}
    {#if app.ordering.store}
      <TableRow store={app.ordering.store} onopen={() => app.open({ kind: 'taula', context: 'settings' })} />
    {/if}
    <li class="menu__row menu__row--switch">
      <!-- The whole row is the switch (B1 `row`); it plays its own sound (PlayerApp.toggleSounds). -->
      <Switch icon={app.soundsOn ? 'speaker-loud' : 'speaker-mute'} label={S.soundsLabel} checked={app.soundsOn} sound={null} class="menu__switch" data-anim="switch-toggle" onchange={() => app.toggleSounds()} />
    </li>
    <MotionSetting level={app.motion} mode={app.motionMode} picked={app.data.motion} ask={app.motionAsk} onchange={(motion) => app.setMotion(motion)} />
    <li class="menu__row">
      <button type="button" class="menu__row-button" aria-haspopup="dialog" onclick={() => app.open({ kind: 'anyPassat' })}>
        <Icon name="clockBack" />
        <span class="menu__label">{S.legacyMenuTitle}</span>
        <span class="menu__chevron"><Icon name="chevron" /></span>
      </button>
    </li>
  </ul>

  <NoticesSettings
    songs={app.songs}
    {orders}
    onsongs={(on) => void app.songs.set(on, app.data.cards)}
    onorders={(on) => void orders?.set(on)}
    oninstall={() => app.open({ kind: 'install' })}
  />

  <TextLink {...PLAYER_LINKS.wipe} class="menu__wipe" aria-haspopup="dialog" onclick={() => app.open({ kind: 'wipe' })} />
</div>
