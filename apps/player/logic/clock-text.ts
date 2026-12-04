// A line of text holding clock times («Comencem cap a les 10:00 pm (4:59)»), split so each time's am/pm can sit in its
// own `.unit`: Londrina's capitals leave it as it is (D114). The times come from packages/rules/time.ts formatClock
// ("10:14 pm"); the space before an am/pm becomes a no-break space, so a time never wraps away from it. Pure.

export interface TextPart {
  text: string;
  /** An am/pm after a clock time. */
  unit: boolean;
}

const PERIOD = /(?<=\d:\d\d) (am|pm)\b/g;

export function clockTextParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const m of text.matchAll(PERIOD)) {
    parts.push({ text: `${text.slice(from, m.index)}\u00a0`, unit: false });
    parts.push({ text: m[1], unit: true });
    from = m.index + m[0].length;
  }
  if (from < text.length || !parts.length) parts.push({ text: text.slice(from), unit: false });
  return parts;
}

/** A countdown that may run past an hour (the header's to the night's start, B5): «1:04:05», and «4:05» under an hour
 *  (packages/rules/time.ts formatCountdown's "m:ss"). */
export function longCountdown(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const mss = `${Math.floor((s % 3600) / 60)}:${String(s % 60).padStart(2, '0')}`;
  return h ? `${h}:${mss.padStart(5, '0')}` : mss;
}
