// The shared drum solver (packages/rules/drum-solver.ts: the projector's Spins and the phones' copy of them, D237) gives
// exactly the results it gave when it moved to packages/rules (6128a700): every solved Spin, natural run and phone
// stand-in below hashes, byte for byte (positions and velocities as stored, ticks, every scalar), to the value recorded
// in support/drum-solver-golden.json. A faster solver must keep them all; a change to the physics is a change to the
// show and needs Sound engine's agreement before the file is rewritten (QUINA_WRITE_GOLDEN=1 rewrites it).
// The hashes hold on the platform they were recorded on (the file's `platform`: darwin-arm64, where they were recorded and where
// CI's mac job runs them) and are skipped, with the reason, on any other: the physics steps through Math.sin, cos and exp, and
// Node's arm64 build compiles V8's libm (v8::base::ieee754) with fused multiply-adds while its x64 build has none, so
// a few of those results differ in the last bit between the two, and the chaotic runs carry the difference into
// their positions (on CI's ubuntu x64, 14 of the 300 changed).
// 29 Nov (F4, the Spin's fake-out: drum-solver.ts `spinMotion`): the file was rewritten on purpose. Of the 300, exactly
// the 17 phone stand-ins whose seed and tile count fake out changed (an even tile count and the seed's draw,
// `fakeOutOf`; every physics Spin and natural run is the same, and a Spin that doesn't fake out is still solveSpin's
// very result: drum-fake-out.test.ts), and 40 Spins through `spinMotion` were added, fake-outs among them.
// 30 Nov (F61, the fake-out by the round's Phase): rewritten on purpose again. The engine now draws a Spin's fake-out from
// its private plan seed and the Phase, and the Spin carries it (`spinMotion`'s `fakeOut`); the seed alone no longer says.
// So the 17 phone stand-ins above, which carry none, are back to the physics, each exactly its hash of 7153c357 (the
// first 300 hashes are that file's again, byte for byte); and the 40 spinMotion Spins carry their fake-out explicitly,
// none, the card before or the card past in turn (`FAKE_OUTS`, by the case's number, so no draw of the others moved):
// the 13 of them whose fake-out is what the old seed rule gave are unchanged, the other 27 changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { drumRandom } from '@quina/protocol';
import { simulate, solveSpin, spinMotion, type SimRun, type Solution } from '../../../packages/rules/drum-solver.ts';
import { spinSolution } from '../../player/logic/drum.ts';

const FILE = path.join(import.meta.dirname, 'support', 'drum-solver-golden.json');
const PLATFORM = `${process.platform}-${process.arch}`;
const WRITE = process.env.QUINA_WRITE_GOLDEN === '1';
const golden = JSON.parse(fs.readFileSync(FILE, 'utf8')) as { platform: string; hashes: string[] };
const OTHER_PLATFORM = !WRITE && golden.platform !== PLATFORM && `the hashes are ${golden.platform}'s Math.sin/cos/exp bits; this is ${PLATFORM}`;

function hashSolution(s: Solution): string {
  const h = createHash('sha256');
  h.update(new Uint8Array(s.positions.buffer, s.positions.byteOffset, s.positions.byteLength));
  h.update(new Uint8Array(s.velocities.buffer, s.velocities.byteOffset, s.velocities.byteLength));
  h.update(new Uint8Array(Float64Array.from(s.ticks.flatMap((t) => [t.t, t.speed, t.direction])).buffer));
  h.update(new Uint8Array(Float64Array.from([s.dt, s.scale, s.lockTime, s.durationSec, s.fromIndex, s.traveled, s.direction, s.cardCount, s.seed ?? -1, s.topSpeed ?? -1, s.drag ?? -1, s.attempts]).buffer));
  h.update(s.method);
  return h.digest('hex').slice(0, 16);
}

function hashRun(r: SimRun): string {
  const h = createHash('sha256');
  h.update(new Uint8Array(Float64Array.from([r.traveled, r.finalPosition, r.stopTime, r.direction, r.settled ? 1 : 0, ...Object.values(r.spin).flatMap((v) => (typeof v === 'number' ? [v] : [v.rate, v.phase]))]).buffer));
  if (r.positions && r.velocities) h.update(new Uint8Array(Float64Array.from([...r.positions, ...r.velocities, ...r.ticks.flatMap((t) => [t.t, t.speed, t.direction])]).buffer));
  return h.digest('hex').slice(0, 16);
}

/** The spinMotion cases' fake-outs, in turn: none, the card before the song, the card past it. */
const FAKE_OUTS = [null, -1, 1] as const;

/** The cases: Spins of every drum size the show has (1 to 77 tiles), every length, calm or not, with and without laps. */
function cases(): { name: string; hash: () => string }[] {
  const random = drumRandom(20261127);
  const out: { name: string; hash: () => string }[] = [];
  for (let i = 0; i < 160; i++) {
    const cardCount = i < 6 ? i + 1 : 1 + Math.floor(random() * 77);
    const fromIndex = Math.floor(random() * cardCount);
    const targetIndex = Math.floor(random() * cardCount);
    const durationSec = i % 17 === 0 ? 0.5 + random() * 3 : 3 + random() * 9;
    const isCalm = random() < 0.15;
    const minLaps = cardCount < 3 || random() < 0.1 ? 0 : 1;
    const seed = Math.floor(random() * 2 ** 32) >>> 0;
    out.push({ name: `solveSpin ${cardCount} ${fromIndex}→${targetIndex} ${durationSec.toFixed(2)} s${isCalm ? ' calm' : ''} laps ${minLaps}`, hash: () => hashSolution(solveSpin({ cardCount, fromIndex, targetIndex, durationSec, isCalm, minLaps, random: drumRandom(seed) })) });
  }
  for (let i = 0; i < 60; i++) {
    const cardCount = 1 + Math.floor(random() * 77);
    const spinSeed = Math.floor(random() * 2 ** 32) >>> 0;
    const fromIndex = Math.floor(random() * cardCount);
    const durationSec = 4 + random() * 8;
    out.push({ name: `spinSolution stand-in ${cardCount} from ${fromIndex} ${durationSec.toFixed(2)} s`, hash: () => hashSolution(spinSolution({ cardCount, fromIndex, durationSec, spinSeed })) });
  }
  for (let i = 0; i < 80; i++) {
    const cardCount = 1 + Math.floor(random() * 77);
    const seed = Math.floor(random() * 2 ** 32) >>> 0;
    const isCalm = random() < 0.2;
    const topSpeed = random() < 0.3 ? null : 5 + random() * 120;
    const drag = random() < 0.3 ? null : 0.08 + random() * 1.52;
    const record = i % 4 === 0;
    out.push({ name: `simulate ${cardCount} seed ${seed}${isCalm ? ' calm' : ''} top ${topSpeed?.toFixed(2)} drag ${drag?.toFixed(3)}${record ? ' recorded' : ''}`, hash: () => hashRun(simulate({ cardCount, seed, isCalm, topSpeed, drag, record })) });
  }
  // The Spins as every screen plays them (spinMotion: the physics, or the Spin's fake-out, F4, F61), on drums of 20 to 70.
  for (let i = 0; i < 40; i++) {
    const cardCount = 20 + Math.floor(random() * 51);
    const fromIndex = Math.floor(random() * cardCount);
    const targetIndex = Math.floor(random() * cardCount);
    const durationSec = 5 + random() * 7;
    const seed = Math.floor(random() * 2 ** 32) >>> 0;
    const fakeOut = FAKE_OUTS[i % FAKE_OUTS.length]!;
    out.push({ name: `spinMotion ${cardCount} ${fromIndex}→${targetIndex} ${durationSec.toFixed(2)} s seed ${seed} fake-out ${fakeOut ?? 'none'}`, hash: () => hashSolution(spinMotion({ cardCount, fromIndex, targetIndex, durationSec, minLaps: 1, seed, fakeOut })) });
  }
  return out;
}

test('the shared drum solver gives exactly its recorded results (Spins, stand-ins, natural runs)', { skip: OTHER_PLATFORM }, () => {
  const all = cases();
  const hashes = all.map((c) => c.hash());
  if (WRITE) {
    fs.writeFileSync(FILE, `${JSON.stringify({ about: 'drum-solver-golden.test.ts: the solver results as of 6128a700, the Spins\' fake-outs from 29 Nov (F4), carried by the Spin from 30 Nov (F61)', platform: PLATFORM, hashes }, null, 0)}\n`);
    return;
  }
  const expected = golden.hashes;
  assert.equal(expected.length, all.length);
  const differ = all.filter((_, i) => hashes[i] !== expected[i]).map((c) => c.name);
  assert.deepEqual(differ, [], `${differ.length} of ${all.length} results changed`);
});
