// The editor's keys, apart from the page: what each press asks for. A key typed into a field, or a focused button's own
// Enter and Space, stays the control's.

export type Action =
  | { do: 'toggle' | 'stop' | 'mark' | 'delete' | 'accept' | 'next' | 'again' | 'block' | 'copy' | 'undo' | 'redo' }
  /** Move the playhead. */
  | { do: 'seek'; sec: number }
  | { do: 'seekBeats'; beats: number }
  /** Move the selected hook or mark. */
  | { do: 'nudge'; beats: number }
  /** The slot a digit names, counted from 1. */
  | { do: 'slot'; n: number }
  | { do: 'moveTo'; n: number }
  | { do: 'song'; step: 1 | -1 };

export type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey' | 'repeat'>;

export const SEEK_SEC = 5;
/** What a held key repeats: getting around, never an edit. */
const REPEATS: ReadonlySet<Action['do']> = new Set(['seek', 'seekBeats', 'song']);

export function actionOf(e: KeyPress): Action | null {
  const action = asked(e);
  return action && e.repeat && !REPEATS.has(action.do) ? null : action;
}

function asked(e: KeyPress): Action | null {
  const key = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey) return key === 'z' && !e.altKey ? { do: e.shiftKey ? 'redo' : 'undo' } : null;
  // By the key's place on the keyboard: Option and Shift change what a Mac's arrows and digits type.
  const arrow = e.code === 'ArrowLeft' ? -1 : e.code === 'ArrowRight' ? 1 : 0;
  if (arrow) {
    if (e.altKey) return { do: 'nudge', beats: arrow };
    return e.shiftKey ? { do: 'seekBeats', beats: arrow } : { do: 'seek', sec: arrow * SEEK_SEC };
  }
  if (e.altKey) return null;
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
  if (digit) return { do: e.shiftKey ? 'moveTo' : 'slot', n: Number(digit) };
  if (e.shiftKey) return null;
  switch (key) {
    case ' ': return { do: 'toggle' };
    case 'm': return { do: 'mark' };
    case 't': return { do: 'next' };
    case 'r': return { do: 'again' };
    case 'x': return { do: 'block' };
    case 'c': return { do: 'copy' };
    case 'backspace':
    case 'delete': return { do: 'delete' };
    case 'enter': return { do: 'accept' };
    case 'escape': return { do: 'stop' };
    case 'arrowup': return { do: 'song', step: -1 };
    case 'arrowdown': return { do: 'song', step: 1 };
    default: return null;
  }
}

const FIELDS = 'input, textarea, select, [contenteditable]';

/** The focused control keeps this key. */
export function isTaken(e: KeyboardEvent): boolean {
  if (!(e.target instanceof Element)) return false;
  if (e.target.closest(FIELDS)) return true;
  return (e.key === 'Enter' || e.key === ' ') && e.target.closest('button, a') != null;
}

/** A mouse click leaves the focus on what it pressed, where Space would press it again: the page has the keys back. */
export function releaseFocus(e: MouseEvent): void {
  const { activeElement } = document;
  if (e.detail > 0 && activeElement instanceof HTMLElement && !activeElement.matches(FIELDS)) activeElement.blur();
}
