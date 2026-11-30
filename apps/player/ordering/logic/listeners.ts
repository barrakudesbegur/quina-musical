// Small collections the store keeps outside the runes: a plain list of listeners (the store's order changes, not
// reactive state), and read-only sets replaced whole (the store's `$state.raw` sets: a new set is a change). Pure.

export interface Listeners<T> {
  /** Follow; returns the unfollow. */
  add(listener: (value: T) => void): () => void;
  /** Tell every listener, in the order they came. */
  emit(value: T): void;
}

export function createListeners<T>(): Listeners<T> {
  const all = new Set<(value: T) => void>();
  return {
    add(listener) {
      all.add(listener);
      return () => all.delete(listener);
    },
    emit(value) {
      for (const listener of all) listener(value);
    },
  };
}

/** The empty set. */
export const NONE: ReadonlySet<string> = Object.freeze(new Set<string>());

/** `set` with `member` (the same set when it's already there). */
export function withMember(set: ReadonlySet<string>, member: string): ReadonlySet<string> {
  return set.has(member) ? set : new Set([...set, member]);
}

/** `set` without `member` (the same set when it isn't there). */
export function withoutMember(set: ReadonlySet<string>, member: string): ReadonlySet<string> {
  if (!set.has(member)) return set;
  const next = new Set(set);
  next.delete(member);
  return next;
}
