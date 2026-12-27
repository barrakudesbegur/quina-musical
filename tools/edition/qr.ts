// The venue's printed QRs against comandes (`npm run edition -- qr`): the map (data/editions/2026.qr.json, which the
// player bundles: apps/player/logic/venue-qr.ts) names each table code's comandes id, read from the event's venue map
// on 9 Dec. A table renamed, removed or redrawn in comandes would leave a printed QR saving a table that isn't there
// («No trobem aquesta taula»), so this reads comandes's public table list and checks every table code's id is one of
// its tables, with the label the map prints. A manual command: it needs the network, which tests and CI don't have.
// A `backup` card's table isn't on the map (it's for a rearranged room): its id not being there is as planned.
// Only table codes name a table: the menu, outside («Exterior») and spare codes are left alone. The check itself is pure (tested in
// qr.test.ts with a list of tables).

/** comandes production's Quina 2026 event, its public table list and the publishable client key (not a secret). */
export const LIVE = Object.freeze({
  api: 'https://comandes.barrakudesbegur.org/v1',
  eventId: 'evt_01m8pb3w4n21c9kvcek3c4zcqg',
  clientKey: 'cpk_3k5hzg3ezbt9y0a9zwax23cjrgr7nkpz',
});

export interface LiveTable {
  readonly id: string;
  readonly label: string;
}

export interface QrCheck {
  /** Each a printed QR that would not do what the map says. */
  readonly errors: readonly string[];
  /** Worth a look, never wrong by itself: a table of the event no QR names. */
  readonly warnings: readonly string[];
  /** The table codes that match. */
  readonly matched: number;
  /** The backup cards whose table isn't on the venue map, as planned. */
  readonly unplaced: number;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** comandes's `GET /v1/events/{id}/tables` answer's tables, or null when it isn't one. */
export function readLiveTables(json: unknown): LiveTable[] | null {
  if (!isRecord(json) || !Array.isArray(json['tables'])) return null;
  const tables: LiveTable[] = [];
  for (const table of json['tables'] as readonly unknown[]) {
    if (!isRecord(table) || typeof table['id'] !== 'string' || typeof table['label'] !== 'string') return null;
    tables.push({ id: table['id'], label: table['label'] });
  }
  return tables;
}

/** The map file's table codes against the event's tables. */
export function checkQrMap(map: unknown, tables: readonly LiveTable[]): QrCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  let matched = 0;
  let unplaced = 0;
  const codes = isRecord(map) && Array.isArray(map['codes']) ? (map['codes'] as readonly unknown[]) : null;
  if (codes === null) return { errors: ['the map has no `codes` list'], warnings, matched, unplaced };
  const byId = new Map(tables.map((table) => [table.id, table] as const));
  const named = new Set<string>();
  for (const entry of codes) {
    if (!isRecord(entry) || entry['kind'] !== 'table') continue;
    const code = String(entry['code']);
    const tableId = entry['tableId'];
    if (typeof tableId !== 'string') {
      errors.push(`${code}: a table code without a tableId`);
      continue;
    }
    named.add(tableId);
    const table = byId.get(tableId);
    if (table === undefined && entry['backup'] === true) unplaced += 1;
    else if (table === undefined) errors.push(`${code}: ${tableId} is no table of the event (labelled ${String(entry['label'])} in the map)`);
    else if (table.label !== entry['label']) errors.push(`${code}: ${tableId} is ${table.label} in comandes, ${String(entry['label'])} in the map`);
    else matched += 1;
  }
  for (const table of tables) if (!named.has(table.id)) warnings.push(`${table.label} (${table.id}) has no printed QR`);
  return { errors, warnings, matched, unplaced };
}

/** The event's tables from comandes (the network). */
export async function fetchLiveTables({ api, eventId, clientKey }: { api: string; eventId: string; clientKey: string }): Promise<LiveTable[]> {
  const url = `${api.replace(/\/+$/u, '')}/events/${encodeURIComponent(eventId)}/tables`;
  const response = await fetch(url, { headers: { 'Comandes-Client': clientKey, accept: 'application/json' } });
  if (!response.ok) throw new Error(`${url}: ${String(response.status)} ${response.statusText}`);
  const tables = readLiveTables(await response.json());
  if (tables === null) throw new Error(`${url}: not a table list`);
  return tables;
}
