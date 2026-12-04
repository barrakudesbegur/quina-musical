// B15 · ChoiceCards' rules, pure (ChoiceCards.svelte; apps/player/ordering/COMPONENTS.md): how many columns a grid of
// picture cards takes for its count, and how big its pictures are (4 Dec, the user: "a grid that adapts on the
// available options count"; the layout mockups' pick: two side by side with 96 px pictures, four as 2 × 2 with 80 px,
// three and five or more in rows of three with 72 px and the last row centred; four columns left «Coca-Cola Zero» no
// room).

/** The grid's columns for `count` cards. */
export function cardColumns(count: number): 2 | 3 {
  return count === 3 || count >= 5 ? 3 : 2;
}

/** The pictures' size for `count` cards: `l` 96 px (one or two), `m` 80 px (2 × 2), `s` 72 px (rows of three). */
export function cardPicture(count: number): 'l' | 'm' | 's' {
  if (count <= 2) return 'l';
  return cardColumns(count) === 2 ? 'm' : 's';
}

/** A name as a card shows it: its hyphens never break («Coca‑Cola Zero» wraps at the space, never after «Coca-»). */
export function unbrokenHyphens(text: string): string {
  return text.replaceAll('-', '‑');
}
