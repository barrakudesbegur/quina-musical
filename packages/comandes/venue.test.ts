// The venue map: which icon a landmark shows (comandes's rule, in English and Catalan), and the table list read with
// and without the map's geometry (a comandes deployed before the map sends none: it reads as optional).
import assert from 'node:assert/strict';
import test from 'node:test';
import { TablesSchema } from './schemas.ts';
import { LANDMARK_ICONS, landmarkIcon } from './venue.ts';

test('a landmark’s icon: English and Catalan words, case and spaces ignored; anything else is a pin', () => {
  const words: Readonly<Record<string, readonly string[]>> = {
    bar: ['bar', 'barra'],
    stage: ['stage', 'escenari'],
    prizes: ['prizes', 'prize', 'premis', 'premi'],
    entrance: ['entrance', 'door', 'entrada', 'porta'],
    wc: ['wc', 'toilets', 'lavabo', 'lavabos'],
  };
  for (const [icon, list] of Object.entries(words)) {
    for (const word of list) assert.equal(landmarkIcon(word), icon, word);
  }
  assert.equal(landmarkIcon('Barra'), 'bar');
  assert.equal(landmarkIcon('  ESCENARI '), 'stage');
  assert.equal(landmarkIcon('Premis\n'), 'prizes');
  assert.equal(landmarkIcon(' WC'), 'wc');
  for (const other of [undefined, '', '   ', 'pin', 'guardarroba', 'la barra', 'escenari 🎤']) assert.equal(landmarkIcon(other), 'pin', String(other));
  assert.deepEqual(new Set(Object.keys(words)), new Set(LANDMARK_ICONS.filter((icon) => icon !== 'pin')), 'every icon but pin has its words');
});

const tableList = {
  tables: [
    { id: 'k7m2q', label: 'B3' },
    { id: '3hx9d', label: 'D4', areaId: 'are_1' },
  ],
  areas: [{ id: 'are_1', label: 'Carpa' }],
  version: 3,
};

test('the table list without a map parses, as comandes sends it today', () => {
  const parsed = TablesSchema.parse(tableList);
  assert.deepEqual(parsed, tableList);
  assert.ok(!('map' in parsed));
});

test('the table list with a map: landmarks with and without a size, areas, and an unknown table shape read as unknown', () => {
  const map = {
    width: 360,
    height: 388,
    tables: [
      { id: 'k7m2q', shape: 'rect', x: 110, y: 194, width: 56, height: 52, rotation: 0 },
      { id: '3hx9d', shape: 'round', x: 250, y: 246, width: 40, height: 40, rotation: 15 },
      { id: 'p4w8n', shape: 'hexagon', x: 40, y: 90, width: 56, height: 52, rotation: 0 },
    ],
    landmarks: [
      { id: 'lmk_bar', label: 'Barra', x: 180, y: 360, icon: 'bar', width: 344, height: 40 },
      { id: 'lmk_door', label: 'Porta', x: 10, y: 200 },
    ],
    areas: [{ id: 'are_1', label: 'Carpa', x: 0, y: 60, width: 360, height: 270 }],
  };
  const parsed = TablesSchema.parse({ ...tableList, map });
  assert.deepEqual(
    parsed.map?.tables.map((table) => table.shape),
    ['rect', 'round', 'unknown'],
  );
  assert.deepEqual(parsed.map.landmarks, map.landmarks);
  assert.deepEqual(parsed.map.areas, map.areas);
  assert.deepEqual([parsed.map.width, parsed.map.height], [360, 388]);
  assert.equal(TablesSchema.safeParse({ ...tableList, map: { ...map, width: 0 } }).success, false, 'a map has a size');
});
