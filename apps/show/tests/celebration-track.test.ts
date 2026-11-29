// F23: a Celebration's victory track is named in the state (its title, artist and cover from tools/prep/hold.py), so
// the console's «Ara sona» names it as it names the Break's tracks. The runtime says which track it started
// (audio/holdmusic.ts onTrack → Show.holdTrack).
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import type { ShowState } from '@quina/protocol';
import { setup } from './support/harness.ts';
import type { Effect } from '../engine/src/show/show.ts';

const lastState = (log: readonly Effect[]): ShowState | null => {
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.type === 'emit' && e.message.type === 'state') return e.message;
  }
  return null;
};

test("F23: a Celebration's victory track is named in the state once the runtime starts it, and only while it is the Celebration's music", () => {
  const h = setup({ seed: 2, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing' && h.show.current != null);
  const label = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  h.show.holdTrack('celebration', label);
  assert.equal(h.show.victoryTrack, null, 'no Celebration: nothing to name');
  h.show.celebrate('bingo', null);
  h.log.push(...h.show.flush());
  assert.equal(h.show.celebration?.music, 'victory');
  assert.equal(lastState(h.log)?.celebration?.track, undefined, 'until the runtime says which track');
  h.log.push(...h.show.holdTrack('error', label));
  assert.equal(lastState(h.log)?.celebration?.track, undefined, 'the fail songs are not the victory track');
  h.log.push(...h.show.holdTrack('celebration', label));
  assert.deepEqual(lastState(h.log)?.celebration?.track, label);
  h.log.push(...h.send('celebrationMusic', { choice: 'winningSong' }));
  assert.equal(lastState(h.log)?.celebration?.track, undefined, 'the Winning song instead: no victory track named');
});
