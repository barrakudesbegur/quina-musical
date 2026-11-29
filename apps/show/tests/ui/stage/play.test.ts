// The play screen as the agreed board draws it (D294, Abans-28nov-Projector-Joc; the Desgraciat's play screen follows
// it): the drum's band where the board's drum is, the round's gold plate, the ink-stroked title and gold artist, the
// three songs before the current one, and the starry night under everything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STAGE } from '../../../../stage/config.ts';
import { playLayout, type StageSong } from '../../../../stage/model/songs.ts';

const STAGE_DIR = new URL('../../../../stage/', import.meta.url);
const CSS = readFileSync(new URL('stage.css', STAGE_DIR), 'utf8');
const PLAY = readFileSync(new URL('render/play.ts', STAGE_DIR), 'utf8');
const TOKENS = readFileSync(new URL('../../packages/ui/tokens.css', STAGE_DIR), 'utf8');

/** The stage.css rule with exactly this selector (its own, not a selector list that ends with it). */
function rule(selector: string): string {
  let at = CSS.indexOf(`\n${selector} {`);
  while (at > 0 && CSS[at - 1] === ',') at = CSS.indexOf(`\n${selector} {`, at + 1);
  assert.ok(at >= 0, `no rule ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at));
}

test("the drum's band is the board's drum: 560 px from 72 px down the box", () => {
  assert.deepEqual({ ...STAGE.drumBand }, { top: 72, height: 560 });
});

test('the round on its gold plate in the top-left corner, over the garland', () => {
  assert.match(PLAY, /new RoundTitle\('p', 'plate play__round'\)/);
  assert.match(PLAY, /round\.root\.dataset\.color = 'gold'/);
  const plate = rule('.play__round');
  for (const piece of ['top: 40px', 'left: 36px', 'font-size: 3rem', '-webkit-text-stroke: 8px', '--plate-border: 5px', '--plate-gloss: 0px']) {
    assert.ok(plate.includes(piece), `.play__round: ${piece}`);
  }
});

test('the title in white with a 10 px ink stroke, the artist in gold, from 640 px', () => {
  assert.ok(rule('.scene--play').includes('--stage-play-title-top: 640px'));
  const title = rule('.play__title');
  // At its agreed size (D344: `--text-fit-scale` is 1 unless a long title shrinks; text-fit.test.ts).
  for (const piece of ['--text-fit-max: 112px', 'color: var(--color-white)', '-webkit-text-stroke: calc(10px * var(--text-fit-scale, 1)) var(--color-line)', 'text-shadow: 0 calc(8px * var(--text-fit-scale, 1)) 0']) {
    assert.ok(title.includes(piece), `.play__title: ${piece}`);
  }
  const artist = rule('.play__artist');
  assert.ok(artist.includes('color: var(--color-accent)') && artist.includes('--text-fit-max: 52px'));
});

test('the row shows the three songs before the current one, fading along it', () => {
  const song = (songId: number, atMs: number): StageSong => ({ songId, atMs, title: `t${songId}`, artist: `a${songId}` });
  const songs = [song(5, 500), song(4, 400), song(3, 300), song(2, 200), song(1, 100)];
  const layout = playLayout(songs, null, 1000, STAGE.recentSongs);
  assert.equal(layout.title?.songId, 5, 'the current one (5) is the title, not a tile');
  assert.deepEqual(layout.row.map((s) => s.songId), [4, 3, 2]);
  assert.match(PLAY, /playLayout\(this\.songs, motion, nowMs, STAGE\.recentSongs, this\.waitForSpin\)/, 'the scene draws that layout (and the Spin\'s: songs.test.ts)');
  const row = rule('.play__recent');
  assert.ok(row.includes('bottom: 36px') && row.includes('inset-inline: 40px') && row.includes('gap: 28px'));
  assert.ok(rule('.play__recent .song-tile:nth-child(2)').includes('opacity: 0.92'));
  assert.ok(rule('.play__recent .song-tile:nth-child(3)').includes('opacity: 0.84'));
  assert.ok(!/\.song-tile:first-child \{\s*box-shadow/.test(CSS), 'no gold ring on the first tile');
});

test("the ground is the boards' starry night, fixed to the screen like the show page's under the band", () => {
  assert.ok(TOKENS.includes('--sky-stars-large-size: 170px 170px, 104px 104px'));
  const ground = rule('.stage__backdrop,\n.stage__drum-cover');
  for (const piece of ['var(--sky-stars-large)', 'var(--sky-stars-large-size)', 'background-attachment: fixed']) assert.ok(ground.includes(piece), piece);
});
