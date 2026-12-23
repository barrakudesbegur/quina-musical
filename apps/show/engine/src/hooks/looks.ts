// How each slot looks: its own shape and its own colour, so hooks of one kind are told apart at a glance (and by shape
// alone for whoever doesn't tell the colours).
import { kindOf, type SlotId } from './slots.ts';

export interface SlotLook {
  name: string;
  color: string;
  /** An SVG path in a 16 × 16 box. */
  path: string;
}

const STAR = 'M8 1.2 10 5.7 14.9 6.2 11.2 9.5 12.3 14.4 8 11.8 3.7 14.4 4.8 9.5 1.1 6.2 6 5.7Z';
const DIAMOND = 'M8 1 15 8 8 15 1 8Z';
const TRIANGLE = 'M8 1.8 15 14H1Z';
const CIRCLE = 'M8 2a6 6 0 1 0 0 12A6 6 0 1 0 8 2Z';
const SQUARE = 'M3.6 2.5h8.8a1.1 1.1 0 0 1 1.1 1.1v8.8a1.1 1.1 0 0 1-1.1 1.1H3.6a1.1 1.1 0 0 1-1.1-1.1V3.6a1.1 1.1 0 0 1 1.1-1.1Z';
const HEXAGON = 'M4.5 2h7L15 8l-3.5 6h-7L1 8Z';
const PLUS = 'M5.7 1.5h4.6v4.2h4.2v4.6h-4.2v4.2H5.7v-4.2H1.5V5.7h4.2Z';
const DROP = 'M8 1C11 5 13 7.4 13 10a5 5 0 0 1-10 0C3 7.4 5 5 8 1Z';
const MOON = 'M10.8 1.6A6.8 6.8 0 1 0 14.6 11 5.6 5.6 0 0 1 10.8 1.6Z';

const RESERVES: readonly [color: string, path: string][] = [
  ['#4fd1a1', CIRCLE], ['#ff8a5c', SQUARE], ['#f27bbd', HEXAGON], ['#b9d94a', PLUS], ['#5fd4e0', DROP], ['#d9b38c', MOON],
];

export function lookOf(slot: SlotId): SlotLook {
  const n = Number(slot.split('-')[1]) || 1;
  switch (kindOf(slot)) {
    case 'best': return { name: 'Best', color: '#ffc83d', path: STAR };
    case 'alternate': return n === 1 ? { name: 'Alternate 1', color: '#4da3ff', path: DIAMOND } : { name: 'Alternate 2', color: '#a98bff', path: TRIANGLE };
    case 'reserve': {
      const [color, path] = RESERVES[(n - 1) % RESERVES.length];
      return { name: n === 1 ? 'Reserve' : `Reserve ${n}`, color, path };
    }
  }
}
