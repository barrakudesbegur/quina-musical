// The next song's panel (components/NextSong.svelte) and what the console names of it while it's folded away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIXTURES, type FullState } from '../../../../../packages/ui/fixtures/states.ts';
import { nextFace, shownNextId } from '../../../../console/logic/next-song.ts';
import { shouldMorph } from '../../../../console/logic/next-to-now.ts';

const state = (name: string): FullState => FIXTURES[name]!(Date.now()).state as FullState;

test('the panel says the next song, or why none comes', () => {
  const play = state('play');
  assert.ok(play.next);
  const { songId, title, artist } = play.next;
  assert.deepEqual(nextFace(play), { kind: 'song', songId, title, artist, pending: false });
  assert.deepEqual(nextFace({ ...play, pending: 'next' }), { kind: 'song', songId, title, artist, pending: true });
  const last = { ...play, next: null, queue: { position: play.queue.length - 1, length: play.queue.length } };
  assert.deepEqual(nextFace(last), { kind: 'queueOver' });
  assert.deepEqual(nextFace(state('finaleWin')), { kind: 'song', ...pick(state('finaleWin')) }, 'before the winner is known');
  assert.deepEqual(nextFace(state('finaleCelebrationStart')), { kind: 'finaleOver' });
});

const pick = (s: FullState) => ({ songId: s.next!.songId, title: s.next!.title, artist: s.next!.artist, pending: false });

test('no panel and no button where no song is named: the doors, an intro, the Shuffle, a Break and the end', () => {
  assert.equal(nextFace(null), null);
  for (const name of ['before', 'openingWelcome', 'roundStart', 'shuffle', 'interval', 'after']) assert.equal(nextFace(state(name)), null, name);
});

test('hidden, a landing flies in no song: the panels swap at once, as for a song nobody saw', () => {
  const play = state('play');
  const landed = play.next!.songId;
  assert.equal(shouldMorph(landed, shownNextId(play, false), false), true);
  assert.equal(shownNextId(play, true), null);
  assert.equal(shouldMorph(landed, shownNextId(play, true), false), false);
});

test('the folded button is the same record for every song, and never turns by itself', () => {
  const read = (file: string) => fs.readFileSync(path.resolve(import.meta.dirname, '../../../../..', file), 'utf8');
  const disc = /<span class="next-song__disc"[^>]*>.*<\/span>/.exec(read('apps/console/components/NextSong.svelte'))?.[0];
  assert.equal(disc, '<span class="next-song__disc" aria-hidden="true"><StickerIcon name="record" /></span>', 'nothing of the song goes in');
  const rule = /\.next-song__disc \{[^}]*\}/.exec(read('apps/console/console.css'))?.[0] ?? '';
  assert.match(rule, /rotate: calc\(\(1 - var\(--next-fold\)\)/, 'its turn is the fold’s');
  assert.doesNotMatch(rule, /animation/);
});

test('hidden, no alert names the song that didn’t load: it is still the next one', () => {
  const app = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../console/App.svelte'), 'utf8');
  assert.match(app, /alert === 'loadFailed' && !model\.nextHidden \? snap\?\.musicAlert\?\.song\?\.title/);
});
