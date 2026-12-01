// Where the player is (D406; UX.md § 2.4, § 4.8, § 4.9): the phone's saved destination, a table of the event's venue
// map, a place typed in («Un altre lloc»), or none. The table link `/26/t/<tableId>` carries comandes's table id (5
// lowercase Crockford base32 characters, checked with comandes's own isTableId) and saves it; the table map picks a
// table or takes a typed place; Ajustos's «Treu la taula» clears it. It's the player's data (logic/storage.ts: the
// table id and the place, with the `quina_cards` cookie's copy), shown with the table's label from the event's table
// list, and the Cistella's «Te la portem» sends it as a delivery's destination. Labels can change; ids never do, and
// the same id works at the «Assaig» rehearsal (comandes copies the venue map), so it isn't kept per event. Pure.
import { isTableId, type HandoverInput, type Tables } from '../../../../packages/comandes/index.ts';
import { cleanPlace } from '../../logic/storage.ts';

/** The phone's saved destination: comandes's own shape for a delivery's (a table id, or a place typed in). */
export type Destination = Extract<HandoverInput, { kind: 'delivery' }>['destination'];

/**
 * A saved destination as ordering uses it: a table id of comandes's shape, or a place with words in it; anything else
 * (an edited storage) is none, so it never reaches comandes.
 */
export function usableDestination(destination: Destination | null): Destination | null {
  if (destination === null) return null;
  if (destination.kind === 'table') return isTableId(destination.tableId) ? destination : null;
  const place = cleanPlace(destination.place);
  return place === '' ? null : { kind: 'place', place };
}

/** The same destination (a pick of the table already saved saves nothing new). */
export function sameDestination(a: Destination | null, b: Destination | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === 'table') return b.kind === 'table' && a.tableId === b.tableId;
  return b.kind === 'place' && a.place === b.place;
}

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

/** The table's label from the list, or null (no list yet, or the table isn't the event's). */
export function tableLabel(tables: Tables | null, tableId: string | null): string | null {
  if (tables === null || tableId === null) return null;
  return tables.tables.find((table) => table.id === tableId)?.label ?? null;
}

/**
 * The saved destination once the event's tables are read: a saved table that isn't one of them any more (the map
 * changed during the event) becomes none. A list with no tables at all (a map not drawn yet) drops nothing.
 */
export function keptDestination(destination: Destination | null, tables: Tables): Destination | null {
  if (destination?.kind !== 'table' || tables.tables.length === 0) return destination;
  return tables.tables.some((table) => table.id === destination.tableId) ? destination : null;
}

/** Whether the snapshot's venue map version is newer than the phone's copy of the tables (read them again). */
export function tablesStale(tables: Tables | null, venueMapVersion: number | null): boolean {
  return tables !== null && venueMapVersion !== null && venueMapVersion > tables.version;
}
