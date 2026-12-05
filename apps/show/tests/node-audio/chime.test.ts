// «Anunci» heard (the user, 5 Dec 2026: "an anouncement button, that plays the chime and enters parlem mode"; since
// the same day Parlem's tap with its chime switch on): the whole engine rendered offline on the night's repertoire
// (support/engine-offline.ts) with the user's chime (data/cache/voice/chime.flac, tools/prep/voices.py), the first song
// left playing and Parlem tapped with the switch on 6 s after it lands. Three renders of the same night: `plain` (no press), `music` (the press, the chime's slider at 0: the music as
// the room hears it under the chime) and `full` (the press, everything). The song goes down by Parlem's duck (its
// slider, songsParlem) and the chime rings over it at its own level, above the ducked song; nothing passes the ceiling.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { volumeDb, VOLUME_DEFAULTS } from '@quina/protocol';
import { CHIME } from '../../engine/src/config.ts';
import { CACHE } from '../../relay/repertoire.ts';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { renderEngine, type EngineRun } from '../support/engine-offline.ts';
import { landings, sequence } from '../support/engine-script.ts';
import { kWeighted, lufsOf } from '../support/loudness.ts';

const SKIP = SKIP_WITHOUT_NIGHT || (fs.existsSync(path.join(CACHE, 'voice', 'chime.flac')) ? false : 'the chime is not prepared here (data/cache/voice/chime.flac)');
const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));
/** The song «Anunci» is pressed over (Mamma Mia, a loud chorus at its hook), and how long after it lands. */
const QUEUE = [43];
const PRESS_AFTER_SEC = 6;

type Variant = 'plain' | 'music' | 'full';

async function render(variant: Variant): Promise<{ channels: Float32Array[]; pressAt: number; run: EngineRun }> {
  let pressAt = Number.NaN;
  const steps = sequence([
    { what: 'the first song', ready: (_run, now) => now >= 0.3, act: (run) => run.send('next') },
    {
      what: '«Anunci»',
      ready: (run, now) => landings(run)[0] != null && now >= landings(run)[0].T + PRESS_AFTER_SEC,
      act: (run, now) => {
        pressAt = now;
        if (variant === 'music') run.send('setVolume', { key: 'chime', percent: 0 });
        if (variant !== 'plain') {
          run.send('setAnnounce', { on: true });
          run.send('hold', { on: true, duck: true });
        }
      },
    },
  ]);
  const { result } = await renderWithSuspends(() => renderEngine({ seconds: 32, queue: QUEUE, seed: 5, channels: 2, script: steps.script }));
  assert.equal(steps.waitingOn(), null);
  return { channels: result.channels, pressAt, run: result.run };
}

test('«Anunci»: the song ducks by Parlem\'s slider and the chime rings over it, above it, nothing past the ceiling', { skip: SKIP, timeout: 600_000 }, async () => {
  const plain = await render('plain');
  const music = await render('music');
  const full = await render('full');
  const lag = NODE_GRAPH.processingLatencySec;
  // The engine: Parlem on (the song's duck) and one ring, CHIME.leadSec after the press, its length the user's chime.
  const rings = full.run.effects.flatMap(({ effect }) => (effect.type === 'chime' && effect.action === 'ring' ? [effect] : []));
  assert.equal(rings.length, 1);
  assert.equal(full.run.show.hold?.ducked, true, 'Parlem on');
  const ringAt = (rings[0]?.at ?? 0) + lag;
  assert.ok(Math.abs(ringAt - lag - (full.pressAt + CHIME.leadSec)) < 0.03, `it rings ${(ringAt - lag - full.pressAt).toFixed(3)} s after the press`);
  // The chime alone: what the full render has over the music one (the same night, frame for frame, but the chime).
  const chime = full.channels.map((c, i) => c.map((v, f) => v - (music.channels[i]?.[f] ?? 0)));
  const k = { plain: kWeighted(plain.channels, SR), music: kWeighted(music.channels, SR), chime: kWeighted(chime, SR) };
  const span = (w: Float32Array[], from: number, to: number) => lufsOf(w, Math.round(from * SR), Math.round(to * SR));
  // The duck: the music from its end (HOLD.duckSec) for 4 s, against the same seconds with no press.
  const duck = span(k.music, ringAt + 0.5, ringAt + 4.5) - span(k.plain, ringAt + 0.5, ringAt + 4.5);
  // The chime's hits (its first 2 s) and its whole ring, against the ducked music over the same seconds.
  const hits = span(k.chime, ringAt, ringAt + 2) - span(k.music, ringAt, ringAt + 2);
  const ring = span(k.chime, ringAt, ringAt + 6) - span(k.music, ringAt, ringAt + 6);
  const before = span(k.plain, ringAt - 4, ringAt) - span(k.music, ringAt - 4, ringAt);
  const peak = Math.max(...full.channels.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  console.log(`«Anunci» over Mamma Mia: the song ${duck.toFixed(1)} dB under Parlem (songsParlem ${volumeDb(VOLUME_DEFAULTS.songsParlem).toFixed(1)} dB); ` +
    `the chime ${span(k.chime, ringAt, ringAt + 2).toFixed(1)} LUFS over its hits, ${hits.toFixed(1)} dB over the ducked song (${ring.toFixed(1)} dB over its 6 s); ` +
    `the mix's peak ${db(peak).toFixed(2)} dBFS`);
  // Two renders of the same night agree within a tenth of a dB (the engine's own loads land a few frames apart).
  assert.ok(Math.abs(before) < 0.5, `nothing changes before the press (${before.toFixed(2)} dB)`);
  assert.ok(Math.abs(duck - volumeDb(VOLUME_DEFAULTS.songsParlem)) < 1.5, `the song under the chime ${duck.toFixed(1)} dB (Parlem's duck)`);
  // At its file's level («Campaneta» at 100%; 150% is +7 dB): over a loud chorus ducked by Parlem its hits stand about
  // 5 dB above it (measured 5 Dec 2026: 5.4 dB, 3.1 dB over its whole ring), so a quiet song or the doors' set leaves it
  // more room. Tuned by ear at the listening pass (U13).
  assert.ok(hits >= 4, `the chime's hits ${hits.toFixed(1)} dB over the ducked song`);
  assert.ok(db(peak) <= -1 + 1e-3, `nothing past the ceiling: ${db(peak).toFixed(2)} dBFS`);
});
