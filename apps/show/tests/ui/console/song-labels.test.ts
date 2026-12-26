// The song panels on the console's left column draw no «Ara sona» or «Següent» label (the user's F16, 29 Nov): the
// headings stay, visually hidden, as the regions' only names for a screen reader. NowLine (the one-line «Ara sona» over
// the pads and the Check board) draws none either (the questions page's Q3): it is spoken, its section's name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { S } from '../../../../console/strings.ts';

const CONSOLE_DIR = path.resolve(import.meta.dirname, '../../../../console/components');
const read = (f: string) => fs.readFileSync(path.join(CONSOLE_DIR, f), 'utf8');

test('«Ara sona» names NowPlaying and IntervalMusic, undrawn; a throw song keeps its chip', () => {
  const now = read('NowPlaying.svelte');
  assert.match(now, /<h2 class="visually-hidden" id="\{uid\}-title">\{S\.nowPlaying\.title\}<\/h2>/);
  assert.match(now, /<span class="visually-hidden">\{S\.nowPlaying\.title\}<\/span><ThrowChip song=\{thrown\.song\} \/>/);
  assert.doesNotMatch(now, /<h2 class="panel__label" id="\{uid\}-title">\{S\.nowPlaying\.title\}/);
  const music = read('IntervalMusic.svelte');
  assert.match(music, /<h2 class="visually-hidden" id="\{uid\}-title">\{S\.intervalMusic\.title\}<\/h2>/);
  // Its heading is the hidden one in every case; a throw song's chip starts the artist's line (in that line's height)
  assert.equal(music.match(/<h2 /g)?.length, 1, 'one heading, a throw song or not');
  assert.match(music, /<p class="now-playing__artist interval-music__line"><ThrowChip song=\{playingThrow\.song\} \/>/);
});

test('«Següent» names NextSong, undrawn, with «private» spoken', () => {
  const next = read('NextSong.svelte');
  const headings = [...next.matchAll(/<h2 class="([^"]+)" id="\{uid\}-title">([^<]*)<\/h2>/g)];
  assert.equal(headings.length, 1, 'one heading: the song, «Final de la cua», and folded away');
  for (const [, cls, text] of headings) {
    assert.equal(cls, 'visually-hidden');
    assert.equal(text, '{S.nextSong.title} ({S.nextSong.private})');
  }
});

test('the one-line «Ara sona» draws no label (Q3): its section is named «Ara sona: <title>, <artist>»', () => {
  const line = read('NowLine.svelte');
  assert.doesNotMatch(line, /panel__label|now-line__label/);
  assert.match(line, /aria-label=\{S\.nowLine\.aria\(/);
  assert.equal(S.nowLine.aria('Boig Per Tu, Sau'), 'Ara sona: Boig Per Tu, Sau');
});
