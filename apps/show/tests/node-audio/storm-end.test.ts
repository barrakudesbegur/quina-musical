// D644 on the Node host: the corn-seed storm started in the night's last round's Celebration carries on into the end
// screen. The whole engine renders offline (support/engine-offline.ts) on the night's files: a song lands, the round's
// Bingo is celebrated (its victory track), «Tempesta» starts, «Acabar la nit» ends the night, and then the storm is
// stopped by a tap or plays to its end. Four taps, each before the master: the mix, the win's slider (the Celebration's
// music), the end's (its set) and the throws'. `musicOff` must stop the Celebration's music for good with no step in
// its wave (no click) and nothing coming back up when the storm's duck lets go, and the end's set must start on the
// runtime only once the storm has stopped or ended. The storm is cut short for its end (its file 12 s past the drop),
// so the render needn't play its 3 minutes; a cut file ends the way the real one does, by running out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkGamePlan } from '@quina/protocol';
import { INTERVAL, THROW } from '../../engine/src/config.ts';
import { SKIP_WITHOUT_NIGHT, SR, rmsOf } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { renderEngine, type EngineRun } from '../support/engine-offline.ts';
import { landings, sequence } from '../support/engine-script.ts';

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));
const CH = { mix: 0, win: 1, end: 2, throws: 3 } as const;
/** A sample counts as sound above this. */
const ONSET = 10 ** (-60 / 20);
/** How long the cut storm plays from its drop. */
const CUT_SEC = 12;

/** One round in the plan: round 1 is the night's last. */
const PLAN = (() => {
  const checked = checkGamePlan({
    v: 3, edition: '26', title: 'Quina Quina', prizeReveal: 'perRound', sponsors: [],
    rounds: [{ number: 1, kind: 'normal', line: [], bingo: [] }],
    schedule: { startAtMs: null, roundMinutes: 16, intervalMinutes: 3, throws: [] },
    cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(checked.ok);
  return checked.plan;
})();

/** The four taps, each its own channel of the render (mono, before the master's limiter). */
function tap(run: EngineRun): void {
  const { ctx, core } = run;
  ctx.destination.channelInterpretation = 'discrete';
  const merger = ctx.createChannelMerger(4);
  const mono = () => {
    const g = ctx.createGain();
    g.channelCount = 1;
    g.channelCountMode = 'explicit';
    return g;
  };
  core.graph.output.disconnect();
  core.graph.output.connect(mono()).connect(merger, 0, CH.mix);
  core.graph.vol.win.connect(mono()).connect(merger, 0, CH.win);
  core.graph.vol.end.connect(mono()).connect(merger, 0, CH.end);
  core.graph.vol.throws.connect(mono()).connect(merger, 0, CH.throws);
  merger.connect(ctx.destination);
}

/** The storm's file cut CUT_SEC past its drop, in the throw player's cache (it decodes each track once). */
async function cutTheStorm(run: EngineRun): Promise<void> {
  const { name, hookSec } = THROW.songs.storm;
  const player = run.core.throwPlayer as unknown as { load(name: string): Promise<AudioBuffer | null>; buffers: Map<string, Promise<AudioBuffer | null>> };
  const full = await player.load(name);
  assert.ok(full, 'the storm decodes');
  const length = Math.round((hookSec + CUT_SEC) * full.sampleRate);
  const cut = run.ctx.createBuffer(full.numberOfChannels, length, full.sampleRate);
  for (let c = 0; c < full.numberOfChannels; c++) cut.copyToChannel(full.getChannelData(c).subarray(0, length), c);
  player.buffers.set(name, Promise.resolve(cut));
}

interface Times {
  storm: number | null;
  end: number | null;
  stop: number | null;
}

/** The night's last Celebration → «Tempesta» → «Acabar la nit», then a tap 8 s later (`stop`) or nothing (`ends`). */
async function render(how: 'stop' | 'ends'): Promise<{ channels: Float32Array[]; run: EngineRun; t: Times }> {
  const t: Times = { storm: null, end: null, stop: null };
  let celebratedAt = 0;
  const steps = sequence([
    { what: 'the taps and the plan', ready: () => true, act: (run) => (tap(run), run.core.run(run.show.setPlan(PLAN))) },
    { what: 'a song', ready: (_run, now) => now >= 0.3, act: (run) => run.send('next') },
    {
      what: "the round's Bingo celebrated",
      ready: (run, now) => landings(run)[0] != null && now >= landings(run)[0].T + 3,
      act: (run, now) => {
        celebratedAt = now;
        run.show.celebrate('bingo', null);
        run.core.run(run.show.flush());
      },
    },
    { what: '«Tempesta»', ready: (_run, now) => now >= celebratedAt + 8, act: (run, now) => ((t.storm = now), run.send('storm')) },
    { what: '«Acabar la nit»', ready: (_run, now) => now >= (t.storm ?? Infinity) + 6, act: (run, now) => ((t.end = now), run.send('endGame')) },
    ...(how === 'stop' ? [{ what: 'a tap on «Tempesta»', ready: (_run: EngineRun, now: number) => now >= (t.end ?? Infinity) + 8, act: (run: EngineRun, now: number) => ((t.stop = now), run.send('storm')) }] : []),
  ]);
  let cut = false;
  const { result } = await renderWithSuspends(() => {
    t.storm = t.end = t.stop = null;
    cut = false;
    return renderEngine({
      seconds: 56, queue: [26, 32], seed: 7, channels: 4,
      script: async (run, now) => {
        if (how === 'ends' && !cut) {
          cut = true;
          await cutTheStorm(run);
        }
        steps.script(run, now);
      },
    });
  });
  assert.equal(steps.waitingOn(), null, `the script stopped at «${steps.waitingOn()}»`);
  assert.equal(result.run.show.scene, 'after');
  assert.deepEqual(result.run.log.filter((l) => / (warn|error) /.test(l)), [], 'nothing went wrong on the runtime');
  return { ...result, t };
}

const sec = (t: number) => Math.round(t * SR);
const rmsDb = (ch: Float32Array, from: number, to: number) => db(rmsOf([ch], sec(from), sec(to)));
const peakDb = (ch: Float32Array, from: number, to: number) => {
  let peak = 0;
  for (let i = sec(from); i < Math.min(ch.length, sec(to)); i++) peak = Math.max(peak, Math.abs(ch[i]));
  return db(peak);
};
/** The largest step from one sample to the next: a click is a step the music's own wave doesn't make. */
const maxStep = (ch: Float32Array, from: number, to: number) => {
  let step = 0;
  for (let i = sec(from) + 1; i < Math.min(ch.length, sec(to)); i++) step = Math.max(step, Math.abs(ch[i] - ch[i - 1]));
  return step;
};
/** The first sample at or after `from` above ONSET, in seconds, or null. */
const onset = (ch: Float32Array, from: number) => {
  for (let i = sec(from); i < ch.length; i++) if (Math.abs(ch[i]) > ONSET) return i / SR;
  return null;
};
/** The last sample above ONSET, in seconds. */
const lastSound = (ch: Float32Array) => {
  for (let i = ch.length - 1; i >= 0; i--) if (Math.abs(ch[i]) > ONSET) return i / SR;
  return 0;
};

/** What both endings share: the storm plays on through «Acabar la nit», and the Celebration's music stops for good. */
function carriedOn(channels: Float32Array[], run: EngineRun, t: Times, until: number): void {
  const { storm, end } = t;
  assert.ok(storm != null && end != null);
  const win = channels[CH.win];
  const throws = channels[CH.throws];
  const fade = INTERVAL.fadeInSec;
  const before = rmsDb(win, storm - 2, storm);
  const after = peakDb(win, end + fade + 0.1, until);
  console.log(`  victory track ${before.toFixed(1)} dB RMS before the storm; after «Acabar la nit» + ${fade} s its peak ${after.toFixed(1)} dB; the storm ${rmsDb(throws, end + 0.5, end + 5).toFixed(1)} dB RMS after it`);
  assert.ok(before > -45, `the Celebration's victory track plays before the storm (${before.toFixed(1)} dB)`);
  const off = run.effects.find(({ effect }) => effect.type === 'musicOff');
  assert.ok(off && Math.abs(off.at - end) < 0.05, "«Acabar la nit» stops the Celebration's music (musicOff)");
  assert.equal(run.effects.some(({ at, effect }) => at >= end - 0.01 && effect.type === 'throwSong' && effect.action === 'end'), false, 'the storm is not ended');
  assert.ok(rmsDb(throws, end + 0.5, end + 5) > -40, 'the storm plays on through «Acabar la nit»');
  // musicOff: a fade, never a step in the wave bigger than the track's own; then silence, for good (nothing comes back
  // up as the storm's duck lets go after it).
  const own = maxStep(win, end - 1, end);
  const fading = maxStep(win, end, end + fade + 0.1);
  assert.ok(fading <= own * 1.5 + 1e-4, `no click as it stops: step ${fading.toFixed(4)} against the track's own ${own.toFixed(4)}`);
  assert.ok(after < -100, `the Celebration's music stays silent after it stopped (${after.toFixed(1)} dB peak)`);
}

test('D644: «Acabar la nit» carries the storm on; the Celebration\'s music stops with no click, and the end music starts on the runtime when a tap stops the storm', { skip: SKIP_WITHOUT_NIGHT, timeout: 300_000 }, async () => {
  const { channels, run, t } = await render('stop');
  const stop = t.stop;
  assert.ok(stop != null);
  const until = channels[0].length / SR;
  carriedOn(channels, run, t, until);
  const end = channels[CH.end];
  const started = onset(end, 0);
  console.log(`  «Acabar la nit» at ${t.end!.toFixed(2)} s, the tap at ${stop.toFixed(2)} s; the end's set from ${started?.toFixed(2)} s, ${rmsDb(end, stop + 2.5, stop + 6).toFixed(1)} dB RMS 2.5–6 s after the tap; the mix ${rmsDb(channels[CH.mix], stop + 4, stop + 8).toFixed(1)} dB`);
  assert.ok(started != null && started >= stop && started < stop + 1, `the end's set starts with the tap, not before (${started?.toFixed(2)} s)`);
  assert.ok(rmsDb(end, stop + 2.5, stop + 6) > -45, 'the end music plays');
  assert.ok(peakDb(channels[CH.throws], stop + THROW.fadeSec + 0.2, until) < -80, 'the storm stopped');
  assert.ok(rmsDb(channels[CH.mix], stop + 4, stop + 8) > -45, 'the room hears the end music');
});

test('D644: the carried storm played to its end hands the room to the end music, which starts on the runtime then', { skip: SKIP_WITHOUT_NIGHT, timeout: 300_000 }, async () => {
  const { channels, run, t } = await render('ends');
  const ended = lastSound(channels[CH.throws]);
  carriedOn(channels, run, t, ended);
  const end = channels[CH.end];
  const started = onset(end, 0);
  const effect = run.effects.find(({ effect }) => effect.type === 'intervalMusic' && effect.set === 'end');
  console.log(`  the storm ran out at ${ended.toFixed(2)} s (${(ended - t.storm!).toFixed(1)} s after its tap); the end's set asked at ${effect?.at.toFixed(2)} s, heard from ${started?.toFixed(2)} s, ${rmsDb(end, ended + 2.5, ended + 6).toFixed(1)} dB RMS 2.5–6 s after`);
  assert.ok(ended > t.end! + 1, 'it ran out on the end screen');
  assert.ok(effect && effect.at >= ended - 0.05 && effect.at < ended + 0.2, 'the engine asks for the end music as the storm ends');
  assert.ok(started != null && started >= ended - 0.05 && started < ended + 1, `the end's set starts as the storm ends, not before (${started?.toFixed(2)} s)`);
  assert.ok(rmsDb(end, ended + 2.5, ended + 6) > -45, 'the end music plays');
  assert.ok(rmsDb(channels[CH.mix], ended + 4, ended + 8) > -45, 'the room hears it');
});
