<script lang="ts">
  import { guardPickerDismissal } from '../../../packages/ui/components/picker-dismiss.ts';
  import { CELEBRATION_CHOICES, type CelebrationMusic } from '@quina/protocol';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import { S } from '../strings.ts';
  import { getConsole } from '../context.ts';
  import type { IconName } from '../../../packages/ui/components/types.ts';
  let { kind }: { kind: 'line' | 'bingo' } = $props();
  const model = getConsole();
  const name = $derived(kind === 'line' ? 'Línia' : 'Quina');
  const field = $derived(kind === 'line' ? 'lineMusic' : 'bingoMusic');
  const value = $derived(model.show.state?.game[field] ?? (kind === 'line' ? 'winningSong' : 'victory'));
  const disabled = $derived(!model.can('setGame'));
  const pick = (choice: CelebrationMusic) => model.act('setGame', { [field]: choice });
  const uid = $props.id();
  const icons: Record<CelebrationMusic, IconName> = { winningSong: 'rosette', lastReveal: 'eye', victory: 'trophy', holdMusic: 'music' };
  const native = CSS.supports('appearance: base-select') && CSS.supports('selector(::picker(select))');
  let menu = $state<HTMLDivElement>();
</script>

<div class="music-choice" style:--picked={(CELEBRATION_CHOICES.indexOf(value) + 0.5) / CELEBRATION_CHOICES.length}>
  <label for={uid}><Icon name="music" />{name}</label>
  {#if native}
    <select
      class="choice-trigger"
      data-anim="picker"
      id={uid}
      {name}
      {value}
      onchange={(e) => pick(e.currentTarget.value as CelebrationMusic)}
      {disabled}
    >
      <button type="button" {disabled}><selectedcontent></selectedcontent><Icon name="chevron-right" /></button>
      {#each CELEBRATION_CHOICES as key}
        <option value={key}><Icon name={icons[key]} />{S.celebration.short[key]}</option>
      {/each}
    </select>
  {:else}
    <button class="choice-trigger select-face" type="button" id={uid} {disabled} popovertarget={uid + '-list'}>
      {#key value}<Icon name={icons[value]} />{/key}{S.celebration.short[value]}<Icon name="chevron-right" />
    </button>
    <div class="flyout choice-pop" data-anim="picker" popover="auto" {@attach guardPickerDismissal} bind:this={menu} id={uid + '-list'}>
      <div class="choice-list">
        {#each CELEBRATION_CHOICES as key}
          <button
            {disabled}
            aria-pressed={key === value}
            onclick={() => {
              pick(key);
              if ('showPopover' in HTMLElement.prototype) menu?.hidePopover();
            }}
          >
            <Icon name={icons[key]} />{S.celebration.short[key]}{#if key === value}<Icon name="check" />{/if}
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>
