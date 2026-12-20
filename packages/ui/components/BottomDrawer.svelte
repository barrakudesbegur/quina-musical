<script lang="ts">
  import './bottom-drawer.css';
  import { onMount } from 'svelte';
  let {
    children,
    onclose,
    initialInput = false,
    id = 'show-settings',
    label = 'Ajustos de la nit',
    kind = 'settings',
  }: {
    children: import('svelte').Snippet;
    onclose: () => void;
    initialInput?: boolean;
    id?: string;
    label?: string;
    kind?: 'settings' | 'winners';
  } = $props();
  let modal: HTMLDialogElement, panel: HTMLDivElement, handle: HTMLButtonElement;
  let track: { id: number; start: number; origin: number; dy: number; time: number; last: number; speed: number } | null = null;
  let distance = 0,
    exiting = $state(false),
    intro: Animation | undefined;
  const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function offset(y: number) {
    distance = Math.max(0, y);
    panel.style.transform = 'translateY(' + distance + 'px)';
    modal.style.setProperty('--dim', String(0.52 * (1 - Math.min(1, distance / Math.max(1, panel.clientHeight)))));
  }
  // A grab or dismiss can interrupt both entry and a previous snap-back.
  function freeze() {
    const current = new DOMMatrixReadOnly(getComputedStyle(panel).transform === 'none' ? undefined : getComputedStyle(panel).transform).m42;
    intro?.cancel();
    panel.style.transition = 'none';
    offset(current);
  }
  function down(e: PointerEvent) {
    if (exiting || track || !e.isPrimary || e.button !== 0) return;
    freeze();
    track = { id: e.pointerId, start: e.clientY, origin: distance, dy: 0, time: e.timeStamp, last: e.clientY, speed: 0 };
    handle.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (track?.id !== e.pointerId) return;
    if (e.timeStamp > track.time) {
      track.speed = (e.clientY - track.last) / (e.timeStamp - track.time);
      track.time = e.timeStamp;
      track.last = e.clientY;
    }
    track.dy = Math.max(track.dy, Math.abs(e.clientY - track.start));
    offset(track.origin + e.clientY - track.start);
  }
  function release(e: PointerEvent, cancel = false) {
    if (track?.id !== e.pointerId) return;
    const fling = e.timeStamp - track.time < 80 && track.speed > 0.6;
    const dismiss = !cancel && (track.dy < 5 || distance >= Math.min(96, panel.clientHeight * 0.2) || (distance > 30 && fling));
    track = null;
    panel.style.transition = '';
    if (dismiss) close();
    else offset(0);
  }
  export async function close() {
    if (exiting) return;
    exiting = true;
    if (motion()) {
      freeze();
      await panel
        .animate([{ transform: 'translateY(' + distance + 'px)' }, { transform: 'translateY(105%)' }], {
          duration: 160,
          easing: 'ease-in',
          fill: 'forwards',
        })
        .finished.catch(() => {});
    }
    modal.close();
  }
  function closed() {
    onclose();
  }
  onMount(() => {
    const head = document.querySelector('.console .header') ?? document.body;
    const update = () => {
      modal.style.setProperty('--top', Math.min(head.getBoundingClientRect().bottom + 12, innerHeight * 0.32) + 'px');
    };
    update();
    const watch = new ResizeObserver(update);
    watch.observe(head);
    window.addEventListener('resize', update);
    modal.showModal();
    const target = initialInput ? modal.querySelector<HTMLInputElement>('input[name="cards"]') : handle;
    target?.focus({ preventScroll: true });
    if (motion())
      intro = panel.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], {
        duration: 240,
        easing: 'cubic-bezier(.2,.8,.25,1)',
      });
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', update);
      if (modal?.open) modal.close();
    };
  });
</script>

<!-- baseline-ok: The scrim button provides light dismissal on older WebKit. -->
<dialog {...{ closedby: 'any' }}
  bind:this={modal}
  class="bottom-sheet"
  data-anim="drawer"
  {id}
  aria-label={label}
  data-state={exiting ? 'closing' : 'open'}
  oncancel={(e) => {
    if (e.cancelable) {
      e.preventDefault();
      close();
    }
  }}
  onclose={closed}
>
  <button data-touch="none" class="sheet-scrim" tabindex="-1" aria-label="Tanca" onclick={close}></button>
  <div bind:this={panel} class="drawer-panel" class:prize-drawer={kind === 'winners'}>
    <button
      data-touch="none"
      class="sheet-grip"
      aria-label={'Tanca · ' + label}
      bind:this={handle}
      onpointerdown={down}
      onpointermove={move}
      onpointerup={(e) => release(e)}
      onpointercancel={(e) => release(e, true)}
      onlostpointercapture={(e) => release(e, true)}
      onclick={(e) => {
        if (e.detail === 0) close();
      }}
    >
      <span></span>
    </button>
    {@render children()}
  </div>
</dialog>
