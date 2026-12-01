// The table map's plan (UX.md § 4.9; COMPONENTS.md › the table map): comandes's venue map, as the public table list
// carries it (`Tables.map`), turned into what the design system's MapPicker draws: each table with its label (the
// list's) and its name for screen readers («Taula B3»), each landmark as a band (it has a size) or a point (it
// hasn't), with the icon comandes's own `landmarkIcon` names drawn in the design system's line icons, and the areas.
// The drawing itself (the scale, the long tables, the targets) is MapPicker's. Pure.
import { landmarkIcon, type LandmarkIcon, type Tables } from '../../../../packages/comandes/index.ts';
import type { Plan } from '../../../../packages/ui/components/map-plan.ts';
import type { IconName } from '../../../../packages/ui/components/types.ts';
import { O } from '../strings.ts';

/** comandes's landmark icon in the design system's line icons: the stage's music notes, the prizes' gift, the bar's glass. */
export const LANDMARK_LINE_ICONS: Readonly<Record<LandmarkIcon, IconName>> = {
  stage: 'music',
  prizes: 'gift',
  bar: 'glass',
  entrance: 'map-pin',
  wc: 'map-pin',
  pin: 'map-pin',
};

/** The plan to draw, or null when there's nothing to pick on it (no map, or no table on it): the empty state. */
export function venuePlan(tables: Tables): Plan | null {
  const map = tables.map;
  if (map === undefined) return null;
  const labels = new Map(tables.tables.map((table) => [table.id, table.label]));
  const pieces = map.tables.flatMap((table) => {
    // A table on the map that the list doesn't name isn't one a customer can pick.
    const label = labels.get(table.id);
    if (label === undefined) return [];
    return [
      {
        id: table.id,
        label,
        name: O.tableName(label),
        shape: table.shape === 'round' ? ('round' as const) : ('rect' as const),
        x: table.x,
        y: table.y,
        width: table.width,
        height: table.height,
        rotation: table.rotation,
      },
    ];
  });
  if (pieces.length === 0) return null;
  return {
    width: map.width,
    height: map.height,
    pieces,
    // A band needs both sizes; with one alone it draws as a point.
    marks: map.landmarks.map((landmark) => {
      const band = landmark.width !== undefined && landmark.height !== undefined;
      return {
        id: landmark.id,
        label: landmark.label,
        icon: LANDMARK_LINE_ICONS[landmarkIcon(landmark.icon)],
        x: landmark.x,
        y: landmark.y,
        width: band ? (landmark.width ?? null) : null,
        height: band ? (landmark.height ?? null) : null,
      };
    }),
    areas: map.areas.map((area) => ({ id: area.id, label: area.label, x: area.x, y: area.y, width: area.width, height: area.height })),
  };
}
