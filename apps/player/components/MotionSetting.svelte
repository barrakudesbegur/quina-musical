<script lang="ts">
  // Ajustos › «Animacions»: how much moves on this phone (logic/motion.ts), «Totes», «Poques» or «Cap». It applies at once.
  // While the phone itself asks for less, there is nothing to pick: the row says «Cap» and why, as information (never a
  // greyed control that looks broken), and the player's own pick is back as soon as the phone stops asking.
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import { MOTION_CHOICES, type MotionAsk, type MotionChoice } from '../logic/motion.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';

  let { level, ask, auto = false, onchange }: { level: MotionChoice; ask: MotionAsk | null; /** The app stepped down by itself (logic/pace.ts). */ auto?: boolean; onchange: (motion: MotionChoice) => void } = $props();
  const uid = $props.id();
  const options = MOTION_CHOICES.map((id) => ({ id, label: S.motionChoice[id] }));
</script>

<li class="menu__row menu__row--motion" data-testid="motion-setting">
  <Icon name="motion" />
  <span class="menu__label" id="{uid}-label">{S.motionLabel}</span>
  {#if ask}
    <span class="menu__value">{S.motionChoice.none}</span>
    <span class="menu__why">{S.motionAsked[ask]}</span>
  {:else}
    <div class="menu__motion"><SegmentedControl {options} value={level} labelledby="{uid}-label" size="s" {onchange} /></div>
    {#if auto}<span class="menu__why" data-testid="motion-auto">{S.motionAuto}</span>{/if}
  {/if}
</li>
