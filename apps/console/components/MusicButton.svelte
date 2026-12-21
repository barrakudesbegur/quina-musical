<!-- One transport control for a local playlist or Spotify. The show Pause stays on the large control. -->
<script lang="ts">
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import { HoldGesture } from '../../../packages/ui/components/hold/gesture.svelte.ts';
  import { TWO_LEVEL_IDLE, twoLevel, twoLevelProgress, type TwoLevelState } from '../../../packages/ui/components/hold/two-level.ts';
  import { CONSOLE } from '../config.ts';
  import { S } from '../strings.ts';
  import Icon from '../../../packages/ui/icons/Icon.svelte';

  let { label, action, play, busy = false, disabled, ontap, onsilence }: {
    label: string;
    action?: string;
    play: boolean;
    busy?: boolean;
    disabled: boolean;
    ontap: () => void;
    onsilence?: () => void;
  } = $props();

  // During a show Pause, name the music action instead of showing another play triangle.
  const Button = $derived(action ? MiniButton : IconButton);
  let pressedLabel = '';
  const silenceLabel = $derived(action ? 'Silencia la música' : S.intervalMusic.silence);
  const description = $props.id();
  const config = $derived({ holdMs: CONSOLE.silenceHoldMs, canEscalate: !!onsilence });
  const hold = new HoldGesture<TwoLevelState>({
    idle: TWO_LEVEL_IDLE,
    usable: () => !disabled && !busy,
    pressing: (s) => s.phase !== 'idle',
    next: (s) => s.phase === 'pressing' && config.canEscalate ? 'frame' : null,
    progress: (s, at) => twoLevelProgress(s, at, config),
    step(state, event) {
      if (event.type === 'down' && state.phase === 'idle') pressedLabel = label;
      const result = twoLevel(state, event, config);
      if (result.actions.includes('escalate')) onsilence?.();
      // Letting go part way through a deliberate hold must never bring the loud track back.
      if (result.actions.includes('tap') && state.downAtMs !== null && event.atMs - state.downAtMs < CONSOLE.silenceHintMs) ontap();
      return result.state;
    },
  });
  const confirming = $derived(hold.progress * CONSOLE.silenceHoldMs >= CONSOLE.silenceHintMs);
  // Other consoles can change the current action while this button is held.
  $effect(() => {
    if (hold.state.phase === 'pressing' && label !== pressedLabel) cancel();
  });
  function cancel() {
    if (hold.state.phase !== 'idle') hold.feed({ type: 'cancel', atMs: performance.now() });
  }
  function inside(e: PointerEvent) {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
  }
</script>

<svelte:window onblur={cancel} onkeydown={(e) => { if (e.key === 'Escape') cancel(); }} />

<span class="music-control">
  <Button
    size="s" color={confirming ? 'red' : action ? 'grey' : play ? 'gold' : 'grey'}
    {...action
      ? { icon: 'music' as const, label: action, 'aria-label': label, title: label, 'aria-busy': busy }
      : { label, stretch: true, tooltip: true, busy, pattern: play && !confirming ? 'stripes' as const : 'none' as const,
          icon: confirming ? 'speaker-mute' as const : play ? 'play' as const : 'pause' as const }}
    disabled={disabled || busy}
    aria-describedby={config.canEscalate ? description : undefined}
    data-testid="music-toggle"
    {...hold.handlers}
    onpointerdown={(e) => {
      if (!e.isPrimary || e.button !== 0) return;
      // WebKit blurs a keyboard-focused button on mousedown. Keep that blur from cancelling this new press.
      if (e.pointerType === 'mouse' && e.currentTarget === document.activeElement) e.preventDefault();
      hold.handlers.onpointerdown(e);
    }}
    onpointermove={(e) => { if (e.isPrimary && hold.state.phase === 'pressing' && !inside(e)) cancel(); }}
    onpointerup={(e) => { if (e.isPrimary && e.button === 0) inside(e) ? hold.handlers.onpointerup() : cancel(); }}
    onlostpointercapture={cancel}
    {@attach hold.attach}
  />
  <span hidden id={description}>{action ? 'Mantén premut 1,5 segons per silenciar la música sense acabar la pausa.' : S.intervalMusic.hold}</span>
  {#if confirming}
    <span class="silence" data-anim="music-silence">
      <span><Icon name="speaker-mute" />{silenceLabel}</span>
      <progress aria-label={silenceLabel} value={hold.progress} max="1"></progress>
    </span>
  {/if}
</span>

<style>
  @layer app {
    .music-control {
      flex: 1 1 0;
      display: flex;
      min-inline-size: 0;
      touch-action: manipulation;
      -webkit-touch-callout: none;
      user-select: none;
    }
    .music-control :global(.mini-button) {
      --mini-pad: 4px;
      --ds-drop: var(--music-drop);
      width: 100%;
      min-width: 0;
      --mini-label: 14px;
      --mini-gap: 4px;
      --mini-icon: 16px;
    }
    @container (inline-size < 22rem) {
      .music-control :global(.mini-button .icon) { display:none; }
    }
    .silence {
      pointer-events: none;
      position: absolute;
      inset: 0 0 auto;
      height: var(--music-control);
      display: grid;
      gap: 3px;
      padding: 4px 8px;
      align-content: center;
      background: var(--color-night);
      color: var(--color-snow);
      border-radius: var(--radius-md);
      font-size: var(--text-sm);
      font-weight: var(--font-weight-strong);
    }
    .silence span { display: flex; justify-content: center; align-items: center; gap: var(--space-1); }
    progress {
      width: 100%;
      height: 6px;
      border: none;
      border-radius: var(--radius-pill);
      appearance: none;
      overflow: hidden;
      background: var(--color-ink-soft);
    }
    progress::-webkit-progress-bar { background: transparent; }
    progress::-webkit-progress-value { background: var(--color-gold); }
    progress::-moz-progress-bar { background: var(--color-gold); }
    @media (forced-colors: active) {
      progress { appearance: auto; }
    }
  }
</style>
