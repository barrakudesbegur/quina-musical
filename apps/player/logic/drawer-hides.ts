// What the open drawers hide of the home, for `mark-bob` (ANIMATIONS.md): a mark a drawer hides stops bobbing until the
// drawer starts to move away. Every frame the main thread draws for the drawer (a tab's slide, a step of Premis)
// restyles each running animation behind it too (4 Dec, at 4× CPU: the bobs were a third of a Premis tab's style work).
// A drawer hides what lies wholly inside its box once it has settled; one that rises, is dragged, springs back or leaves
// hides nothing, since the home shows round it then. The garland is never under a drawer (the phone's sheets stop
// 6 rem below the top: sheet.css --sheet-top), so it never stops. Pure.

/** A box on the screen, px (a DOMRect's). */
export interface ScreenBox {
  top: number;
  left: number;
  right: number;
}

/** An open drawer's sheet: its box and whether it holds still where it settled. */
export interface SheetPlace {
  box: ScreenBox;
  /** Settled after its rise (`data-settled`) and not dragged, springing back or leaving. */
  still: boolean;
}

/** The boxes that hide what is under them: the still sheets'. */
export function hidingBoxes(sheets: readonly SheetPlace[]): ScreenBox[] {
  return sheets.filter((s) => s.still).map((s) => s.box);
}

/** Whether `box` lies wholly under one of the hiding boxes: below a sheet's top edge and between its sides (a sheet
 * reaches the screen's bottom edge, so what lies below it is off the screen). */
export function hidden(box: ScreenBox, hiding: readonly ScreenBox[]): boolean {
  return hiding.some((h) => box.top >= h.top && box.left >= h.left && box.right <= h.right);
}
