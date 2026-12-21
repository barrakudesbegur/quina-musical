<!-- The owning button retains its own activation. -->
<script lang="ts">
  import { onMount } from 'svelte';
  let { id, hint, trigger, onopen }: {
    id: string;
    hint: string;
    trigger?: HTMLButtonElement;
    onopen?: (open: boolean) => void;
  } = $props();

  let tip: HTMLSpanElement;
  onMount(() => trigger && fallback(trigger));

  // Older WebKit supports native popovers but not interest invokers. Preserve hover, focus,
  // tap and Escape there, and let the pointer travel onto the explanation.
  function fallback(button: HTMLButtonElement) {
    if ('interestForElement' in HTMLButtonElement.prototype || !('showPopover' in HTMLElement.prototype)) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let timer: ReturnType<typeof setTimeout>;
    const clear = () => clearTimeout(timer);
    const show = () => {
      clear();
      timer = setTimeout(() => {
        if (button.isConnected && !tip.matches(':popover-open')) {
          // The project's DOM typings predate the optional source used as the implicit anchor.
          (tip.showPopover as (options: { source: HTMLElement }) => void)({ source: button });
        }
      }, 350);
    };
    const leave = () => {
      clear();
      timer = setTimeout(() => {
        if (!button.matches(':focus-visible, :hover') && !tip.matches(':hover')) tip.hidePopover();
      }, 180);
    };
    button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show(); }, options);
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) show(); }, options);
    button.addEventListener('blur', leave, options);
    button.addEventListener('pointerleave', leave, options);
    button.addEventListener('click', clear, options);
    tip.addEventListener('pointerenter', clear, options);
    tip.addEventListener('pointerleave', leave, options);
    return () => { clear(); controller.abort(); };
  }
</script>

<span {id} class="control-hint" role="tooltip" popover="hint" bind:this={tip}
  onbeforetoggle={() => { if (tip.popover === 'manual') tip.popover = 'auto'; }}
  ontoggle={event => onopen?.(event.newState === 'open')}>{hint}</span>

<style>
  @layer components {
    :global(.slider__label[interestfor]), :global(.switch[interestfor]) {
      interest-delay-start: 350ms;
      interest-delay-end: 180ms;
    }
    .control-hint {
      width: max-content;
      max-inline-size: min(17rem, 100vw - 24px);
      border: none;
      border-radius: var(--radius-md);
      padding: var(--space-2) var(--space-3);
      background: var(--color-night);
      color: var(--color-snow);
      box-shadow: 0 4px 12px #18143333;
      font: 700 14px/1.35 var(--font-body);
      text-wrap: pretty;
    }
    @supports (position-area: block-start) {
      .control-hint {
        position-area: block-start span-inline-end;
        position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
        inset: auto;
        margin: 4px 0;
      }
    }
    @supports not selector(:popover-open) {
      .control-hint { display: none; }
    }
  }
</style>
