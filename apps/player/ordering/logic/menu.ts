// The event and its menu as the public stream changes them (packages/comandes README › The streams): an entry comes
// whole (`menu.entry_updated`) or goes (`menu.entry_removed`), a category comes whole (`menu.category_updated`), the
// event's state (open, paused) comes on its own (`event.updated`, and a snapshot's), and after a snapshot the menu is
// read again only when it may have missed a change (its `seq` is older than the snapshot's). Pure.
import type { Category, EventState, Menu, MenuEntry, PublicEvent, PublicStreamEvent } from '../../../../packages/comandes/index.ts';

export type MenuChange = Extract<PublicStreamEvent, { type: `menu.${string}` }>;

/** Apply a live change, or replay it on a menu that was still loading when it arrived. */
export function withMenuChange(menu: Menu, change: MenuChange): Menu {
  switch (change.type) {
    case 'menu.entry_updated':
      return upsertEntry(menu, change.entry);
    case 'menu.entry_removed':
      return removeEntry(menu, change.menuEntryId);
    case 'menu.category_updated':
      return withCategory(menu, change.category);
    default:
      return change satisfies never;
  }
}

/** Comandes leaves empty categories out of a GET. A restored entry brings its category id, but not its section. */
export function missingCategory(menu: Menu, change: MenuChange): boolean {
  if (change.type !== 'menu.entry_updated') return false;
  const { id, categoryId } = change.entry;
  return !menu.categories.some((category) => category.id === categoryId)
    && menu.entries.some((entry) => entry.id === id && entry.categoryId === categoryId);
}

/** The menu's display order: the categories' order, then each entry's. */
function sortEntries(menu: Menu, entries: readonly MenuEntry[]): MenuEntry[] {
  const rank = new Map(menu.categories.map((category) => [category.id, category.sortOrder]));
  const categoryOf = (entry: MenuEntry): number => rank.get(entry.categoryId) ?? Number.MAX_SAFE_INTEGER;
  return entries.toSorted((a, b) => (categoryOf(a) === categoryOf(b) ? a.sortOrder - b.sortOrder : categoryOf(a) - categoryOf(b)));
}

/** An entry as the stream sends it: replaced where it was, or added in its place; hidden from customers, it goes. */
export function upsertEntry(menu: Menu, entry: MenuEntry): Menu {
  if (!entry.customerVisible) return removeEntry(menu, entry.id);
  const known = menu.entries.some((candidate) => candidate.id === entry.id);
  const entries = known ? menu.entries.map((candidate) => (candidate.id === entry.id ? entry : candidate)) : sortEntries(menu, [...menu.entries, entry]);
  return { ...menu, entries };
}

export function removeEntry(menu: Menu, menuEntryId: string): Menu {
  return menu.entries.some((entry) => entry.id === menuEntryId) ? { ...menu, entries: menu.entries.filter((entry) => entry.id !== menuEntryId) } : menu;
}

/**
 * A category as the stream sends it (its name, order, tone or icon changed in comandes's catalog): it replaces the one
 * with its id, whose entries stay; a category the menu doesn't hold is ignored. The menu's sections are drawn from it
 * (menu-rows.ts `menuSections` sorts them by `sortOrder`), so nothing keeps the old name or icon.
 */
export function withCategory(menu: Menu, category: Category): Menu {
  const index = menu.categories.findIndex((held) => held.id === category.id);
  return index < 0 ? menu : { ...menu, categories: menu.categories.with(index, category) };
}

/** The event's state (open, paused) as the stream says it, over the event's info. */
export function withEventState(event: PublicEvent, state: EventState): PublicEvent {
  return { ...event, status: state.status, customerOrdering: state.customerOrdering };
}

/**
 * Whether a snapshot (a stream that couldn't resume) means reading the menu again: unless the menu kept was read at
 * or after the snapshot's position, or was read for this very connection.
 */
export function menuStale(menu: Menu | null, snapshotSeq: number, readForThisConnection: boolean): boolean {
  if (menu === null) return true;
  if (readForThisConnection) return false;
  return menu.seq === undefined || menu.seq < snapshotSeq;
}

/** Where a public stream resumes: the older of the menu's and the event's positions, or nowhere (a fresh snapshot). */
export function publicResumeSeq(menu: Menu | null, event: PublicEvent | null): number | null {
  const menuSeq = menu?.seq;
  const eventSeq = event?.seq;
  if (menuSeq === undefined || eventSeq === undefined) return null;
  return Math.min(menuSeq, eventSeq);
}
