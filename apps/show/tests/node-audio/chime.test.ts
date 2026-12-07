// «Anunci» heard (the user, 5 Dec 2026: "an anouncement button, that plays the chime and enters parlem mode"; since
// the same day Parlem's tap with its chime switch on): the whole engine rendered offline on the night's repertoire
// (support/engine-offline.ts) with the user's chime (data/cache/voice/chime.flac, tools/prep/voices.py), the first song
// left playing and Parlem tapped with the switch on 6 s after it lands. Renders of the same night: `plain` (no press),
// `music` (the press, the chime's slider at 0: the music as the room hears it under the chime), `full` (the press,
// everything), `loudest` (the press, «Campaneta» at its highest), and `off` / `offMusic` (the press, then Parlem's tap
// off 1.5 s in, with the chime and without). The song goes down by Parlem's duck (its slider, songsParlem) and the chime
// rings over it: way louder since 7 Dec 2026 (the user: "the chime is too low, should play way louder"), as loud as the
// full song, not only over the ducked one; nothing passes the ceiling, «Campaneta» at its highest included. Tapped off,
// the chime fades out over CHIME.fadeSec (the user, 7 Dec 2026: "it should simply fade the chime").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { volumeDb, VOLUME_DEFAULTS, VOLUME_MAX } from '@quina/protocol';
import { CHIME, MIX } from '../../engine/src/config.ts';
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
/** Parlem's tap off this long after the press (`off`, `offMusic`), while the chime's hits ring. */
const OFF_AFTER_SEC = 1.5;

interface Variant {
  /** Press «Anunci» (else the night as it plays). */
  press: boolean;
  /** «Campaneta» (null: as the Game has it). */
  chime?: number;
  /** Parlem's tap off, OFF_AFTER_SEC after the press. */
  off?: boolean;
}

async function render({ press, chime, off = false }: Variant): Promise<{ channels: Float32Array[]; pressAt: number; offAt: number; run: EngineRun }> {
  let pressAt = Number.NaN;
  let offAt = Number.NaN;
  const steps = sequence([
    { what: 'the first song', ready: (_run, now) => now >= 0.3, act: (run) => run.send('next') },
    {
      what: '«Anunci»',
      ready: (run, now) => landings(run)[0] != null && now >= landings(run)[0].T + PRESS_AFTER_SEC,
      act: (run, now) => {
        pressAt = now;
        if (chime !== undefined) run.send('setVolume', { key: 'chime', percent: chime });
        if (!press) return;
        run.send('setAnnounce', { on: true });
        run.send('hold', { on: true, duck: true });
      },
    },
    {
      what: "Parlem's tap off",
      ready: (_run, now) => !off || now >= pressAt + OFF_AFTER_SEC,
      act: (run, now) => {
        if (!off) return;
        offAt = now;
        run.send('hold', { on: false });
      },
    },
  ]);
  const { result } = await renderWithSuspends(() => renderEngine({ seconds: 32, queue: QUEUE, seed: 5, channels: 2, script: steps.script }));
  assert.equal(steps.waitingOn(), null);
  return { channels: result.channels, pressAt, offAt, run: result.run };
}

/** What `full` has over `music`: the same night, frame for frame, but the chime. */
const difference = (full: readonly Float32Array[], music: readonly Float32Array[]) => full.map((c, i) => c.map((v, f) => v - (music[i]?.[f] ?? 0)));
const peakOf = (channels: readonly Float32Array[]) => Math.max(...channels.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));

test('«Anunci»: the song ducks by Parlem\'s slider and the chime rings over it, as loud as the full song, nothing past the ceiling', { skip: SKIP, timeout: 600_000 }, async () => {
  const plain = await render({ press: false });
  const music = await render({ press: true, chime: 0 });
  const full = await render({ press: true });
  const loudest = await render({ press: true, chime: VOLUME_MAX.chime });
  const lag = NODE_GRAPH.processingLatencySec;
  // The engine: Parlem on (the song's duck) and one ring, CHIME.leadSec after the press, its length the user's chime.
  const rings = full.run.effects.flatMap(({ effect }) => (effect.type === 'chime' && effect.action === 'ring' ? [effect] : []));
  assert.equal(rings.length, 1);
  assert.equal(full.run.show.hold?.ducked, true, 'Parlem on');
  const ringAt = (rings[0]?.at ?? 0) + lag;
  assert.ok(Math.abs(ringAt - lag - (full.pressAt + CHIME.leadSec)) < 0.03, `it rings ${(ringAt - lag - full.pressAt).toFixed(3)} s after the press`);
  const chime = difference(full.channels, music.channels);
  const k = { plain: kWeighted(plain.channels, SR), music: kWeighted(music.channels, SR), chime: kWeighted(chime, SR) };
  const span = (w: Float32Array[], from: number, to: number) => lufsOf(w, Math.round(from * SR), Math.round(to * SR));
  // The duck: the music from its end (HOLD.duckSec) for 4 s, against the same seconds with no press.
  const duck = span(k.music, ringAt + 0.5, ringAt + 4.5) - span(k.plain, ringAt + 0.5, ringAt + 4.5);
  // The chime's hits (its first 2 s) and its whole ring, against the full song and the ducked one over the same seconds.
  const hitsOverSong = span(k.chime, ringAt, ringAt + 2) - span(k.plain, ringAt, ringAt + 2);
  const hits = span(k.chime, ringAt, ringAt + 2) - span(k.music, ringAt, ringAt + 2);
  const ring = span(k.chime, ringAt, ringAt + 6) - span(k.music, ringAt, ringAt + 6);
  const before = span(k.plain, ringAt - 4, ringAt) - span(k.music, ringAt - 4, ringAt);
  console.log(`«Anunci» over Mamma Mia: the song ${duck.toFixed(1)} dB under Parlem (songsParlem ${volumeDb(VOLUME_DEFAULTS.songsParlem).toFixed(1)} dB); ` +
    `the chime ${span(k.chime, ringAt, ringAt + 2).toFixed(1)} LUFS over its hits, ${hitsOverSong.toFixed(1)} dB against the full song, ` +
    `${hits.toFixed(1)} dB over the ducked song (${ring.toFixed(1)} dB over its 6 s); the mix's peak ${db(peakOf(full.channels)).toFixed(2)} dBFS, ` +
    `${db(peakOf(loudest.channels)).toFixed(2)} dBFS with «Campaneta» at ${VOLUME_MAX.chime}%`);
  // Two renders of the same night agree within a tenth of a dB (the engine's own loads land a few frames apart).
  assert.ok(Math.abs(before) < 0.5, `nothing changes before the press (${before.toFixed(2)} dB)`);
  assert.ok(Math.abs(duck - volumeDb(VOLUME_DEFAULTS.songsParlem)) < 1.5, `the song under the chime ${duck.toFixed(1)} dB (Parlem's duck)`);
  // At «Campaneta»'s 100% (CHIME.level): its hits about as loud as the full song (measured 7 Dec 2026 over this chorus:
  // 2.1 dB over it, 15.0 dB over the ducked song, 12.8 dB over its whole ring; before, 7.5 dB under the full song and
  // 5.4 dB over the ducked one).
  assert.ok(hitsOverSong >= 1, `the chime's hits ${hitsOverSong.toFixed(1)} dB against the full song`);
  assert.ok(hits >= 13, `the chime's hits ${hits.toFixed(1)} dB over the ducked song`);
  for (const [name, r] of [['100%', full], [`${VOLUME_MAX.chime}%`, loudest]] as const) {
    assert.ok(db(peakOf(r.channels)) <= MIX.ceilingDb + 1e-3, `«Campaneta» at ${name}: nothing past the ceiling, ${db(peakOf(r.channels)).toFixed(2)} dBFS`);
  }
});

test("«Anunci» tapped off while it rings: Parlem goes, the music comes back and the chime fades out over CHIME.fadeSec", { skip: SKIP, timeout: 600_000 }, async () => {
  const off = await render({ press: true, off: true });
  const offMusic = await render({ press: true, chime: 0, off: true });
  const lag = NODE_GRAPH.processingLatencySec;
  assert.equal(off.run.show.hold, null, 'Parlem off');
  const stops = off.run.effects.flatMap(({ effect }) => (effect.type === 'chime' && effect.action === 'stop' ? [effect] : []));
  assert.deepEqual(stops.map((s) => s.fadeSec), [CHIME.fadeSec], 'one fade');
  const chime = difference(off.channels, offMusic.channels);
  const k = kWeighted(chime, SR);
  const offAt = (stops[0]?.at ?? 0) + lag;
  const span = (from: number, to: number) => lufsOf(k, Math.round(from * SR), Math.round(to * SR));
  const ringing = span(offAt - 0.4, offAt);
  const fading = span(offAt + CHIME.fadeSec * 0.4, offAt + CHIME.fadeSec * 0.6);
  const after = span(offAt + CHIME.fadeSec + 0.05, offAt + CHIME.fadeSec + 2);
  console.log(`«Anunci» tapped off: the chime ${ringing.toFixed(1)} LUFS as it rang, ${fading.toFixed(1)} halfway through its fade, ${after.toFixed(1)} after it`);
  assert.ok(fading < ringing - 3 && fading > ringing - 20, `halfway down, not cut: ${fading.toFixed(1)} against ${ringing.toFixed(1)} LUFS`);
  assert.ok(after < ringing - 50, `then gone: ${after.toFixed(1)} LUFS`);
});
