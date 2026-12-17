// Ordering's haptics (UX.md § 10; ANIMATIONS.md › Ordering): a bonus under the motion and the sound, never the only
// sign of anything.
// - **Android (Chrome):** `haptic(kind)` buzzes the kind's pattern with `navigator.vibrate`, only once the page has had
//   a tap (sticky user activation; before it the browser refuses with a warning). The patterns that come by themselves
//   (placed, paid, the live order pill's events) are never two within a second.
// - **iPhones:** no Vibration API. Since iOS 26.5 a page can't tick the Taptic Engine from a script either; only a real
//   tap on an `<input type="checkbox" switch>` ticks, once per tap. So `use:tick` lays an invisible native switch over a
//   control (opacity 0, its native look kept: without it there's no tick), the finger lands on it and iOS ticks, and the
//   tap's click goes on up to the control as any click would (over a `<label>`, the switch passes it on to the label's
//   own control, which the browser doesn't), so its press, its sound and its action happen once. The
//   overlay is aria-hidden and out of the tab order: keyboards and screen readers use the real button under it. Only
//   where the switch exists and the pointer is coarse (an iPhone), and only on the controls the spec marks "tick".
// - **Everywhere else:** nothing.
// `setHapticsEnv` is the test seam (node has no navigator).

export type HapticKind =
  /** «+» adds to the cart (a menu row, the product page, «Repeteix»). */
  | 'add'
  /** A stepper's − or +. */
  | 'step'
  /** A choice chip or a radio card picked. */
  | 'pick'
  /** An order placed to pay at handover. */
  | 'placed'
  /** Paid («Pagada ✓»). */
  | 'paid'
  /** A pickup all ready: a doorbell, two knocks and a long one. */
  | 'ready'
  /** A pickup's part ready while the rest is made (comandes ADR 0010): the doorbell, shorter, so a part feels apart. */
  | 'readyPart'
  /** Something ready a member will bring: one light tap. */
  | 'brought'
  /** On its way (a member took it): two quick taps. */
  | 'onItsWay'
  /** A pickup a member brings to the player instead (D497): two firmer taps. */
  | 'pickupBrought'
  /** A station undid «ready»: a longer tap, then a short one. */
  | 'backToMaking'
  /** Refused, a payment failed, a disabled control tapped. */
  | 'refused'
  /**
   * Something to fix before paying, said in place (P6): no Bizum on that number, too many tries, the bank can't take it
   * (Stripe here instead). Softer than `refused`: nothing failed.
   */
  | 'warning'
  /** The player's own cancel, confirmed. */
  | 'cancelled'
  /** Cancelled or rejected by the bar: a double knock. */
  | 'gone'
  /** Expired unpaid: the Desgraciat fall's single beat. */
  | 'expired'
  /** The table saved from its link. */
  | 'tableSaved';

/** Android's patterns, in ms (UX.md § 10.3). */
export const HAPTIC_PATTERNS: Readonly<Record<HapticKind, readonly number[]>> = Object.freeze({
  add: [12],
  step: [8],
  pick: [8],
  placed: [16, 60, 24],
  paid: [16, 60, 24],
  ready: [40, 80, 40, 80, 160],
  readyPart: [40, 80, 120],
  brought: [30],
  onItsWay: [20, 60, 20],
  pickupBrought: [30, 60, 30],
  backToMaking: [50, 100, 20],
  refused: [40, 30, 40],
  warning: [24, 60, 24],
  cancelled: [24],
  gone: [60, 90, 60],
  expired: [60],
  tableSaved: [16, 60, 24],
});

/** The ones that come by themselves (from the stream, after a payment): never two within ASYNC_GAP_MS. */
const ASYNC: ReadonlySet<HapticKind> = new Set<HapticKind>(['placed', 'paid', 'ready', 'readyPart', 'brought', 'onItsWay', 'pickupBrought', 'backToMaking', 'gone', 'expired']);
export const ASYNC_GAP_MS = 1000;

export interface HapticsEnv {
  /** `navigator.vibrate`, or null where there's none (iPhones, desktops). */
  readonly vibrate: ((pattern: number[]) => boolean) | null;
  /** The page has had a tap (`navigator.userActivation.hasBeenActive`). */
  readonly hasBeenActive: () => boolean;
  /** The native switch's tick can be had: `'switch' in HTMLInputElement.prototype` and a coarse pointer. */
  readonly switchTick: boolean;
  readonly now: () => number;
}

let env: HapticsEnv | null = null;
let lastAsyncMs = Number.NEGATIVE_INFINITY;

/** The browser's, read once. */
function browserEnv(): HapticsEnv {
  const nav = typeof navigator === 'undefined' ? null : navigator;
  const vibrate = nav !== null && typeof nav.vibrate === 'function' ? (pattern: number[]): boolean => nav.vibrate(pattern) : null;
  const switchTick =
    typeof HTMLInputElement !== 'undefined' &&
    'switch' in HTMLInputElement.prototype &&
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches;
  return { vibrate, hasBeenActive: () => nav?.userActivation.hasBeenActive ?? false, switchTick, now: () => Date.now() };
}

function current(): HapticsEnv {
  env ??= browserEnv();
  return env;
}

/** Tests: stand in for the browser (null: the browser's again). */
export function setHapticsEnv(next: HapticsEnv | null): void {
  env = next;
  lastAsyncMs = Number.NEGATIVE_INFINITY;
}

/** Buzz `kind` where the phone can (Android, after a tap). Returns whether it buzzed. */
export function haptic(kind: HapticKind): boolean {
  const { vibrate, hasBeenActive, now } = current();
  if (vibrate === null || !hasBeenActive()) return false;
  if (ASYNC.has(kind)) {
    const at = now();
    if (at - lastAsyncMs < ASYNC_GAP_MS) return false;
    lastAsyncMs = at;
  }
  try {
    return vibrate([...HAPTIC_PATTERNS[kind]]);
  } catch {
    return false;
  }
}

/** Whether `use:tick` lays its switches here (an iPhone). */
export const ticksHere = (): boolean => current().switchTick;

const OVERLAY_CLASS = 'haptic-tick';
/** The press look the overlay's tap holds on the control (R4's sink, `.ds-pushable[data-sunk]`). */
const SUNK_MS = 80;
const UNUSABLE = ':disabled, [aria-disabled="true"]';

/** One invisible native switch over `host`, hidden while the host can't be used (its tap then sounds refused). */
function overlay(host: HTMLElement): () => void {
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.className = OVERLAY_CLASS;
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  const radius = getComputedStyle(host).borderRadius;
  input.style.cssText = `position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;z-index:1;cursor:inherit;touch-action:manipulation;clip-path:inset(0 round ${radius});`;
  let sunk: ReturnType<typeof setTimeout> | null = null;
  const onClick = (): void => {
    host.dataset['sunk'] = '';
    if (sunk !== null) clearTimeout(sunk);
    sunk = setTimeout(() => {
      delete host.dataset['sunk'];
      sunk = null;
    }, SUNK_MS);
    // A label never passes a click on a control inside it (this switch) on to its own control (HTML's label
    // activation): a RadioCard or a table on the map would tick and not be picked. Pass it on here, once.
    if (host instanceof HTMLLabelElement && host.control !== null && host.control !== input) host.control.click();
  };
  input.addEventListener('click', onClick);
  const sync = (): void => {
    input.hidden = host.matches(UNUSABLE);
  };
  sync();
  const watch = new MutationObserver(sync);
  watch.observe(host, { attributes: true, attributeFilter: ['disabled', 'aria-disabled'] });
  host.append(input);
  return () => {
    watch.disconnect();
    input.removeEventListener('click', onClick);
    input.remove();
    if (sunk !== null) clearTimeout(sunk);
    delete host.dataset['sunk'];
  };
}

/** What a tap can act on: the switch goes inside it, so the tap's click goes up to it. */
const CONTROL = 'button, a, label';

/**
 * `use:tick` (iPhones only; a no-op elsewhere): the invisible switch over the element, a button, a link or a label; or
 * with `selector` over each descendant that matches it, as they come and go (the order button, a stepper's − and +, a
 * group's cards, inside a design-system component the screen can't put an action on). Always inside the control itself:
 * over a box around the button it took the tap and the button never heard it (17 Dec: on an iPhone the order button and
 * «Repeteix» did nothing), so on anything else it looks for the buttons in it.
 */
export function tick(node: HTMLElement, selector: string | null = node.matches(CONTROL) ? null : 'button'): { destroy(): void } {
  if (!ticksHere()) {
    return {
      destroy: () => {
        // nothing was laid here
      },
    };
  }
  if (selector === null) {
    const remove = overlay(node);
    return { destroy: remove };
  }
  const laid = new Map<HTMLElement, () => void>();
  const sweep = (): void => {
    const now = new Set<HTMLElement>();
    for (const el of node.querySelectorAll<HTMLElement>(selector)) {
      now.add(el);
      if (!laid.has(el)) laid.set(el, overlay(el));
    }
    for (const [el, remove] of laid) {
      if (now.has(el)) continue;
      remove();
      laid.delete(el);
    }
  };
  sweep();
  const watch = new MutationObserver((records) => {
    // Our own switches coming and going are no news.
    if (records.every((r) => [...r.addedNodes, ...r.removedNodes].every((n) => n instanceof HTMLElement && n.classList.contains(OVERLAY_CLASS)))) return;
    sweep();
  });
  watch.observe(node, { childList: true, subtree: true });
  return {
    destroy: () => {
      watch.disconnect();
      for (const remove of laid.values()) remove();
      laid.clear();
    },
  };
}
