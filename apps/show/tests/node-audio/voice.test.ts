// The doors' voices over the doors' music, on the show's own graph in Node with the real files (the user, 4 Dec 2026:
// "voices should vave a way higher volume", "when voices play, the background song is too loud"). Three renders of
// each cue over the same break track (the doors' music and the end's set play at the same level, the loudest a voice
// speaks over): the music alone with no cue, the music under the cue (voices muted), and the cue alone (music muted).
// Every voice is about VOICE.voiceOverMusicDb above the loudest the music gets with no cue (doors-45, the quietest
// recording, sets the gain), and the music under it is VOICE.duckDb down; it is back up after the cue ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VOICE_CUES, VOLUME_DEFAULTS, type VoiceCue } from '@quina/protocol';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { VoicePlayer, cueTiming } from '../../engine/src/audio/voice.ts';
import { INTERVAL, VOICE } from '../../engine/src/config.ts';
import { SuspendRaced } from '../../engine/src/offline-render.ts';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR, channelsOf, useNightMedia } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { kWeighted, lufsOf, shortTerm } from '../support/loudness.ts';
import { CACHE } from '../../relay/repertoire.ts';

/** A break track (the doors play the breaks' playlist) and where in it the cue lands: its chorus. */
const TRACK = { slug: 'bby-wow-karol-g', fromSec: 60 } as const;
const SKIP = SKIP_WITHOUT_NIGHT || (VOICE_CUES.every((cue) => fs.existsSync(path.join(CACHE, 'voice', `${cue}.flac`))) ? false : 'the voices are not prepared here (data/cache/voice)');
/** The night's opening has no lead (VOICE_LEADS); every other cue the chime. */
const leadOf = (cue: VoiceCue) => (cue === 'start' ? null : 'chime');
const PRE_SEC = 4;
const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));

type Variant = 'music' | 'ducked' | 'voice';

/** `variant`'s render: the doors' music (none for 'voice'), and `cue` at PRE_SEC (none for 'music'). */
async function render(cue: VoiceCue, variant: Variant): Promise<{ channels: Float32Array[]; voiceAt: number; end: number }> {
  const { result } = await renderWithSuspends(async () => {
    const meta: unknown = await (await fetch(`/data/interval/breaks/${TRACK.slug}.json`)).json();
    const gainToTargetDb = Number((meta as { loudness?: { gainToTargetDb?: number } }).loudness?.gainToTargetDb ?? 0);
    const index: unknown = await (await fetch('/data/voice/index.json')).json();
    const durationOf = (name: string) => (index as { voices: { name: string; durationSec: number }[] }).voices.find((v) => v.name === name)?.durationSec ?? 0;
    const lead = leadOf(cue);
    const { voiceAt, end } = cueTiming(PRE_SEC, lead && durationOf(lead), durationOf(cue));
    const seconds = end + VOICE.releaseSec + 4;
    const ctx = new OfflineAudioContext(2, Math.round(seconds * SR), SR);
    const graph = new AudioGraph(ctx, NODE_GRAPH);
    graph.setVolumes({ ...VOLUME_DEFAULTS, voices: variant === 'ducked' ? 0 : VOLUME_DEFAULTS.voices }, undefined, 0);
    if (variant !== 'voice') {
      const data = await (await fetch(`/intervalaudio/breaks/${TRACK.slug}.flac`)).arrayBuffer();
      const source = ctx.createBufferSource();
      source.buffer = await ctx.decodeAudioData(data);
      const trim = ctx.createGain();
      trim.gain.value = 10 ** ((gainToTargetDb + INTERVAL.volumeDb) / 20);
      source.connect(trim).connect(graph.vol.doors);
      source.start(0, TRACK.fromSec);
    }
    const voices = new VoicePlayer(graph);
    let refused: string | null = null;
    if (variant !== 'music') {
      // Asked before the render starts (its files decoded), as the runtime asks it VOICE.leadSec ahead; `finish` at the
      // cue's end, as the runtime's task does.
      const played = await voices.play(cue, lead, PRE_SEC);
      ctx.suspend(Math.ceil((played.end * SR) / 128) * (128 / SR)).then(() => {
        voices.finish(cue);
        return ctx.resume();
      }, (error: unknown) => (refused ??= String(error)));
    }
    const rendered = await ctx.startRendering();
    if (refused) throw new SuspendRaced(refused);
    return { channels: channelsOf(rendered), voiceAt: voiceAt + NODE_GRAPH.processingLatencySec, end: end + NODE_GRAPH.processingLatencySec };
  });
  return result;
}

for (const cue of VOICE_CUES) test(`${cue} stands well above the doors' music, which ducks deep under it and comes back after`, { skip: SKIP, timeout: 300_000 }, async () => {
  useNightMedia();
  const music = await render(cue, 'music');
  const ducked = await render(cue, 'ducked');
  const voice = await render(cue, 'voice');
  const k = { music: kWeighted(music.channels, SR), ducked: kWeighted(ducked.channels, SR), voice: kWeighted(voice.channels, SR) };
  const { voiceAt, end } = voice;
  const span = (w: Float32Array[], from: number, to: number) => lufsOf(w, Math.round(from * SR), Math.round(to * SR));

  // The music with no cue: its loudest 3 s over the voice's time.
  const musicMax = Math.max(...shortTerm(k.music, SR, voiceAt, end));
  // The voice: its short-term loudness over its own time, the median window (speech has pauses), and the loudest.
  const voiceTerms = shortTerm(k.voice, SR, voiceAt, end).sort((a, b) => a - b);
  const voiceMedian = voiceTerms[Math.floor(voiceTerms.length / 2)] ?? -Infinity;
  const voiceMax = voiceTerms.at(-1) ?? -Infinity;
  // The duck: the same music, under the voice against without it (from the attack's end to the voice's end).
  const duck = span(k.ducked, voiceAt, end) - span(k.music, voiceAt, end);
  // Back up: the second after the release.
  const back = span(k.ducked, end + VOICE.releaseSec + 0.2, end + VOICE.releaseSec + 1.2) - span(k.music, end + VOICE.releaseSec + 0.2, end + VOICE.releaseSec + 1.2);
  const peak = Math.max(...voice.channels.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  console.log(`${cue} over ${TRACK.slug}: the music's loudest ${musicMax.toFixed(1)} LUFS (short-term, no cue); the voice ${voiceMedian.toFixed(1)} LUFS median, ${voiceMax.toFixed(1)} loudest: ` +
    `${(voiceMedian - musicMax).toFixed(1)} dB over the music's loudest, ${(voiceMedian - (musicMax + duck)).toFixed(1)} dB over the music under it; ` +
    `the duck ${duck.toFixed(1)} dB, back to ${back.toFixed(1)} dB after; the voice's peak ${db(peak).toFixed(1)} dBFS`);
  assert.ok(voiceMedian - musicMax >= VOICE.voiceOverMusicDb - 1.5, `the voice ${(voiceMedian - musicMax).toFixed(1)} dB over the music's loudest (aim ${VOICE.voiceOverMusicDb})`);
  assert.ok(Math.abs(duck - VOICE.duckDb) < 1.5, `the music under the voice ${duck.toFixed(1)} dB (VOICE.duckDb ${VOICE.duckDb})`);
  assert.ok(Math.abs(back) < 0.5, `the music back after the cue: ${back.toFixed(1)} dB`);
  assert.ok(db(peak) <= -1 + 1e-3, `nothing past the ceiling: ${db(peak).toFixed(2)} dBFS`);
});
