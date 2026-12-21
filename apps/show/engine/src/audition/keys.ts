// A key and a button for the same action: the pages list their actions once, draw each as a button with its key on it,
// and one listener runs them. A key typed into a field, or a focused control's own key (Enter or Space on a button, the
// arrows on a slider or a choice), stays the control's.

export interface KeyAction {
  /** The event's key, lowercase («enter», «arrowleft», «x», « »). */
  key: string;
  shift?: boolean;
  alt?: boolean;
  run: () => void;
}

const FIELDS = 'input:not([type="checkbox"]), textarea, select';
const GROUPS = '[role="radiogroup"], [role="listbox"]';

/** The control under the key keeps it. */
function taken(event: KeyboardEvent): boolean {
  if (event.target == null) return false;
  const target = event.target instanceof Element ? event.target : null;
  if (!target || target === document.body) return false;
  if (target.matches(FIELDS)) return true;
  if (event.key.startsWith('Arrow')) return target.closest(GROUPS) != null;
  return (event.key === 'Enter' || event.key === ' ') && target.closest('button, a, summary, input') != null;
}

/** The action of a key press, if any. Cmd and Ctrl stay the browser's (⌘Z undoes: `undo`). */
export function actionFor(event: KeyboardEvent, actions: readonly KeyAction[], undo?: () => void): (() => void) | null {
  if (taken(event)) return null;
  // Option-H can produce a diacritic on a Mac keyboard.
  const key = event.altKey && event.code === 'KeyH' ? 'h' : event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) return undo && key === 'z' && !event.shiftKey ? undo : null;
  return actions.find((a) => a.key === key && Boolean(a.shift) === event.shiftKey && Boolean(a.alt) === event.altKey)?.run ?? null;
}

/**
 * A mouse click leaves the focus on what it pressed, where Enter would press it again instead of approving: after a
 * click (never after a key), the page has the keys back.
 */
export function releaseFocus(event: MouseEvent): void {
  const { activeElement: active } = document;
  if (event.detail > 0 && active instanceof HTMLElement && !active.matches('input[type="text"], input[type="search"], textarea, select')) active.blur();
}
