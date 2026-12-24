// The Suspense lab's remix (tools/suspense-lab): its clock, its notes and its steps. How it sounds is judged by ear.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STYLES } from '../tools/suspense-lab/styles.ts';
import { chordAt, clockOf, openRemix, rateAt, releaseBar, remixBar, songAt, stepAt, warp, type Harmony } from '../tools/suspense-lab/remix.ts';
import { callOf } from '../tools/suspense-lab/tension.ts';

/** 130 BPM for 40 bars, drifting a little, on a loop of four chords, the third of the last one unheard. */
function song(bpm = 130, more: Partial<Harmony> = {}): Harmony {
  const chords = [
    { root: 9, quality: 'min', notes: [9, 0, 4], bass: 9 }, { root: 5, quality: 'maj', notes: [5, 9, 0], bass: 9 },
    { root: 0, quality: 'maj', notes: [0, 4, 7], bass: 0 }, { root: 7, quality: 'maj', notes: [7, 2], bass: null },
  ] as const;
  let sec = 10;
  const beats = Array.from({ length: 160 }, (_, k) => {
    const c = chords[Math.floor(k / 4) % 4];
    const row = { beat: k, sec, inBar: k % 4, ...c, notes: [...c.notes], voice: [k % 8 < 6 ? 1 : 0, 0.9] as [number, number] };
    sec += (60 / bpm) * (1 + 0.01 * Math.sin(k / 9));
    return row;
  });
  return { songId: 1, title: '', artist: '', bpm, cents: 0, hookSec: 10, fromSec: 9, toSec: sec, endSec: sec, beats, swing: { half: 1, twoThirds: 0.4 }, check: { drumLagMs: 0 }, ...more };
}
const press = { at: 100, songSec: 20 };

test('the climb: the song seconds a source plays are the clock the kit is placed on', () => {
  const w = warp(50, 30, 37, 1.22);
  let played = 30;
  const dt = 1e-4;
  for (let t = 50; t < 60; t += dt) {
    if (Math.abs(clockOf(w, played) - t) > 1e-3) assert.fail(`${played} s of the song at ${t}, not ${clockOf(w, played)}`);
    played += rateAt(w, t + dt / 2) * dt;
  }
  assert.equal(clockOf(w, 37), 50 + w.climbSec);
});

test('it starts on the next bar of the song, and its beats are the song’s however they drift', () => {
  const h = song();
  const r = openRemix(h, STYLES[0], press);
  assert.equal(h.beats[r.first].inBar, 0);
  assert.ok(h.beats[r.first].sec > press.songSec && h.beats[r.first].sec - press.songSec < 2.1);
  for (const [bar, beat] of [[0, 0], [2, 3], [9, 1]]) assert.ok(Math.abs(songAt(r, bar, beat * 4) - h.beats[r.first + bar * 4 + beat].sec) < 1e-9);
});

test('no song is sped up past what still sounds like its singer, and a slow song counts double', () => {
  for (const style of STYLES) for (const bpm of [85, 100, 120, 130, 150]) {
    const r = openRemix(song(bpm), style, press);
    assert.ok(r.warp.top >= 1.05 && r.warp.top <= (bpm * r.per < 112 ? 1.22 : 1.15), `${style.id} ${bpm}: ${r.warp.top}`);
    assert.equal(r.per, bpm < 96 ? 2 : 1);
  }
});

test('no style plays a note the song’s chord doesn’t have there', () => {
  for (const style of STYLES) for (const bpm of [85, 130]) {
    const r = openRemix(song(bpm), style, press);
    for (let bar = 0; bar < 18; bar++) for (const plan of [remixBar(r, bar), releaseBar(r, bar)]) for (const hit of plan.hits) {
      if (hit.sound.kind !== 'bass' && hit.sound.kind !== 'lead') continue;
      const step = Array.from({ length: 16 }, (_, s) => s).find((s) => Math.abs(stepAt(r, bar, s) - hit.at) < 1e-6);
      assert.notEqual(step, undefined);
      const chord = chordAt(r, bar, step!);
      const allowed = new Set([...chord.notes, ...(chord.bass == null ? [] : [chord.bass])]);
      for (const midi of hit.sound.kind === 'bass' ? [hit.sound.midi] : hit.sound.notes) assert.ok(allowed.has(midi % 12), `${style.id} bar ${bar} step ${step}: ${midi}`);
      if (chord.bass == null) assert.notEqual(hit.sound.kind, 'bass');
    }
  }
});

test('a bar stays inside itself, so a release can replace any bar not yet scheduled', () => {
  const r = openRemix(song(), STYLES[0], press);
  for (let bar = 0; bar < 18; bar++) {
    const { t0, t1, hits } = remixBar(r, bar);
    assert.ok(hits.every((h) => h.at >= t0 - 1e-9 && h.at < t1), `bar ${bar}`);
    assert.ok(Math.abs(t1 - remixBar(r, bar + 1).t0) < 1e-9);
  }
  const end = releaseBar(r, 7);
  assert.ok(end.hits.every((h) => h.at < end.breathAt), 'nothing starts in the breath');
});

test('the calls come closer together', () => {
  const steps = Array.from({ length: 10 }, (_, bar) => callOf(bar)).map((c) => (c ? c.to - c.from : 0));
  assert.deepEqual(steps, [0, 0, 0, 16, 0, 16, 0, 16, 8, 8]);
});
