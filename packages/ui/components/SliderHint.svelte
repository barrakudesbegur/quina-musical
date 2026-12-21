<!-- During an audition activation plays the channel. Otherwise a tap shows its explanation. -->
<script lang="ts">
  import { onMount } from 'svelte';

  let { id, label, hint, action }: {
    id: string;
    label: string;
    hint: string;
    action?: { label: string; run: () => void };
  } = $props();

  let tip: HTMLSpanElement;
  let trigger: HTMLButtonElement;
  onMount(() => fallback(trigger));
  let open = $state(false);

  function activate() {
    if (!action) return;
    if (open) tip.hidePopover();
    action.run();
  }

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

<button type="button" data-touch="none" class="slider__label" aria-label={action?.label}
  aria-describedby={action ? id : undefined} aria-expanded={action ? undefined : open}
  {...{ interestfor: id }} popovertarget={action ? undefined : id} popovertargetaction={action ? undefined : 'show'}
  onclick={activate} bind:this={trigger}>{label}</button>
<span {id} class="slider-hint" role="tooltip" popover="hint" bind:this={tip}
  onbeforetoggle={() => { if (tip.popover === 'manual') tip.popover = 'auto'; }}
  ontoggle={event => open = event.newState === 'open'}>{hint}</span>

<style>
  @layer components {
    .slider__label {
      interest-delay-start: 350ms;
      interest-delay-end: 180ms;
    }
    .slider-hint {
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
      .slider-hint {
        position-area: block-start span-inline-end;
        position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
        inset: auto;
        margin: 4px 0;
      }
    }
    @supports not selector(:popover-open) {
      .slider-hint { display: none; }
    }
  }
</style>
