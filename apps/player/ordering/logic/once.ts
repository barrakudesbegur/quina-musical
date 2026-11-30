// Moments that play once per order on this phone, whichever page shows it (the number rolling in, «PAGADA ✓»): kept
// for the visit, in memory.

export type OnceMoment = 'reveal' | 'paidStamp';

const played: Readonly<Record<OnceMoment, Set<string>>> = { reveal: new Set(), paidStamp: new Set() };

/** True the first time `moment` is asked for `orderId` in this visit; false after. */
export function firstTime(moment: OnceMoment, orderId: string): boolean {
  const seen = played[moment];
  if (seen.has(orderId)) return false;
  seen.add(orderId);
  return true;
}
