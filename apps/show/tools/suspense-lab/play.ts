// The mashup of mashup.ts, played: each part cut from its song, fitted to the groove's tempo and key, and mixed. All of it can
// be made ready as the song lands; the release only chooses where it ends.
import { readFrames } from '../../engine/src/frames.ts';
import type { StretchPool } from '../../engine/src/audio/stretch/pool.ts';
import type { Samples } from '../../engine/src/audio/stretch/rbcore.ts';
import type { OfflineLab } from '../render-transitions.ts';
import { fit } from './fit.ts';
import { Kit } from './kit.ts';
import { arrange, BASE_BARS, BASE_FROM, canEnd, clock, company, grooveOf, wayIn, wordEnd, type Guest, type Parts, type Turn } from './mashup.ts';
import { land, pickupOf, db, type Stage, type Told } from './stage.ts';

type Name = 'vocals' | 'drums' | 'bass' | 'other';
const SR = 48000;
/** Source kept around a cut, for the stretch to breathe. */
const ROOM = 0.3;
/** Loudness of each part's playing moments (RMS, dBFS), so the groove and the singer lead and a riff sits under them. */
const LEVEL = { base: -19.5, voice: -20, riff: -25 };

/** Two channels of a part, over [from, to) seconds of the song, from the stored window that starts at `window`. */
export async function cut(lab: OfflineLab, song: Parts, part: Name, window: number, from: number, to: number): Promise<Samples[]> {
  const meta = (await lab.core.stems.meta(song.songId))!;
  const first = Math.max(window, Math.round(from * SR));
  const last = Math.round(to * SR);
  const stem = async (name: Exclude<Name, 'other'>) => {
    const key = `${song.songId}/${name}.${window}`;
    let whole = stems.get(key);
    if (!whole) stems.set(key, whole = fetch(`/stems/${key}.flac`).then(async (r) => lab.core.ctx.decodeAudioData(await r.arrayBuffer())));
    const { channels } = readFrames(await whole, first - window, last - window);
    return [0, 1].map((c) => channels[c % channels.length].map((v) => v / meta.stemGain));
  };
  if (part !== 'other') return stem(part);
  const mix = readFrames((await lab.core.loader.ensure(song.songId)).buffer, first, last).channels.map((c) => c.slice());
  for (const s of await Promise.all((['vocals', 'drums', 'bass'] as const).map(stem))) mix.forEach((m, c) => { for (let i = 0; i < Math.min(m.length, s[c].length); i++) m[i] -= s[c][i]; });
  return [0, 1].map((c) => mix[c % mix.length]);
}
const stems = new Map<string, Promise<AudioBuffer>>();
export const forgetStems = () => stems.clear();

/** RMS of the moments that sound: the frames within 20 dB of the loudest. */
function loudness(x: readonly Samples[]): number {
  const n = 2400;
  const frames: number[] = [];
  for (let i = 0; i + n <= x[0].length; i += n) {
    let e = 0;
    for (const c of x) for (let k = i; k < i + n; k++) e += c[k] * c[k];
    frames.push(e / n / x.length);
  }
  const top = Math.max(...frames, 1e-9);
  const loud = frames.filter((e) => e > top / 100);
  return 10 * Math.log10(loud.reduce((a, b) => a + b, 0) / Math.max(1, loud.length) + 1e-12);
}

export async function mashup(stage: Stage, songs: ReadonlyMap<number, Parts>, pool: StretchPool): Promise<Told> {
  const { graph, a, b, deck, lab } = stage;
  const { ctx } = graph;
  const mates = company(songs.get(a.id)!, songs.get(b.id)!, [...songs.values()]);
  const { base, tempo, riff } = mates;
  const turns = arrange(mates);
  // It takes over at the end of one of the song's pairs of bars.
  const downbeats = a.analysis.downbeats;
  const opening = downbeats.findIndex((sec, i) => sec > stage.song + 0.15 + (2 * 60) / tempo.from && (i - a.hook.downbeatIndex) % 2 === 0);
  const t0 = stage.press + downbeats[opening] - stage.song;
  const beats = clock(tempo).map((t) => t + t0);
  const at = (beat: number) => { const k = Math.max(0, Math.min(beats.length - 2, Math.floor(beat))); return beats[k] + (beat - k) * (beats[k + 1] - beats[k]); };
  // The groove takes over two beats before that: the song's singer stops, and the guest has room for their way in.
  const early = 2;
  let end = 0;
  while (!canEnd(turns, end) || at(end * 4) < stage.release + 0.25) end++;
  const E = at(end * 4);
  const T = at(end * 4 + 4);
  const breath = Math.min(at(end * 4 + 3), T - pickupOf(b));

  const buffer = (x: readonly Samples[]) => {
    const out = ctx.createBuffer(2, x[0].length, SR);
    x.forEach((c, i) => out.copyToChannel(c, i));
    return out;
  };
  // ---- The groove: one song's drums and bass from its hook, never touched until the end.
  const bed = ctx.createGain();
  const lift = ctx.createBiquadFilter();
  lift.type = 'highpass';
  lift.frequency.value = 20;
  bed.connect(lift).connect(graph.musicBus);
  const groove = grooveOf(base.song)!;
  // It comes in halfway, so that the playing song's line, on bar 4, falls on its own bars of it.
  const bars = groove.beats;
  const [drums, bass] = await Promise.all((['drums', 'bass'] as const).map((part) => cut(lab, base.song, part, groove.windowStartSample, bars[0] - ROOM, bars.at(-1)! + ROOM)));
  const from = Math.max(groove.windowStartSample, Math.round((bars[0] - ROOM) * SR)) / SR;
  let baseGain = 0;
  for (let bar = -BASE_FROM; bar <= end; bar += BASE_BARS) {
    const to = bars.map((_, k) => at(bar * 4 + k) - at(bar * 4));
    const [d, l] = await Promise.all([fit(pool, drums, from, bars, to, 0, true), fit(pool, bass, from, bars, to, 0, false)]);
    const both = d.map((c, i) => c.map((v, k) => v + (l[i][k] ?? 0)));
    baseGain ||= db(LEVEL.base - loudness(both));
    const source = ctx.createBufferSource();
    source.buffer = buffer(both);
    const seam = ctx.createGain();
    const [x, y] = [at(bar * 4), at((bar + BASE_BARS) * 4)];
    seam.gain.setValueAtTime(0, Math.max(x, at(-early)));
    seam.gain.linearRampToValueAtTime(baseGain, Math.max(x, at(-early)) + 0.004);
    seam.gain.setValueAtTime(baseGain, y - 0.004);
    seam.gain.linearRampToValueAtTime(0, y);
    source.connect(seam).connect(bed);
    source.start(Math.max(x, at(-early)), Math.max(0, at(-early) - x));
    source.stop(y);
  }
  deck.fader.gain.setValueAtTime(1, at(-early) - 0.008);
  deck.fader.gain.linearRampToValueAtTime(0, at(-early) + 0.002);
  deck.stop(at(-early) + 0.02);
  bed.gain.setValueAtTime(1, breath - 0.01);
  bed.gain.linearRampToValueAtTime(0, breath);
  lift.frequency.setValueAtTime(20, E);
  lift.frequency.exponentialRampToValueAtTime(700, breath);

  // ---- Over it: the singers on one bus and the riff on another, both dipping a little under the groove's beats, in one room.
  const bus = (low: number, dip: number, room: number) => {
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = low;
    const pump = ctx.createGain();
    for (let k = 0; at(k) < breath; k++) { pump.gain.setTargetAtTime(dip, at(k) - 0.004, 0.004); pump.gain.setTargetAtTime(1, at(k) + 0.05, 0.06); }
    const send = ctx.createGain();
    send.gain.value = room;
    hpf.connect(pump).connect(graph.musicBus);
    pump.connect(send).connect(graph.reverb.input);
    return hpf;
  };
  const singers = bus(130, 0.85, 0.07);
  const riffs = bus(190, 0.6, 0.05);
  const throwEcho = ctx.createGain();
  throwEcho.connect(graph.echo.input);
  graph.echo.delay.delayTime.setValueAtTime((at(1) - at(0)) / 2, 0);
  graph.echo.feedback.gain.setValueAtTime(0.3, 0);

  const seats: Record<Turn['who'], Guest | null> = { a: mates.a, first: mates.first, second: mates.second, next: mates.next, riff: riff?.from ?? null };
  /** `skip`: seconds of its way in that somebody else still sings over. */
  interface Ready { turn: Turn; buffer: AudioBuffer; start: number; stop: number; gain: number; skip?: number }
  const beatOf = (song: Parts, k: number) => { const p = song.before + k; const i = Math.min(song.beats.length - 2, Math.max(0, Math.floor(p))); return song.beats[i] + (p - i) * (song.beats[i + 1] - song.beats[i]); };
  /** A singer's line from its way in, for `length` beats from its hook, to the end of a word. */
  const voiceOf = async (who: Turn['who'], bar: number, length: number): Promise<Ready> => {
    const { song, per, shift } = seats[who]!;
    const x = at(bar * 4);
    const speed = (beatOf(song, 4 * per) - beatOf(song, 0)) / (at(bar * 4 + 4) - x);
    const beat = beatOf(song, 1) - beatOf(song, 0);
    const before = wayIn(song) * beat;
    const marks = Array.from({ length: length + 2 }, (_, k) => beatOf(song, k * per));
    const to = marks.map((_, k) => at(bar * 4 + k) - x + before / speed);
    if (before) { marks.unshift(marks[0] - before); to.unshift(0); }
    const audio = await cut(lab, song, 'vocals', song.windowStartSample, marks[0] - ROOM, marks.at(-1)! + ROOM);
    const out = await fit(pool, audio, Math.max(song.windowStartSample, Math.round((marks[0] - ROOM) * SR)) / SR, marks, to, shift, false);
    const last = beatOf(song, length * per);
    const word = wordEnd(song, last, (length === 4 || length < 3 ? 0.4 : 0.7) * beat, (length >= 8 ? 0.6 : 0.3) * beat);
    return { turn: { who, part: 'voice', bar, bars: length / 4 }, buffer: buffer(out), start: x - before / speed, stop: at(bar * 4 + length) + (word - last) / speed, gain: db(LEVEL.voice - loudness(out)) };
  };
  const fitted = await Promise.all(turns.filter((t) => t.bar < end).map(async (turn): Promise<Ready> => {
    if (turn.part === 'voice') return voiceOf(turn.who, turn.bar, turn.bars * 4);
    const { song, per, shift } = seats[turn.who]!;
    const length = turn.bars * 4;
    const x = at(turn.bar * 4);
    const riffOf = turn.part === 'riff' ? song.riff! : null;
    const skip = ((turn.bar + BASE_FROM) % BASE_BARS) * 4;
    const marks = Array.from({ length: (riffOf ? 8 : length) + 1 }, (_, k) => (riffOf ? riffOf.beats[k] : beatOf(song, (skip + k) * per)));
    const window = riffOf ? riffOf.windowStartSample : song.windowStartSample;
    const audio = await cut(lab, song, 'other', window, marks[0] - ROOM, marks.at(-1)! + ROOM);
    const out = await fit(pool, audio, Math.max(window, Math.round((marks[0] - ROOM) * SR)) / SR, marks, marks.map((_, k) => at(turn.bar * 4 + k) - x), shift, false);
    return { turn, buffer: buffer(out), start: x, stop: at(turn.bar * 4 + marks.length - 1), gain: db(LEVEL.riff - loudness(out)) };
  }));
  // Who has the last word: whoever would sing next, but never the song that is about to land.
  const due = turns.find((t) => t.bar === end && t.part === 'voice')?.who ?? 'a';
  const farewell = due === 'next' ? 'a' : due;
  // Three beats of it, over the groove as it lifts, then a beat of nothing, and the landing.
  fitted.push(await voiceOf(farewell, end, 3));
  const voices = fitted.filter((f) => f.turn.part === 'voice').sort((p, q) => p.start - q.start);
  // Two singers at once only for the end of a word: past that, the next one's way in gives way (rule 2).
  voices.forEach((v, i) => {
    const next = voices[i + 1];
    if (!next) return;
    const share = 0.25 * (at(1) - at(0));
    if (v.stop - next.start > share) { next.skip = v.stop - share - next.start; }
  });
  for (const { turn, buffer: sound, start: from, stop, gain, skip = 0 } of fitted) {
    const { bar } = turn;
    const start = from + skip;
    const until = Math.min(stop, bar === end ? breath : E);
    const source = ctx.createBufferSource();
    source.buffer = sound;
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(gain, start + 0.006);
    level.gain.setValueAtTime(gain, until - 0.03);
    level.gain.linearRampToValueAtTime(0, until);
    source.connect(level).connect(turn.part === 'voice' ? singers : riffs);
    if (turn.part === 'voice' && turn.bars >= 2 && until > start + 1) {
      // Its last word rings on into whoever comes next.
      const send = ctx.createGain();
      send.gain.value = 0; // a gain is 1 until its first event: the whole line would echo
      send.gain.setValueAtTime(0, until - 0.35);
      send.gain.linearRampToValueAtTime(0.14, until - 0.1);
      level.connect(send).connect(throwEcho);
    }
    source.start(start, skip);
    source.stop(until + 0.01);
  }

  // ---- The end.
  graph.reverb.ret.gain.setValueAtTime(1, breath);
  graph.reverb.ret.gain.linearRampToValueAtTime(0, breath + 0.08);
  graph.echo.ret.gain.setValueAtTime(1, E);
  graph.echo.ret.gain.linearRampToValueAtTime(0, breath);
  const kit = new Kit(ctx);
  for (const bar of [4, 8, 14, 20].filter((k) => k < end)) {
    kit.play({ swell: Number((at(bar * 4) - at(bar * 4 - 2)).toFixed(2)) }, at(bar * 4 - 2), 0.14, graph.musicBus);
    kit.play('crash', at(bar * 4), 0.16, graph.musicBus);
  }
  kit.play({ swell: Number((T - at(end * 4 + 1)).toFixed(2)) }, at(end * 4 + 1), 0.24, graph.musicBus);
  land(stage, T, kit);

  const name = (g: Guest) => `${g.song.title} · ${g.song.artist}`;
  const starts = [...new Set(turns.map((t) => t.bar))].filter((bar) => bar < end).sort((x, y) => x - y);
  return {
    opens: at(-early), lands: T, bpm: tempo.to,
    info: {
      style: 'Mashup', base: name(base), guests: [mates.first, mates.second].filter((g) => turns.some((t) => t.bar < end && seats[t.who] === g)).map(name), riff: riff && name(riff.from), bpmAt: [tempo.from, tempo.to].map((x) => Math.round(x * 10) / 10), meetsNext: tempo.meets,
      moved: Object.fromEntries(Object.entries(seats).filter(([, g]) => g).map(([who, g]) => [who, { song: name(g!), semitones: Math.round(g!.shift * 100) / 100, stretch: Math.round(((tempo.to * g!.per) / g!.song.bpm - 1) * 1000) / 10, fit: Math.round(g!.fit * 100) / 100 }])),
      sections: [...starts.map((bar) => ({ at: at(bar * 4), plays: turns.filter((t) => t.bar <= bar && t.bar + t.bars > bar).map((t) => ({ song: name(seats[t.who]!), songId: seats[t.who]!.song.songId, part: t.part })) })), { at: E, plays: [{ song: name(seats[farewell]!), songId: seats[farewell]!.song.songId, part: 'voice' }] }, { at: breath, plays: [] }],
    },
  };
}
