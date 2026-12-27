<script lang="ts">
  import type { PhoneMotionMode } from '@quina/protocol';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import { MOTION_CHOICES, type MotionAsk, type MotionChoice } from '../logic/motion.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';

  interface Props {
    level: MotionChoice;
    mode: PhoneMotionMode;
    picked: MotionChoice | null;
    ask: MotionAsk | null;
    onchange: (motion: MotionChoice | null) => void;
  }
  let { level, mode, picked, ask, onchange }: Props = $props();
  const uid = $props.id();
  const choices = $derived(mode === 'auto' ? ['auto', ...MOTION_CHOICES] as const : MOTION_CHOICES);
  const options = $derived(choices.map((id) => ({ id, label: S.motionChoice[id], disabled: mode === 'few' && id === 'all' })));
  const automatic = $derived(mode === 'auto' && picked === null);
</script>

<li class="menu__row menu__row--motion" data-testid="motion-setting">
  <Icon name="motion" />
  <span class="menu__label" id="{uid}-label">{S.motionLabel}</span>
  {#if ask || mode === 'none'}
    <span class="menu__value">{S.motionChoice.none}</span>
    <span class="menu__why">{ask ? S.motionAsked[ask] : S.motionOff}</span>
  {:else}
    <div class="menu__motion">
      <SegmentedControl
        {options}
        weights={mode === 'auto' ? [1, 1.08, 1.4, 0.9] : null}
        value={automatic ? 'auto' : level}
        labelledby="{uid}-label"
        size="s"
        onchange={(id) => onchange(id === 'auto' ? null : id)}
      />
    </div>
    {#if mode === 'few'}
      <span class="menu__why">{S.motionLimited}</span>
    {:else if automatic}
      <span class="menu__why">{level === 'few' ? S.motionSlow : S.motionAuto}</span>
    {/if}
  {/if}
</li>
