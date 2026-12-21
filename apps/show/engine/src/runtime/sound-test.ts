// The sound test (D229): one kind at a time, on a loop, through that slider's node, so the tech sets the PA on the
// day with the real levels. Songs and the Check play their 3 s hook snippets (trimmed as in a Check; the Check's every
// other one through a ✗'s broken tape, broken from the start); the music kinds play their own player; the short
// sounds repeat every few seconds (the win's and the fail's fanfares not over a track with its own, F77). A new kind, or
// null, stops the last one. A switched-off automatic sound (D237) mutes its node, so while a test plays the mutes are
// lifted, and stopping it puts the last ones back.
import { brokenTape } from '../audio/fx/broken-tape.ts';
import { SYNTHS } from '../audio/synth/fx.ts';
import { DrumMotion } from '../../../../../packages/rules/drum-motion.ts';
import { randomSeed } from '../rng.ts';
import { bufferFrames } from '../frames.ts';
import { firstSoundSec } from '../plan/repeat.ts';
import { equalPowerCurves } from '../plan/checksong.ts';
import type { EffectOf } from '../show/show.ts';
import { AUTO_SOUNDS_DEFAULT, SFX_NAMES } from '@quina/protocol';
import { ENGINE, FLOW, HOLD, INTERVAL, INTRO, REPEAT, THROW } from '../config.ts';
import { playSfx } from './music.ts';
import { addTask, type EngineCore } from './core.ts';

export function soundTest(core: EngineCore, effect: EffectOf<'soundTest'>): void {
  const { ctx, graph, holdMusic, sets, throwPlayer, chimePlayer, testSnippets } = core;
  const wasTesting = core.soundCheck != null;
  core.soundCheck?.stop();
  core.soundCheck = null;
  const kind = effect.kind;
  if (kind) graph.setVolumes(core.lastVolumes, AUTO_SOUNDS_DEFAULT);
  else if (wasTesting) graph.setVolumes(core.lastVolumes, core.lastAutoSounds);
  if (!kind) return;
  // The entrance playlist has its own player. Clearing the machine's bed alone leaves it audible.
  const fade = 0.035;
  if (!wasTesting) {
    core.doorsPlayer.stop({ fadeSec: fade });
    sets.pausa.stop({ fadeSec: fade });
    graph.glide(graph.throwDuck.gain, 0, fade);
  }
  const session = new AbortController();
  const { signal } = session;
  const stops: (() => void)[] = [];
  core.soundCheck = { stop() {
    session.abort();
    for (const stop of stops) stop();
  } };
  // Give scheduled synth hits and decoded snippets a common exit, without muting the next step's bus.
  const route = (out: AudioNode) => {
    const gate = ctx.createGain();
    gate.connect(out);
    stops.push(() => graph.glide(gate.gain, -100, 0.02));
    return gate;
  };
  /** `play(t)` now and every `sec` after, until stopped. */
  const every = (sec: number, play: (t: number, k: number) => void) => {
    const tick = (t: number, k: number) => {
      if (signal.aborted) return;
      play(t, k);
      addTask(core, t + sec - 0.2, () => tick(t + sec, k + 1));
    };
    tick(ctx.currentTime + 0.1, 0);
  };
  // The Check's snippet crossfade skips the fade already baked into each file.
  // Decode one song ahead and schedule on the audio clock, independent of the UI.
  const snippets = (bus: AudioNode, at = ctx.currentTime + 0.02) => {
    const out = route(bus);
    if (kind === 'songsParlem' && core.soundCheck) {
      out.gain.value = 10 ** (effect.parlemDb / 20);
      core.soundCheck.parlem = out.gain;
    }

    type Clip = { buffer: AudioBuffer; gain: number; offset: number };
    const crossfade = FLOW.check.pickupXfadeSec;
    const index = testSnippets.loadIndex();
    let cursor = 0;
    const load = async (): Promise<Clip | null> => {
      for (let i = 0; i < effect.songIds.length && !signal.aborted; i++) {
        const id = effect.songIds[cursor++ % effect.songIds.length]!;
        const [buffer] = await Promise.all([testSnippets.get(id), index]);
        if (!buffer) continue;
        // A quiet pickup can outlast the crossfade. For auditions only, start within
        // 24 dB of this hook's own RMS, leaving short pickups and the live files intact.
        const first = firstSoundSec(bufferFrames(buffer), buffer.sampleRate, { startSec: 0, sec: buffer.duration },
          { windowSec: REPEAT.startWindowSec, dropDb: -24 });
        const offset = first > crossfade ? first : 0;
        if (buffer.duration - offset < FLOW.check.snippetTailSec + 2 * crossfade) continue;
        const trim = (testSnippets.gains.get(id) ?? 0) + (kind === 'check' ? FLOW.check.snippetDb : 0);
        return { buffer, offset, gain: 10 ** (trim / 20) };
      }
      return null;
    };

    let next: Clip | null = null;
    const play = (clip: Clip, when: number, k: number) => {
      if (signal.aborted) return;
      const start = Math.max(when, ctx.currentTime + 0.01);
      const end = start + clip.buffer.duration - clip.offset - FLOW.check.snippetTailSec;
      const curves = equalPowerCurves(clip.gain, 64);
      const source = ctx.createBufferSource();
      source.buffer = clip.buffer;
      const level = ctx.createGain();
      level.gain.value = clip.gain;
      level.gain.setValueCurveAtTime(curves.in, start, k > 0 ? crossfade : 0.01);
      level.gain.setValueCurveAtTime(curves.out, end - crossfade, crossfade);
      const tape = kind === 'check' && k % 2 === 1
        ? brokenTape(ctx, out, { ...FLOW.check.brokenTape, breakAt: -Infinity }) : null;
      source.connect(level).connect(tape?.input ?? out);
      source.start(start, clip.offset);
      const stop = () => source.stop(ctx.currentTime + fade);
      signal.addEventListener('abort', stop, { once: true });
      source.addEventListener('ended', () => signal.removeEventListener('abort', stop), { once: true });
      tape?.stop(end + 0.1);

      // If decoding is still pending, repeat this hook once more without losing the queued song.
      addTask(core, Math.max(start, end - FLOW.check.loopAheadSec), () => {
        if (signal.aborted) return;
        const incoming = next ?? clip;
        if (next) prefetch();
        play(incoming, end - crossfade, k + 1);
      });
    };
    function prefetch() {
      next = null;
      void load().then(clip => { next = clip; });
    }
    void load().then(first => {
      if (!first || signal.aborted) return;
      play(first, at, 0);
      prefetch();
    });
  };
  switch (kind) {
    case 'songs':
    case 'songsParlem':
      return snippets(graph.musicBus);
    case 'check':
      return snippets(graph.vol.check);
    case 'djFx': {
      const synth = route(graph.synthBus);
      return every(4, (t) => {
        SYNTHS.riser(ctx, synth, { t0: t, t1: t + 2, fromHz: 700, toHz: 9500, fromDb: -36, toDb: -12 });
        SYNTHS.impact(ctx, synth, { at: t + 2, level: 1 });
      });
    }
    case 'padFx':
      return every(3, (t, k) => void playSfx(core, SFX_NAMES[k % SFX_NAMES.length], t, graph.vol.padFx, signal));
    case 'finalLap': {
      // The first pass is isolated. Start the continuous music just before the second cue.
      const period = 6;
      snippets(graph.musicBus, ctx.currentTime + period);
      return every(period, t => void playSfx(core, ENGINE.finalLapStinger, t, graph.vol.finalLap, signal));
    }
    case 'ticks': {
      // A private spin, polled by the normal audio clock. No landing or public drum update.
      const drum = new DrumMotion({ reducedMotion: false });
      core.soundCheck.drum = { motion: drum, out: route(graph.drumBus) };
      const cards = effect.songIds.map(id => ({ id }));
      if (!cards.length) return;
      const durationSec = 6;
      return every(durationSec + 1, (t, k) => {
        drum.setCards(cards);
        drum.startSpin({
          targetId: cards[(k + 1) % cards.length]!.id, startCtx: t, landAt: t + durationSec,
          durationSec, minLaps: 1, seed: randomSeed(),
        });
      });
    }
    case 'fail': {
      // Each repeat is a new failed Check. Let the previous song clear before the cue, then
      // use the decoded fanfare's end and the same fade as the live handover (F72, F77).
      const failure = async () => {
        if (signal.aborted) return;
        holdMusic.stop({ fadeSec: fade });
        const track = holdMusic.pick('error');
        const cue = ctx.currentTime + 0.1;
        const own = track?.fanfare === false;
        const end = own ? cue : await playSfx(core, FLOW.failureFanfare, cue, graph.vol.failFx, signal);
        if (signal.aborted) return;
        const at = end ?? cue;
        void holdMusic.switchTo({
          signal, at, mood: 'error', levelDb: HOLD.holdMusicLevelDb,
          fadeSec: own ? FLOW.ownFanfareSec : HOLD.handoverInSec,
          ...(track ? { track: track.name } : {}),
        });
        addTask(core, Math.max(cue + 12, at + 7), () => void failure());
      };
      stops.push(() => holdMusic.stop({ fadeSec: fade }), () => graph.stopFanfares(fade, fade));
      return void failure();
    }
    case 'win':
    case 'intros': {
      const mood = kind === 'win' ? 'celebration' : 'intro';
      // The track it plays: the one of the mood playing on, else a pick (named, as the machine names its picks, F77).
      const track = holdMusic.voice?.mood === mood ? holdMusic.voice.track : holdMusic.pick(mood);
      void holdMusic.switchTo({ signal, at: ctx.currentTime + 0.05, levelDb: kind === 'intros' ? INTRO.levelDb : HOLD.holdMusicLevelDb, fadeSec: fade, mood, ...(track ? { track: track.name } : {}) });
      stops.push(() => holdMusic.stop({ fadeSec: fade }));
      if (kind === 'win' && track?.fanfare !== false) {
        stops.push(() => graph.stopFanfares(fade, fade));
        every(12, (t) => void playSfx(core, FLOW.celebration.fanfare, t, graph.vol.winFx, signal));
      }
      return;
    }
    case 'doors':
    case 'breaks':
    case 'pausa':
    case 'end': {
      const player = kind === 'doors' ? core.doorsPlayer : sets[kind];
      // A private shuffle, independent of the night's shared Break music cursor.
      player.start({ levelDb: INTERVAL.volumeDb, gameId: String(randomSeed()), place: 0, audition: true });
      stops.push(() => player.stop({ fadeSec: fade }));
      return;
    }
    case 'throws': {
      const { name, trimDb, hookSec, riseSec } = THROW.songs.throw;
      void throwPlayer.play(ctx.currentTime + 0.1, hookSec, { name, trimDb }, riseSec);
      stops.push(() => {
        throwPlayer.stop(ctx.currentTime, fade);
        // A normal throw hands back over several seconds. The next test must start at its real level.
        graph.glide(graph.throwDuck.gain, 0, fade);
      });
      return;
    }
    case 'chime':
      every(8, (t) => void chimePlayer.ring(t));
      stops.push(() => chimePlayer.stop(fade));
      return;
  }
}
