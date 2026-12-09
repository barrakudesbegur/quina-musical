// The venue's printed QRs (the user, 9 Dec, amending D406): each one carries a code (`/26/t/a1`, `/26/t/fora-1`), never
// comandes's table id, and data/editions/2026.qr.json says what each code opens: a table (its comandes id, saved as a
// table link with that id saves it), the bar's menu (the bar's price poster, `preus-barra`: to order from the phone),
// or the open area outside the tent («Exterior», 10 Dec, in place of the bar's QRs) and spares (for now they only open the
// app). So a code printed once can be pointed elsewhere by
// editing the map, and places that aren't tables still open the app for discovery.
// The map is bundled into the app, not served: it ships with the build that reads it, works offline from the service
// worker's copy of the app like everything else, and needs no endpoint. Changing it means a deploy of the player.
// A code belongs to an edition: the map names its own, and only that edition's links are looked up. Pure.
import QR_MAP from '../../../data/editions/2026.qr.json' with { type: 'json' };

/** What a code opens. A new kind gets its own behaviour in PlayerApp.openVenueQr (model.svelte.ts). */
export type VenueQrKind = 'table' | 'menu' | 'outside' | 'spare';

export type VenueQr =
  /** A table of the venue map: `tableId` is comandes's id; `label` is the one printed on the QR's card. */
  | { readonly code: string; readonly kind: 'table'; readonly label: string; readonly tableId: string }
  /** The bar's menu (the price poster's QR), the open area outside the tent («Exterior»), or spares for places improvised
   *  on the night: none saves a table; what each opens is PlayerApp.openVenueQr's. */
  | { readonly code: string; readonly kind: 'menu' | 'outside' | 'spare'; readonly label: string | null };

export interface VenueQrMap {
  /** The edition its links are printed for ('26'). */
  readonly edition: string;
  /** By code, lowercase. */
  readonly codes: ReadonlyMap<string, VenueQr>;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);

function readEntry(entry: unknown): VenueQr | null {
  if (!isRecord(entry) || typeof entry['code'] !== 'string' || entry['code'] === '') return null;
  const code = entry['code'].toLowerCase();
  const label = typeof entry['label'] === 'string' ? entry['label'] : null;
  switch (entry['kind']) {
    case 'table':
      return label !== null && typeof entry['tableId'] === 'string' ? { code, kind: 'table', label, tableId: entry['tableId'] } : null;
    case 'menu':
    case 'outside':
    case 'spare':
      return { code, kind: entry['kind'], label };
    default:
      return null;
  }
}

/**
 * The map file as the app uses it. An entry it can't read is left out rather than stopping the app (its link then
 * reads as a table link would); the tests check that every entry of the shipped file is read.
 */
export function readVenueQrMap(json: unknown): VenueQrMap {
  const codes = new Map<string, VenueQr>();
  const edition = isRecord(json) && typeof json['edition'] === 'string' ? json['edition'] : '';
  const entries = isRecord(json) && Array.isArray(json['codes']) ? (json['codes'] as readonly unknown[]) : [];
  for (const entry of entries) {
    const read = readEntry(entry);
    if (read !== null && !codes.has(read.code)) codes.set(read.code, read);
  }
  return { edition, codes };
}

/** This year's printed QRs. */
export const VENUE_QR_MAP: VenueQrMap = readVenueQrMap(QR_MAP);

/** What a table link's last part names when it's a printed code of `edition`, else null (comandes's id, or unknown). */
export function venueQr(edition: string, code: string, map: VenueQrMap = VENUE_QR_MAP): VenueQr | null {
  return map.edition === edition ? (map.codes.get(code.toLowerCase()) ?? null) : null;
}
