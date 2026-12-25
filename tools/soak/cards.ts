// The printed cards, and who has won, worked out here from the landings alone and never from the engine's own code: the
// run compares the two, so a wrong winner on the night would show as a disagreement.
import fs from 'node:fs';

interface PrintedCard {
  id: number;
  type: string;
  sides: { side: number; lines: { id: number }[][] }[];
}
export interface RoundRules {
  cardType: string;
  side: number;
}

export class Cards {
  private readonly byId = new Map<number, PrintedCard>();
  readonly sold = new Set<number>();

  constructor(file: string) {
    for (const card of JSON.parse(fs.readFileSync(file, 'utf8')) as PrintedCard[]) this.byId.set(card.id, card);
  }

  sell(from: number, to: number): void {
    for (let id = from; id <= to; id++) if (this.byId.has(id)) this.sold.add(id);
  }

  lines(id: number, side: number): number[][] {
    return this.byId.get(id)?.sides.find((s) => s.side === side)?.lines.map((line) => line.map((song) => song.id)) ?? [];
  }

  type(id: number): string | null {
    return this.byId.get(id)?.type ?? null;
  }

  /** The sold cards the round plays. */
  playing(round: RoundRules): number[] {
    return [...this.sold].filter((id) => this.type(id) === round.cardType).sort((a, b) => a - b);
  }

  withLine(round: RoundRules, landed: ReadonlySet<number>): number[] {
    return this.playing(round).filter((id) => this.lines(id, round.side).some((line) => line.every((song) => landed.has(song))));
  }

  full(round: RoundRules, landed: ReadonlySet<number>): number[] {
    return this.playing(round).filter((id) => this.lines(id, round.side).flat().every((song) => landed.has(song)));
  }

  has(kind: 'line' | 'bingo', id: number, round: RoundRules, landed: ReadonlySet<number>): boolean {
    if (this.type(id) !== round.cardType) return false;
    const lines = this.lines(id, round.side);
    return kind === 'line' ? lines.some((line) => line.every((song) => landed.has(song))) : lines.length > 0 && lines.flat().every((song) => landed.has(song));
  }

  songs(id: number, side: number): number[] {
    return this.lines(id, side).flat();
  }
}
