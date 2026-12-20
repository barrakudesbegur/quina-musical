<script lang="ts">
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  let {
    icon,
    children,
    ...rest
  }: { icon?: import('../../../packages/ui/components/types.ts').IconName; children: import('svelte').Snippet; [attr: string]: unknown } =
    $props();
</script>

<h2 {...rest}>
  {#if icon}<Icon name={icon} />{/if}{@render children()}<span class="heading-rule" aria-hidden="true"></span>
</h2>
