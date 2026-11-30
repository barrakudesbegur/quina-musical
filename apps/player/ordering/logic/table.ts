// The player's table (D406; UX.md § 2.4, § 4.8, § 4.9): the table link `/26/t/<tableId>` carries comandes's table
// id (5 lowercase Crockford base32 characters, checked with comandes's own isTableId), the phone saves the id with the
// player's data and shows the table's label from the event's table list, the Cistella preselects it for a delivery,
// and Ajustos picks another from the list. Labels can change; ids never do, and the same id works at the «Assaig»
// rehearsal (comandes copies the venue map), so the table isn't kept per event. Pure.
import { isTableId, type AreaSummary, type TableSummary, type Tables } from '../../../../packages/comandes/index.ts';

/** What a table link does (UX.md § 4.8's table). */
export type TableArrival =
  /** Not a table id, or not one of the event's tables: nothing is saved («No trobem aquesta taula»). */
  | { readonly kind: 'unknown' }
  /** Saved; `label` is null while the list hasn't come (the chip says «Ets a una taula» until it does). */
  | { readonly kind: 'saved'; readonly tableId: string; readonly label: string | null }
  /** Ordering is off for this Game: saved silently for when it turns on («Taula desada»). */
  | { readonly kind: 'savedForLater'; readonly tableId: string };

/**
 * A table link's id against what the phone knows. `tables`: the event's list, or null while it isn't loaded (or
 * couldn't be: an id of the right shape is saved, and its label comes with the list). `orderingOn`: this Game names
 * a comandes event.
 */
export function tableArrival(raw: string, tables: Tables | null, orderingOn: boolean): TableArrival {
  if (!isTableId(raw)) return { kind: 'unknown' };
  if (!orderingOn) return { kind: 'savedForLater', tableId: raw };
  if (tables === null) return { kind: 'saved', tableId: raw, label: null };
  const table = tables.tables.find((candidate) => candidate.id === raw);
  return table === undefined ? { kind: 'unknown' } : { kind: 'saved', tableId: raw, label: table.label };
}

/** A saved id as the phone uses it: a table id, or none (a value from an old or edited storage never reaches comandes). */
export function usableTableId(saved: string | null): string | null {
  return saved !== null && isTableId(saved) ? saved : null;
}

/** The table's label from the list, or null (no list yet, or the table isn't the event's). */
export function tableLabel(tables: Tables | null, tableId: string | null): string | null {
  if (tables === null || tableId === null) return null;
  return tables.tables.find((table) => table.id === tableId)?.label ?? null;
}

/** One heading of the picker: an area (null: the tables in none) and its tables. */
export interface TableGroup {
  readonly area: AreaSummary | null;
  readonly tables: readonly TableSummary[];
}

/** The picker's rows (UX.md § 4.9): grouped by area in comandes's order, the tables in the list's order. */
export function tableGroups(tables: Tables): TableGroup[] {
  const groups: TableGroup[] = tables.areas
    .map((area) => ({ area, tables: tables.tables.filter((table) => table.areaId === area.id) }))
    .filter((group) => group.tables.length > 0);
  const known = new Set(tables.areas.map((area) => area.id));
  const loose = tables.tables.filter((table) => table.areaId === undefined || !known.has(table.areaId));
  return loose.length > 0 ? [...groups, { area: null, tables: loose }] : groups;
}
