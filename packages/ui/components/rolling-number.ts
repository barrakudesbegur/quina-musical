// E7 · RollingNumber's columns and G6 · NumberDisc's spinning digits, pure (COMPONENTS.md; ANIMATIONS.md › Ordering
// `total-tick`, `order-number`). A short text of digits and symbols («14,00 €», «3», «23») is a row of columns, one per
// character, matched from the right end, so a new leading digit (9,50 € → 10,00 €) leaves the others in place. A column
// whose character changes rolls: the old one leaves, the new one comes in, up when the number grows and down when it
// shrinks, the changed columns one after another from the right. The Svelte and the CSS only draw what this says.

export type RollDirection = 'auto' | 'up' | 'down';

/** One character's column. */
export interface RollColumn {
  /** Its place counted from the right end (0: the last character), so a column keeps its element as the text grows. */
  readonly key: number;
  readonly char: string;
  /** The character rolling out, or null when the column doesn't roll; '' for a new column rolling in from blank. */
  readonly from: string | null;
  /** 1: the new character comes up from below (the number grew); −1: it comes down from above. */
  readonly dir: 1 | -1;
  /** Its turn in the stagger: 0 rolls first (the rightmost change), 1 next… */
  readonly order: number;
  /** Bumped each time the column rolls, so its roll restarts (the Svelte's key). */
  readonly seq: number;
}

/** The value a text's digits spell («14,00 €» → 1400), or null with no digit: how `auto` tells growing from shrinking. */
export function digitsValue(text: string): number | null {
  const digits = text.replace(/\D/g, '');
  return digits === '' ? null : Number(digits);
}

/** Which way a change rolls: `up` and `down` as asked; `auto` up unless the digits' value shrank. */
export function rollDirection(before: string, after: string, direction: RollDirection): 1 | -1 {
  switch (direction) {
    case 'up':
      return 1;
    case 'down':
      return -1;
    case 'auto': {
      const a = digitsValue(before);
      const b = digitsValue(after);
      return a !== null && b !== null && b < a ? -1 : 1;
    }
    default: {
      const never: never = direction;
      return never;
    }
  }
}

/** The text the columns show. */
export function columnsText(columns: readonly RollColumn[]): string {
  return columns.map((c) => c.char).join('');
}

/**
 * The columns for `next`, from the ones showing now (`null`: the first value, shown still). Unchanged characters keep
 * their column and stay still; changed ones roll, in turn from the right; a text that grew gets new columns rolling in
 * from blank on its left; one that shrank loses its leftmost columns at once (a width change is never animated).
 */
export function rollColumns(prev: readonly RollColumn[] | null, next: string, direction: RollDirection): RollColumn[] {
  const chars = Array.from(next);
  const n = chars.length;
  if (prev === null) return chars.map((char, i) => ({ key: n - 1 - i, char, from: null, dir: 1, order: 0, seq: 0 }));
  const before = columnsText(prev);
  const dir = rollDirection(before, next, direction);
  const byKey = new Map(prev.map((c) => [c.key, c] as const));
  const columns: RollColumn[] = [];
  let order = 0;
  for (let key = 0; key < n; key++) {
    const char = chars[n - 1 - key] ?? '';
    const old = byKey.get(key);
    if (old?.char === char) columns.push({ key, char, from: null, dir, order: 0, seq: old.seq });
    else columns.push({ key, char, from: old?.char ?? '', dir, order: order++, seq: (old?.seq ?? 0) + 1 });
  }
  return columns.reverse();
}

/** How many changed columns roll (the stagger's length). */
export function rollCount(columns: readonly RollColumn[]): number {
  return columns.filter((c) => c.from !== null).length;
}

/**
 * A spinning column's strip for NumberDisc's reveal (`order-number`), top to bottom: the target first, then the digits
 * after it, `steps` of them. The strip starts shifted up so its last digit shows, then moves down until the target at
 * its top shows, so the digits pass downwards like the drum's tiles. A character that isn't a digit doesn't spin.
 */
export function spinStrip(target: string, steps: number): string[] {
  if (!/^\d$/.test(target)) return [target];
  const t = Number(target);
  return Array.from({ length: Math.max(0, Math.floor(steps)) + 1 }, (_, k) => String((t + k) % 10));
}
