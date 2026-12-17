<!-- A tool's button with its key drawn on it: the design system's Button, and the same action as the key (keys.ts). -->
<script lang="ts">
  import Button from '../../../../../packages/ui/components/Button.svelte';
  import type { ButtonColor, ButtonSize, ButtonVariant, IconName } from '../../../../../packages/ui/components/types.ts';

  interface Props {
    label: string;
    /** The key as drawn («⇧ ←»), and as `aria-keyshortcuts` says it («Shift+ArrowLeft»). */
    keys?: string | null;
    shortcut?: string;
    color?: ButtonColor;
    variant?: ButtonVariant;
    size?: ButtonSize;
    icon?: IconName | null;
    pressed?: boolean;
    disabled?: boolean;
    busy?: boolean;
    /** More words on hover. */
    title?: string;
    onclick: () => void;
    'data-testid'?: string;
  }

  let { label, keys = null, shortcut, color = 'navy', variant = 'solid', size = 'xs', icon = null, pressed, disabled = false, busy = false, title, onclick, 'data-testid': testid }: Props = $props();
</script>

<Button {label} {color} {variant} {size} {icon} {pressed} {disabled} {busy} {title} {onclick} sound={null} aria-keyshortcuts={shortcut} data-testid={testid} class="key-button">
  {#if keys}<kbd class="key" aria-hidden="true">{keys}</kbd>{/if}
</Button>
