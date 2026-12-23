// Undo and redo of one song's file. An edit makes a new file, so a step back is the file before it, saved again: the
// store is append-only and never rewrites a decision. The steps outlive a reload in localStorage, and are dropped when
// the song's file is no longer the one they lead to (edited on another device, or by an agent).
import { isOverrideShape } from '@quina/protocol';
import { isRecord } from '../audio/loader.ts';
import type { Override } from './override.ts';

/** Steps kept per song. A file is under 1 KB, and localStorage holds about 5 MB for the 135 songs. */
export const MAX_STEPS = 30;
const PREFIX = 'hook-editor.steps.';

export interface Steps {
  past: readonly Override[];
  future: readonly Override[];
}
export const NO_STEPS: Steps = { past: [], future: [] };

/** The same file, whatever the order of its fields. */
export function sameFile(a: Override, b: Override): boolean {
  return canonical(a) === canonical(b);
}

function canonical(x: unknown): string {
  return JSON.stringify(x, (_, v: unknown) => (isRecord(v) && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => (p < q ? -1 : 1))) : v));
}

export const edited = (steps: Steps, before: Override): Steps => ({ past: [...steps.past, before].slice(-MAX_STEPS), future: [] });

export function undone(steps: Steps, now: Override): { steps: Steps; file: Override } | null {
  const file = steps.past.at(-1);
  return file ? { file, steps: { past: steps.past.slice(0, -1), future: [now, ...steps.future] } } : null;
}

export function redone(steps: Steps, now: Override): { steps: Steps; file: Override } | null {
  const [file, ...future] = steps.future;
  return file ? { file, steps: { past: [...steps.past, now], future } } : null;
}

/** What localStorage offers, so the tests can bring their own. */
export type StepStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export function loadSteps(storage: StepStorage, songId: number, now: Override): Steps {
  try {
    const x: unknown = JSON.parse(storage.getItem(PREFIX + songId) ?? 'null');
    if (!isRecord(x) || !isOverrideShape(x.now) || !sameFile(x.now, now)) return NO_STEPS;
    const files = (list: unknown): Override[] | null => (Array.isArray(list) && list.every(isOverrideShape) ? list : null);
    const past = files(x.past);
    const future = files(x.future);
    return past && future ? { past, future } : NO_STEPS;
  } catch {
    return NO_STEPS;
  }
}

export function storeSteps(storage: StepStorage, songId: number, now: Override, steps: Steps): void {
  const entry = JSON.stringify({ at: Date.now(), now, ...steps });
  // Full: the songs edited longest ago give up their steps.
  for (;;) {
    try {
      return storage.setItem(PREFIX + songId, entry);
    } catch {
      const oldest = storedSongs(storage).filter((key) => key !== PREFIX + songId)[0];
      if (!oldest) return;
      storage.removeItem(oldest);
    }
  }
}

function storedSongs(storage: StepStorage): string[] {
  const at = (key: string): number => {
    try {
      const x: unknown = JSON.parse(storage.getItem(key) ?? 'null');
      return isRecord(x) && typeof x.at === 'number' ? x.at : 0;
    } catch {
      return 0;
    }
  };
  return Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key): key is string => key?.startsWith(PREFIX) ?? false).sort((a, b) => at(a) - at(b));
}
