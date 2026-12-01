// B14 · MapPicker's geometry (MapPicker.svelte): a plan drawn to scale from its own units (a venue map's), the pieces
// that touch joined into runs (a long table), and the narrowest width the plan may draw at so every piece keeps a
// finger's target. Pure, so the tests read it.
import type { IconName } from './types.ts';

/** A piece to pick: its centre (`x`, `y`), size and turn (degrees, clockwise, about its centre), in the plan's units. */
export interface PlanPiece {
  readonly id: string;
  /** The words on it. */
  readonly label: string;
  /** Its accessible name («Taula B3»). */
  readonly name: string;
  readonly shape: 'rect' | 'round';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
}

/** Words that help find the way, never picked: a band (with a size, `x`, `y` its centre) or a point (no size). */
export interface PlanMark {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  readonly x: number;
  readonly y: number;
  readonly width: number | null;
  readonly height: number | null;
}

/** A named part of the plan: a faint dashed rectangle from its top-left corner. */
export interface PlanArea {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Plan {
  readonly width: number;
  readonly height: number;
  readonly pieces: readonly PlanPiece[];
  readonly marks: readonly PlanMark[];
  readonly areas: readonly PlanArea[];
}

/** Pieces drawn as one: a lone piece, or a long table of pieces that touch, top to bottom. Its box from its top-left. */
export interface PlanRun {
  readonly pieces: readonly PlanPiece[];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** A lone piece's turn (a run is never turned). */
  readonly rotation: number;
  readonly shape: 'rect' | 'round';
}

/** How far apart two edges may be and still touch (units). */
const TOUCH = 0.5;

/** Whether `below` continues `above`'s long table: the same x and width, neither turned, their edges meeting. */
function touches(above: PlanPiece, below: PlanPiece): boolean {
  return (
    above.shape === 'rect' &&
    below.shape === 'rect' &&
    above.rotation === 0 &&
    below.rotation === 0 &&
    Math.abs(above.x - below.x) < TOUCH &&
    Math.abs(above.width - below.width) < TOUCH &&
    Math.abs(above.y + above.height / 2 - (below.y - below.height / 2)) < TOUCH
  );
}

/** The plan's pieces as runs: pieces that touch (same x, width, rotation 0, edges meeting) join into one long table. */
export function planRuns(pieces: readonly PlanPiece[]): PlanRun[] {
  const sorted = pieces.toSorted((a, b) => a.x - b.x || a.y - b.y);
  const groups: PlanPiece[][] = [];
  for (const piece of sorted) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (group !== undefined && last !== undefined && touches(last, piece)) group.push(piece);
    else groups.push([piece]);
  }
  return groups.map((group) => {
    const first = group[0] as PlanPiece;
    const last = group.at(-1) as PlanPiece;
    const top = first.y - first.height / 2;
    return {
      pieces: group,
      x: first.x - first.width / 2,
      y: top,
      width: first.width,
      height: last.y + last.height / 2 - top,
      rotation: group.length === 1 ? first.rotation : 0,
      shape: group.length === 1 ? first.shape : 'rect',
    };
  });
}

/**
 * The narrowest the plan may draw (px) so that every piece's own rectangle, its share of the long table's outline and
 * dividers included, stays at least `target` px on its short side: under it the plan scrolls sideways instead of
 * shrinking. 0 with no pieces.
 */
export function planMinWidth(plan: Pick<Plan, 'width' | 'pieces'>, target = 44): number {
  const smallest = Math.min(...plan.pieces.map((piece) => Math.min(piece.width, piece.height)));
  return Number.isFinite(smallest) && smallest > 0 ? Math.ceil((target * plan.width) / smallest) : 0;
}

/** A piece's rectangle in px when the plan draws `px` wide. */
export function pieceSizeAt(plan: Pick<Plan, 'width'>, piece: Pick<PlanPiece, 'width' | 'height'>, px: number): { readonly width: number; readonly height: number } {
  const scale = px / plan.width;
  return { width: piece.width * scale, height: piece.height * scale };
}

/** A box (top-left, size, in the plan's units) as percentages of the plan: it scales with the plan's drawn width. */
export function percentBox(plan: Pick<Plan, 'width' | 'height'>, box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): string {
  const pct = (value: number, total: number): string => `${((value / total) * 100).toFixed(4)}%`;
  return `left:${pct(box.x, plan.width)};top:${pct(box.y, plan.height)};width:${pct(box.width, plan.width)};height:${pct(box.height, plan.height)}`;
}

/** A mark's box: a band's rectangle from its centre, or null for a point. */
export function bandBox(mark: PlanMark): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null {
  if (mark.width === null || mark.height === null) return null;
  return { x: mark.x - mark.width / 2, y: mark.y - mark.height / 2, width: mark.width, height: mark.height };
}

/**
 * Whether a band's words fit beside its two icons: the words' whole width, each icon's width and the gap after it,
 * within the band's width inside its padding (px; half a pixel of rounding allowed). Not fitting, the icons go first,
 * then the words are cut with an ellipsis.
 */
export function bandFits(size: { readonly words: number; readonly icon: number; readonly gap: number; readonly inner: number }): boolean {
  return size.words + 2 * (size.icon + size.gap) <= size.inner + 0.5;
}

/** A label long enough to step down a size and wrap to three lines (a free-text name such as «Taula dels avis»). */
export const isLongLabel = (label: string): boolean => [...label].length > 6;
