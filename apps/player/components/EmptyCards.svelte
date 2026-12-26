<script lang="ts">
  // The home's empty state (D290, 28 Nov; boards Mobil-Inici-Buit-*): no banner, a note and two floating pills, centred
  // in the view's free space (home.css). The note is handwritten, with an arrow to each pill (Scribble's marker): with its
  // earlier outlined capitals, the pills' own lettering, people tapped it instead of them (the user, 26 Dec, D688).
  // «Afegeix els teus cartrons», plural on purpose: a phone can follow several cards. «Escanejar el QR» is the main one
  // (the camera opens over «Afegir cartró» at once, `qr-scan`); «Escriure el número» opens «Afegir cartró» on its number
  // pad. While it shows, the floating «+ Cartró» doesn't (HomeFloats: 1+ cards), so the same action is never offered
  // twice. The arrows draw themselves on (`tile-scribble`); nothing takes the focus on load. When it shows:
  // logic/empty-cards.ts. `compact`: beside a Break's countdown and sponsors, the pills in a row.
  import Button from '../../../packages/ui/components/Button.svelte';
  import ScribbleArrow from '../../../packages/ui/components/ScribbleArrow.svelte';
  import { PLAYER } from '../actions.ts';
  import { S } from '../strings.ts';
  import './empty-cards.css';

  let { onscan, onwrite, compact = false }: { compact?: boolean; onscan: () => void; onwrite: () => void } = $props();
</script>

<div class="empty-cards scribble-set" data-compact={compact || undefined} data-anim="tile-scribble">
  <div class="empty-cards__note">
    <ScribbleArrow shape={compact ? 'short-left' : 'drop'} class="empty-cards__to-scan" />
    <h3 class="empty-cards__title scribble__words">{S.emptyTitle}</h3>
    {#if compact}<ScribbleArrow shape="short-right" />{/if}
  </div>
  <div class="empty-cards__actions">
    {#if !compact}<ScribbleArrow shape="round-right" class="empty-cards__to-write" />{/if}
    <Button {...PLAYER.emptyScan} size={compact ? 's' : PLAYER.emptyScan.size} label={compact ? S.emptyScanShort : PLAYER.emptyScan.label} class="empty-cards__scan" aria-label={S.qrButton} aria-haspopup="dialog" onclick={onscan} />
    <Button {...PLAYER.emptyWrite} label={compact ? S.emptyWriteShort : PLAYER.emptyWrite.label} class="empty-cards__write" aria-label={S.emptyWriteLabel} aria-haspopup="dialog" onclick={onwrite} />
  </div>
</div>
