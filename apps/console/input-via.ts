// How a console's command was given, for the activity log (tools/activity/README.md): a touch, a click or a pen is a
// tap, a key (the laptop's keyboard, a USB clicker, Enter or Space on a focused button) is a key. The ShowClient asks
// this for every command it sends outside a remote's press (which says 'wii' itself, wii/session.ts) and puts it in
// the reqId (newReqId's via). The page's input listeners run first (capture, on the window); a command sent while the
// input is being handled, or while a finger is still down (a long press), is that input's.
import type { CommandVia } from '@quina/protocol';

/** The input events the console listens to. */
export const INPUT_EVENTS = ['pointerdown', 'pointerup', 'pointercancel', 'click', 'keydown', 'keyup'] as const;

/** An input event's via: a click with no pointer (`detail` 0) came from Enter or Space on a button. */
export function viaOfEvent(e: { type: string; detail?: number }): CommandVia | null {
  if (e.type === 'keydown' || e.type === 'keyup') return 'key';
  if (e.type === 'click') return e.detail === 0 ? 'key' : 'tap';
  if (e.type.startsWith('pointer')) return 'tap';
  return null;
}

export interface InputVia {
  /** The input being handled now, or null. */
  current(): CommandVia | null;
  stop(): void;
}

/** Follow `target`'s input events (the window): what `current` says until the event's task is over, or the finger up. */
export function trackInputVia(target: EventTarget): InputVia {
  let last: CommandVia | null = null;
  let fingers = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listener = (event: Event): void => {
    last = viaOfEvent(event as Event & { detail?: number });
    if (event.type === 'pointerdown') fingers++;
    else if (event.type === 'pointerup' || event.type === 'pointercancel') fingers = Math.max(0, fingers - 1);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (fingers === 0) last = null;
    }, 0);
  };
  const options = { capture: true, passive: true } as const;
  for (const type of INPUT_EVENTS) target.addEventListener(type, listener, options);
  return {
    current: () => (last !== null && (timer !== null || fingers > 0) ? last : null),
    stop: () => {
      if (timer) clearTimeout(timer);
      for (const type of INPUT_EVENTS) target.removeEventListener(type, listener, options);
    },
  };
}
