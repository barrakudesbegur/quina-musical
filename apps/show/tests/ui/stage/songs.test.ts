// The last songs on the projector: revealed only by landings, shown from their landing time, never more than 3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LandingInfo } from '@quina/protocol';
import { layoutKey, noteOf, playLayout, pruneNotes, revealedSongs, songsKey, undoNotes, visibleSongs, type PlayLayout, type SongLookup, type StageSong } from '../../../../stage/model/songs.ts';
import type { MotionView } from '../../../../stage/model/motion.ts';

const landing = (songId: number, position: number, atMs: number, undone = false): LandingInfo => ({
  songId,
  title: `T${songId}`,
  artist: `A${songId}`,
  position,
  atMs,
  undone,
});
const lookup: SongLookup = (id) => (id === 74 ? { title: 'Waka Waka', artist: 'Shakira' } : null);
const snap = (landings: LandingInfo[], position: number) => ({ landings, current: null, queue: { position, length: 77 } });

test('revealed songs come from counted landings, newest first', () => {
  const songs = revealedSongs(snap([landing(5, 0, 100), landing(9, 1, 200, true), landing(7, 1, 300)], 1), [], lookup);
  assert.deepEqual(songs.map((s) => s.songId), [7, 5]);
  assert.equal(songs[0].title, 'T7');
});

test('a landed event shows before its snapshot, titled from the catalog', () => {
  const songs = revealedSongs(snap([landing(7, 0, 100)], 0), [noteOf({ songId: 74, position: 1, atMs: 500 })], lookup);
  assert.deepEqual(songs.map((s) => [s.songId, s.title]), [[74, 'Waka Waka'], [7, 'T7']]);
});

test('an unknown song has no title rather than a made-up one', () => {
  const songs = revealedSongs(snap([], 0), [{ songId: 3, position: 0, atMs: 1 }], lookup);
  assert.equal(songs[0].title, null);
});

test('the snapshot wins over a note for the same position', () => {
  const songs = revealedSongs(snap([landing(7, 0, 100)], 0), [{ songId: 74, position: 0, atMs: 100 }], lookup);
  assert.deepEqual(songs.map((s) => s.songId), [7]);
});

test('current counts when no landing names it', () => {
  const state = { landings: [], current: { songId: 7, title: 'Boig', artist: 'Sau', hookId: 'h', posSec: 1, endsAtMs: null }, queue: { position: 4, length: 77 } };
  const songs = revealedSongs(state, [], lookup);
  assert.deepEqual(songs.map((s) => [s.songId, s.title, s.atMs]), [[7, 'Boig', 0]]);
});

test('notes are dropped once a later snapshot covers them, kept when newer', () => {
  const notes = [
    { songId: 1, position: 3, atMs: 1000 },
    { songId: 2, position: 4, atMs: 3000 },
  ];
  assert.deepEqual(pruneNotes(notes, { atMs: 2000, queue: { position: 3, length: 77 } }).map((n) => n.songId), [2]);
  // A snapshot that says position 4 does not count (undone) and is newer than the note: the note goes.
  assert.deepEqual(pruneNotes(notes, { atMs: 4000, queue: { position: 3, length: 77 } }), []);
});

test('Back drops the undone landing', () => {
  const notes = [
    { songId: 1, position: 3, atMs: 1000 },
    { songId: 2, position: 4, atMs: 3000 },
  ];
  assert.deepEqual(undoNotes(notes, { position: 4 }).map((n) => n.songId), [1]);
});

test('a song shows from its landing time, and only the last 3', () => {
  const songs = revealedSongs(snap([landing(1, 0, 100), landing(2, 1, 200), landing(3, 2, 300), landing(4, 3, 400), landing(5, 4, 1000)], 4), [], lookup);
  assert.deepEqual(visibleSongs(songs, 999, 3).map((s) => s.songId), [4, 3, 2], 'the next landing is not shown early');
  assert.deepEqual(visibleSongs(songs, 1000, 3).map((s) => s.songId), [5, 4, 3]);
  assert.equal(songsKey(visibleSongs(songs, 1000, 1)), '5@1000');
});

// 29 Nov, F3 (the user: «when a spin starts the song on the title should animate to become the new card … the title
// would be gone while spinning and when lands the new one shows up (now it doesnt show until the next song lands)»):
// until then the title held the current song through the Spin, dimmed, and the song became a played card only when the
// next one landed. Now it becomes the newest card as the Spin starts, there is no title while the drum turns, and the
// landed song is the title from its landing, with the row as it was.
test('the title becomes the newest played card as the Spin starts, and the landed song is the title from its landing', () => {
  const song = (songId: number, atMs: number) => ({ songId, title: `T${songId}`, artist: `A${songId}`, atMs });
  const played = [song(5, 5000), song(4, 4000), song(3, 3000), song(2, 2000)];
  const landed = [song(7, 7000), ...played];
  // A Spin from 6100 to 7000 (its `transition.scheduled`, then the snapshot's transition); null once the snapshot drops it.
  const spin: MotionView = { kind: 'spin', startAtMs: 6100, landAtMs: 7000, sinceMs: null, autoReleaseAtMs: null };
  const ids = (layout: PlayLayout) => ({ title: layout.title?.songId ?? null, row: layout.row.map((s) => s.songId) });
  const at = (songs: StageSong[], motion: MotionView | null, nowMs: number) => ids(playLayout(songs, motion, nowMs, 3));
  // Song 5 plays: its title, the three before it in the row; the Spin isn't under way yet.
  assert.deepEqual(at(played, null, 6000), { title: 5, row: [4, 3, 2] });
  assert.deepEqual(at(played, spin, 6050), { title: 5, row: [4, 3, 2] });
  // The Spin starts: no title, song 5 is the newest card.
  assert.deepEqual(at(played, spin, 6100), { title: null, row: [5, 4, 3] });
  // Its landing time has passed but nothing has arrived yet: still turning, never song 5's title back.
  assert.deepEqual(at(played, spin, 7050), { title: null, row: [5, 4, 3] });
  // The snapshot naming the landing arrives a moment before its time (the Spin is over in it): still no title then.
  assert.deepEqual(at(landed, null, 6990), { title: null, row: [5, 4, 3] });
  // The landing: song 7 is the title at once, the row stays, whether the snapshot has dropped the Spin yet or not
  // (`transition.landed` came first).
  assert.deepEqual(at(landed, null, 7000), { title: 7, row: [5, 4, 3] });
  assert.deepEqual(at(landed, spin, 7040), { title: 7, row: [5, 4, 3] });
  // The landing came first and the stage dropped the Spin's note, while the snapshot still has it, its landing time a
  // hair later than the landing's own stamp (the engine stamps them apart): still song 7's title, never a row with it.
  assert.deepEqual(at([song(7, 6999.99), ...played], { ...spin, startAtMs: null }, 7040), { title: 7, row: [5, 4, 3] });
  // A cancelled Spin: song 5 is the title again.
  assert.deepEqual(at(played, null, 6500), { title: 5, row: [4, 3, 2] });
  // A page that joined mid-Spin (no start known): turning until its landing time's song shows.
  const joined: MotionView = { ...spin, startAtMs: null };
  assert.deepEqual(at(played, joined, 6500), { title: null, row: [5, 4, 3] });
  assert.deepEqual(at(landed, joined, 7040), { title: 7, row: [5, 4, 3] });
  // The first Spin of a round: nothing landed, nothing shows.
  assert.deepEqual(ids(playLayout([], spin, 6500, 3)), { title: null, row: [] });
  assert.notEqual(layoutKey(playLayout(played, null, 6000, 3)), layoutKey(playLayout(played, spin, 6100, 3)));
  assert.equal(layoutKey(playLayout(played, spin, 6100, 3)), layoutKey(playLayout(landed, null, 6990, 3)));
});

// The verify of 29 Nov (273ca5d4): Següent ends a Line's Celebration and starts a Spin about 100 ms later; the play
// screen came in with the previous title, which faded in over the Celebration's plate and then flew into the row.
test('a play screen that comes in with a Spin about to start shows no title: the current song is already the newest card', () => {
  const song = (songId: number, atMs: number) => ({ songId, title: `T${songId}`, artist: `A${songId}`, atMs });
  const played = [song(5, 5000), song(4, 4000), song(3, 3000), song(2, 2000)];
  const spin: MotionView = { kind: 'spin', startAtMs: 20_115, landAtMs: 27_000, sinceMs: null, autoReleaseAtMs: null };
  const ids = (layout: PlayLayout) => ({ title: layout.title?.songId ?? null, row: layout.row.map((s) => s.songId) });
  // Without waiting (a Spin pressed during a song starts on the music's phrase): the title stays until the Spin starts.
  assert.deepEqual(ids(playLayout(played, spin, 20_000, 3)), { title: 5, row: [4, 3, 2] });
  // Waiting for it: no title before it starts, and the same once it turns, so nothing moves at its start.
  assert.deepEqual(ids(playLayout(played, spin, 20_000, 3, true)), { title: null, row: [5, 4, 3] });
  assert.equal(layoutKey(playLayout(played, spin, 20_000, 3, true)), layoutKey(playLayout(played, spin, 20_200, 3, true)));
  // Its landing shows the landed title as usual; without a motion, waiting changes nothing.
  assert.deepEqual(ids(playLayout([song(9, 27_000), ...played], spin, 27_000, 3, true)), { title: 9, row: [5, 4, 3] });
  assert.deepEqual(ids(playLayout(played, null, 20_000, 3, true)), { title: 5, row: [4, 3, 2] });
});
