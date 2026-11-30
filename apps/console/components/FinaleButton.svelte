<!--
  «Final a l'escenari», the Desgraciat round's claim slot before its finale (D167, D184; logic/finale.ts finaleSlot): it
  opens the finalists' pad. Two sizes only (the user's F75, 30 Nov: "grow only when it becomes recomended (10 or less),
  and has the same size ... when grown, the icon should keep the original size"): the usual one while more than
  CONSOLE.finale.sizes.large stand, and from then down the grown one, the recommended action, with the «Recomanat» tag
  (its slot carries the gold ring, R1) and its words bigger on two lines, the podium icon at its usual size. Motion:
  ANIMATIONS.md › finale-button. Its own component so the DS page shows both sizes.
-->
<script lang="ts">
  import type { FinaleSize } from '../logic/finale.ts';
  import { ACTIONS } from '../actions.ts';
  import { S } from '../strings.ts';
  import PodiumIcon from './PodiumIcon.svelte';

  let { size, standing, disabled = false, onclick }: { size: FinaleSize; standing: number; disabled?: boolean; onclick?: () => void } = $props();
</script>

<button type="button" class="big-button finale-button" data-color={ACTIONS.claim.color} data-anim="press finale-button" data-size={size} data-testid="finale-start" {disabled} {onclick}>
  {#if size === 'large'}<span class="finale-button__tag">{S.finale.recommended}</span>{/if}
  <span class="finale-button__row"><PodiumIcon /><span class="big-button__label">{S.finale.start}</span></span>
  <span class="big-button__note">{size === 'normal' ? S.finale.startNote.normal : S.finale.startNote.large(standing)}</span>
</button>
