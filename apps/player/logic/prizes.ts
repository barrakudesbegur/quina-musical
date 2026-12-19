// The Premis drawer (D244, answering U30; board Mobil-Premis-D244): one round at a time behind P1's round selector
// (‹ Quina 3 ARA ›), each page P2's content: each bundle under its TitleRule («Línia», «Quina»), its prizes as one list
// in the organizers' order (PrizeLine.items), each with its giver's logo (the user, 4 Dec 2026). A round still secret
// shows «Premis sorpresa» and the night's sponsors instead (the page is the component's; components-v2.md § 11.11).
// Pure, tested in node.
import type { PrizeRound } from './view.ts';

/** An itemised prize stays one prize. The spaced dot is readable in plain-text views and Admin's single-line
 * detail field. Never guess at comma-separated prose or split a Catalan interpunct (e.g. «capil·lar»). */
export function prizeContents(detail: string | null): string[] {
  const items = detail?.split(' · ').map((part) => part.trim()).filter(Boolean) ?? [];
  return items.length > 1 ? items : [];
}

/**
 * The round the drawer opens on: the one Horari asked for, else the round in focus (the intro's, the Interval's next,
 * the current one), else the first planned round; null without any round. A number the plan doesn't list falls back
 * the same way.
 */
export function prizesStartRound(rounds: readonly PrizeRound[], asked: number | null | undefined, focus: number | null): number | null {
  const has = (n: number | null | undefined): n is number => n !== null && n !== undefined && rounds.some((r) => r.number === n);
  if (has(asked)) return asked;
  if (has(focus)) return focus;
  return rounds[0]?.number ?? null;
}

/** The round one step from `current` (−1: ‹, +1: ›), or null at either end. */
export function stepRound(rounds: readonly PrizeRound[], current: number, by: -1 | 1): number | null {
  const i = rounds.findIndex((r) => r.number === current);
  if (i < 0) return null;
  return rounds[i + by]?.number ?? null;
}
