// Which printed QR opened the app, as the phone reports it to the cloud's activity log (U303; the user, 10 Dec 2026:
// "U303 yes"; @quina/protocol phone.ts): the code and what the map says it opens, plus a few facts about the phone as
// it opened it, counts and kinds only, so the analysis after the night can tell which QRs brought players in and
// whether they were new. Never a card number, a typed place's words or anything that tells phones apart. Pure.
//
// Only the map's codes count (logic/venue-qr.ts): a link with comandes's own table id (`/26/t/k7m2q`) is no QR of the
// Quina's printing, and an unknown last part is whatever someone typed, so neither is reported.
import { PROTOCOL_VERSION, type PhoneReport } from '@quina/protocol';
import type { Destination } from '../ordering/logic/table.ts';
import type { Route } from './router.ts';
import type { LoadOutcome } from './storage.ts';
import { venueQr, type VenueQr } from './venue-qr.ts';

/** A printed QR a link opened: the map's entry, and the edition it's printed for. */
export interface PrintedQrOpen {
  readonly edition: string;
  readonly qr: VenueQr;
}

/** The printed QR a route came from: a table's code or any other kind's; null for every other link. */
export function printedQrOf(route: Route): PrintedQrOpen | null {
  if (route.kind !== 'venueQr' && route.kind !== 'table') return null;
  const qr = route.code === null ? null : venueQr(route.edition, route.code);
  return qr === null ? null : { edition: route.edition, qr };
}

/** What the phone had as the link opened it, taken before the link saves anything (a table's code saves its table). */
export interface QrOpenBefore {
  readonly savedData: LoadOutcome;
  readonly cards: number;
  readonly destination: Destination | null;
}

/** What the phone knows once ordering's first answer is in. */
export interface QrOpenAfter {
  readonly standalone: boolean;
  readonly installed: boolean;
  readonly ordering: boolean;
}

/** The report the feed sends once connected (it adds `agoMs`). */
export function qrOpenedReport({ edition, qr }: PrintedQrOpen, before: QrOpenBefore, after: QrOpenAfter): PhoneReport {
  const saved = before.destination;
  return {
    v: PROTOCOL_VERSION,
    type: 'phone.qrOpened',
    edition,
    code: qr.code,
    qrKind: qr.kind,
    label: qr.label,
    tableId: qr.kind === 'table' ? qr.tableId : null,
    savedData: before.savedData,
    cards: before.cards,
    destination: saved === null ? null : saved.kind,
    sameTable: saved?.kind === 'table' && qr.kind === 'table' ? saved.tableId === qr.tableId : null,
    standalone: after.standalone,
    installed: after.installed,
    ordering: after.ordering,
  };
}
