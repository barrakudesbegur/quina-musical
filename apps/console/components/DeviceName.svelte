<script lang="ts">
  import { guardPickerDismissal } from '../../../packages/ui/components/picker-dismiss.ts';
  import { getConsole } from '../context.ts';
  import { CONSOLE } from '../config.ts';
  import { holderName, consoleIds, isOwnId } from '../logic/two-level-lock.ts';
  import { onDestroy } from 'svelte';
  import type { IconName } from '../../../packages/ui/components/types.ts';
  const model = getConsole();
  let label = $state(model.label ?? '');
  let timer: ReturnType<typeof setTimeout>;
  function save() {
    clearTimeout(timer);
    model.setLabel(label);
  }
  function type() {
    clearTimeout(timer);
    timer = setTimeout(save, CONSOLE.autosave.textMs);
  }
  onDestroy(save);
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  const uid = $props.id();
  let menu: HTMLDivElement;
  const icons: IconName[] = ['tablet', 'keyboard', 'phone', 'tablet', 'phone', 'keyboard'];
  const presets = icons.map((icon, i) => [CONSOLE.labelPresets[i], icon] as const);
  const picked = $derived(presets.findIndex(([value]) => value === label));
  const occupied = $derived(
    [...consoleIds(model.show.clients)].filter((id) => !isOwnId(id, model.clientId)).map((id) => holderName(id, CONSOLE.labelPresets)),
  );
  function assign(name: string) {
    label = name;
    save();
    if ('showPopover' in HTMLElement.prototype) menu.hidePopover();
  }
</script>

<div class="device-name">
  <TextField
    label="Nom"
    class="short-field side-label"
    id="label"
    name="deviceName"
    maxlength={CONSOLE.labelMaxLength}
    oninput={type}
    onblur={save}
    onkeydown={(e) => {
      if (e.key === 'Enter') e.currentTarget.blur();
    }}
    autocomplete="off"
    enterkeyhint="done"
    bind:value={label}
  >
    {#snippet suffix()}<button type="button" class="text-field__clear open-names" aria-label="Noms suggerits" popovertarget={uid}>
        <Icon name="chevron-right" alone />
      </button>{/snippet}
  </TextField>
  <div
    id={uid}
    data-anim="picker"
    class="flyout choice-pop name-picker"
    style:--picked={picked < 0 ? 0.5 : (picked + 0.5) / presets.length}
    popover="auto"
    {@attach guardPickerDismissal}
    bind:this={menu}
  >
    <div class="choice-list">
      {#each presets as [name, icon]}
        {@const used = occupied.includes(name)}
        <button type="button" aria-pressed={label === name} onclick={() => assign(name)}>
          <Icon name={icon} /><b>{name}</b>
          <Chip
            size="s"
            color={name === label ? 'gold' : used || !model.show.connected ? 'grey' : 'green'}
            label={name === label ? 'Aquí' : used ? 'En ús' : !model.show.connected ? '—' : 'Lliure'}
          />
        </button>
      {/each}
    </div>
  </div>
</div>
