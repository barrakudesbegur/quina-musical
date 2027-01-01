// The header's Heat bar with its Phase zones, its chips and the night's Drift; the Pace slider (its steps, Auto's exact
// Pace and recommendation, the ring rule: the approved console of 19 Dec 2026); Parlem and Aguanta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACE_PRESETS_SEC, PACE_STEPS_SEC, paceStepSec, type NightSchedule, type PaceInfo, type ShowState } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { knots, nearestStep, nearestStop, placeOf, ringedStop, stepFrom, RING_REACH_PX } from '../../../../../packages/ui/components/stop-slider.ts';
import { NIGHT, PACE } from '../../../engine/src/config.ts';
import { HEAT_BANDS } from '../../../../console/logic/engine-rules.ts';
import { activeHoldMode, holdPress } from '../../../../console/logic/hold-modes.ts';
import { PACE_RAIL_STEPS_SEC, PACE_STOP_ICONS, PACE_STOPS_SEC, autoPace, handleSec, paceStep } from '../../../../console/logic/pace-panel.ts';
import { phaseZones, zoneColumns, zoneMarks } from '../../../../console/logic/phase-zones.ts';
import { AUTO_LIMITS, autoOutOfRoom, cloudView, headerChips, linksOf, nightDriftChip, phonesCount } from '../../../../console/logic/status.ts';
import { S } from '../../../../console/strings.ts';

const NOW = 1_800_000_000_000;

test('the Phase zones come from the engine’s Heat bands: each Phase starts where its band does', () => {
  const zones = phaseZones(HEAT_BANDS);
  assert.ok(zones, 'the engine’s bands climb with the Phase');
  assert.deepEqual(
    zones.map((z) => [z.phase, z.start, z.end]),
    [
      ['early', 0, 0.3],
      ['mid', 0.3, 0.55],
      ['late', 0.55, 0.8],
      ['final', 0.8, 1],
    ],
  );
  assert.deepEqual(zoneMarks(zones), [0.3, 0.55, 0.8]);
  assert.equal(zoneColumns(zones), '30fr 25fr 25fr 20fr');
});

test('bands that don’t climb with the Phase give no zones (the bar then names the Phase only)', () => {
  const ok = { early: [0, 0.3], mid: [0.3, 0.55], late: [0.55, 0.8], final: [0.8, 1] } as const;
  assert.equal(phaseZones({ ...ok, mid: [0.2, 0.55] }), null, 'overlapping');
  assert.equal(phaseZones({ ...ok, late: [0.25, 0.5] }), null, 'out of order');
  assert.equal(phaseZones({ ...ok, final: [0.8, 1.2] }), null, 'outside 0..1');
  assert.ok(phaseZones({ ...ok, late: [0.6, 0.8] }), 'a gap between bands is fine');
});

const pace = (over: Partial<PaceInfo>): PaceInfo => ({ sec: 14, firstPlaySec: 18, defaultSec: 14, auto: true, nudge: 1, slotSec: 14, spinSec: 7, ...over });
const night = (steer: NightSchedule['steer'], wouldSteer: NightSchedule['wouldSteer'] = null): NightSchedule => ({ targetEndMs: 0, steeredEndMs: 0, steer, wouldSteer, public: { rounds: [], endMs: 0 } });

test('the Pace stops are 11 · 14 · 17 · 21 · 30 s, the sub-steps 15 · 19 · 25 s; the rail runs slow → fast', () => {
  assert.deepEqual([...PACE_PRESETS_SEC], [11, 14, 17, 21, 30]);
  assert.deepEqual(PACE_STEPS_SEC, [11, 14, 15, 17, 19, 21, 25, 30]);
  assert.deepEqual(PACE_STOPS_SEC, [30, 21, 17, 14, 11]);
  assert.equal(PACE_STOP_ICONS[14], 'car-front');
  assert.equal(S.pace.stopLabel(S.pace.names[14], 14), 'Ràpid, 14 s');
  assert.deepEqual(PACE_RAIL_STEPS_SEC, [30, 25, 21, 19, 17, 15, 14, 11]);
});

test('the rail: the stops evenly spaced, the sub-steps halfway, any value in proportion, beyond the ends held on it', () => {
  const ks = knots(PACE_STOPS_SEC, PACE_RAIL_STEPS_SEC);
  assert.deepEqual(ks.map((k) => [k.value, Math.round(k.place * 100) / 100]), [[30, 0.1], [25, 0.2], [21, 0.3], [19, 0.4], [17, 0.5], [15, 0.6], [14, 0.7], [11, 0.9]]);
  assert.ok(Math.abs(placeOf(13.2, ks) - 0.7533) < 0.001, "Auto's 13,2 s, a quarter of the way from the car to the rocket");
  assert.equal(placeOf(60, ks), 0);
  assert.equal(placeOf(8, ks), 1);
  assert.ok(placeOf(9.8, ks) > 0.97 && placeOf(9.8, ks) < 1, "Auto's fastest, 9,8 s (×0.7): past the rocket, still on the rail");
  assert.ok(placeOf(16, ks) > 0.5 && placeOf(16, ks) < 0.6, 'an off-step 16 s between 17 and 15');
});

test('a tap or a drag settles on the nearest stop or sub-step; a tie goes to the slower (left) one', () => {
  const ks = knots(PACE_STOPS_SEC, PACE_RAIL_STEPS_SEC);
  assert.equal(nearestStep(0, ks), 30);
  assert.equal(nearestStep(0.42, ks), 19);
  assert.equal(nearestStep(0.8, ks), 14, 'halfway between the car and the rocket: the car');
  assert.equal(nearestStep(0.81, ks), 11);
  assert.equal(nearestStep(1, ks), 11);
  // The handle's icon: the nearest stop, a tie to the slower (19 s shows the turtle).
  assert.equal(nearestStop(19, PACE_STOPS_SEC, ks), 21);
  assert.equal(nearestStop(13.2, PACE_STOPS_SEC, ks), 14);
  assert.equal(nearestStop(25, PACE_STOPS_SEC, ks), 30);
});

test('‹ and › (and the laptop’s + and −) step to the next stop or sub-step; none past 30 or 11 s', () => {
  const ks = knots(PACE_STOPS_SEC, PACE_RAIL_STEPS_SEC);
  assert.equal(stepFrom(17, -1, ks), 19);
  assert.equal(stepFrom(17, 1, ks), 15);
  assert.equal(stepFrom(14, 1, ks), 11);
  assert.equal(stepFrom(30, -1, ks), null);
  assert.equal(stepFrom(11, 1, ks), null);
  assert.equal(stepFrom(13.2, -1, ks), 14, "from Auto's 13,2 s, ‹ goes to the car");
  assert.equal(stepFrom(13.2, 1, ks), 11);
  assert.equal(stepFrom(16, -1, ks), 17, 'from an off-step 16 s');
  assert.equal(stepFrom(16, 1, ks), 15);
  // The protocol's own (the laptop's keys, the show page's) agrees with the rail.
  for (const v of [11, 12, 13.2, 14, 15, 16, 17, 18, 19, 20, 21, 25, 29, 30]) {
    assert.equal(paceStepSec(v, 'slower'), stepFrom(v, -1, ks), `${v} slower`);
    assert.equal(paceStepSec(v, 'faster'), stepFrom(v, 1, ks), `${v} faster`);
  }
  assert.equal(paceStep(pace({ auto: true }), autoPace(pace({ auto: true }), { night: night({ paceFactor: 0.94, breakSec: 145 }) }, 'normal'), -1), 14);
});

test("Auto's exact Pace and its recommendation, on or off: the recommended Pace × the night's steer (or what it would do)", () => {
  const late = autoPace(pace({}), { night: night({ paceFactor: 0.94, breakSec: 145 }) }, 'normal');
  assert.ok(Math.abs(late.sec - 13.16) < 0.001);
  assert.deepEqual(late.bend, { kind: 'faster', pct: 6 });
  assert.equal(handleSec(pace({}), late), late.sec, 'Auto on: the handle at its exact Pace, no snapping');
  const early = autoPace(pace({}), { night: night({ paceFactor: 1.05, breakSec: 240 }) }, 'normal');
  assert.deepEqual([Math.round(early.sec * 10) / 10, early.bend], [14.7, { kind: 'slower', pct: 5 }]);
  // By hand: what Auto would do, the handle at the Pace picked.
  const hand = pace({ sec: 17, auto: false });
  const would = autoPace(hand, { night: night(null, { paceFactor: 0.94, breakSec: 145 }) }, 'normal');
  assert.deepEqual(would.bend, { kind: 'faster', pct: 6 });
  assert.equal(handleSec(hand, would), 17);
  assert.equal(autoPace(hand, { night: night(null) }, 'normal').bend, null, 'an older engine: nothing to recommend');
  // Never the Especial or the Desgraciat: their own Pace, the lock.
  assert.deepEqual(autoPace(pace({ sec: 17, defaultSec: 17 }), { night: night({ paceFactor: 0.9, breakSec: null }) }, 'special'), { sec: 17, bend: { kind: 'own' } });
  assert.deepEqual(autoPace(pace({}), { night: night({ paceFactor: 0.9, breakSec: null }) }, 'desgraciat').bend, { kind: 'own' });
  // Without the night's target, the round's own nudge (Auto only).
  assert.deepEqual(autoPace(pace({ nudge: 0.95 }), { night: null }, 'normal').bend, { kind: 'faster', pct: 5 });
  assert.equal(autoPace(pace({ nudge: 0.95, auto: false }), { night: null }, 'normal').bend, null);
  assert.equal(autoPace(pace({}), { night: night({ paceFactor: 1, breakSec: 180 }) }, 'normal').bend, null, 'no steer: no chip');
});

test('the ring: on the stop whose ring the mark visibly touches (21 px + 8 px on the rail as drawn), none between', () => {
  const ks = knots(PACE_STOPS_SEC, PACE_RAIL_STEPS_SEC);
  assert.equal(RING_REACH_PX, 29);
  // The tablet lying down: a 340 px rail (options-13's table).
  assert.equal(ringedStop(13.2, PACE_STOPS_SEC, ks, 340), 14, "Auto's usual 13,2 s rings the car");
  assert.equal(ringedStop(14.7, PACE_STOPS_SEC, ks, 340), 14);
  assert.equal(ringedStop(15.1, PACE_STOPS_SEC, ks, 340), null, 'between the car and the walker');
  assert.equal(ringedStop(17, PACE_STOPS_SEC, ks, 340), 17, "the Especial's 17 s");
  assert.equal(ringedStop(26, PACE_STOPS_SEC, ks, 340), 30);
  assert.equal(ringedStop(12.2, PACE_STOPS_SEC, ks, 340), 11);
  assert.equal(ringedStop(null, PACE_STOPS_SEC, ks, 340), null);
  assert.equal(ringedStop(13.2, PACE_STOPS_SEC, ks, 0), null, 'not laid out yet');
  // Upright the rail is wider (536 px): the same 13,2 s sits 28.6 px from the car, still ringed; 12,9 s isn't.
  assert.equal(ringedStop(13.2, PACE_STOPS_SEC, ks, 536), 14);
  assert.equal(ringedStop(12.9, PACE_STOPS_SEC, ks, 536), null);
});

test('header chips: LAN is up only when the laptop’s relay and its show page both answer', () => {
  assert.deepEqual(headerChips(linksOf(true, true)), { cloud: 'unknown', lan: 'up', feed: 'unknown', wii: 'unknown' });
  assert.equal(headerChips(linksOf(true, false)).lan, 'down', 'the show page is closed');
  assert.equal(headerChips(linksOf(false, false)).lan, 'down');
});

test('Núvol and Mòbils follow the real link (verify #5): the relay\'s word on the LAN, the client list through the cloud', () => {
  const lan = (online: boolean, phones: number | null) => cloudView(false, { online, phones, screens: [] }, [{ role: 'cloud', clientId: 'laptop' }]);
  const chips = (connected: boolean, cloud: ReturnType<typeof cloudView>) => {
    const c = headerChips(linksOf(connected, true, 'unsupported', cloud));
    return [c.cloud, c.feed, phonesCount(connected, cloud)];
  };
  assert.deepEqual(chips(true, lan(true, 312)), ['up', 'up', 312], 'online: «Mòbils 312»');
  assert.deepEqual(chips(true, lan(true, null)), ['up', 'up', null], 'online, the count not read yet: «Mòbils —»');
  assert.deepEqual(chips(true, lan(false, null)), ['down', 'down', null], 'the link offline: the phones get nothing new');
  assert.deepEqual(chips(true, cloudView(false, null, [])), ['unknown', 'unknown', null], 'before the relay says');
  assert.deepEqual(chips(false, lan(true, 312)), ['unknown', 'unknown', null], 'no relay: nothing known');
  // A console through the cloud hears no link.cloud: the laptop's list (the link in it) comes only while it is online.
  assert.deepEqual(chips(true, cloudView(true, null, [{ role: 'show', clientId: 's' }, { role: 'cloud', clientId: 'laptop' }])), ['up', 'up', null]);
  assert.deepEqual(chips(true, cloudView(true, null, [{ role: 'console', clientId: 'cloud:t' }])), ['down', 'down', null]);
  assert.equal(S.links.states.unknown, 'encara no disponible');
});

test("the night's Drift chip: «a l'hora» within ±2 min, gold late, cyan early; none without a target", () => {
  const chip = (sec: number | null, steer: NightSchedule['steer'] = { paceFactor: 0.94, breakSec: 145 }) => nightDriftChip({ gameDriftSec: sec, night: night(steer) });
  assert.deepEqual(chip(90), { text: "a l'hora", tone: 'onTime' });
  assert.deepEqual(chip(-119), { text: "a l'hora", tone: 'onTime' });
  assert.deepEqual(chip(360), { text: '+6 min', tone: 'late' });
  assert.deepEqual(chip(-12528 * 60), { text: '−208 h 48 min', tone: 'early' });
  assert.deepEqual(chip(-180), { text: '−3 min', tone: 'early' });
  assert.equal(nightDriftChip({ gameDriftSec: 360, night: null }), null, 'no planned start: no target');
  assert.equal(nightDriftChip({ gameDriftSec: null, night: undefined }), null, 'an older engine');
});

test('red only more than 10 min late with Auto out of room: a Pace by hand, or both its levers at their limits', () => {
  const chip = (sec: number, steer: NightSchedule['steer']) => nightDriftChip({ gameDriftSec: sec, night: night(steer) })?.tone;
  assert.equal(chip(720, null), 'outOfReach', 'by hand');
  assert.equal(chip(720, { paceFactor: 0.7, breakSec: 60 }), 'outOfReach', 'Auto at both limits');
  assert.equal(chip(720, { paceFactor: 0.7, breakSec: null }), 'outOfReach', 'no normal Break left');
  assert.equal(chip(720, { paceFactor: 0.7, breakSec: 90 }), 'late', 'the Break can still shrink');
  assert.equal(chip(720, { paceFactor: 0.75, breakSec: 60 }), 'late', 'the songs can still speed up');
  assert.equal(chip(600, null), 'late', 'exactly 10 min: not yet');
  assert.equal(autoOutOfRoom({ paceFactor: 0.7, breakSec: 60 }), true);
  // The console's mirror of the engine's limits.
  assert.deepEqual([AUTO_LIMITS.paceFactor, AUTO_LIMITS.breakSec], [PACE.nudgeLimits[0], NIGHT.breakLimitsSec[0]]);
});

test('one Drift for the header and the menu: the night’s, in every scene with a target (the Break included)', () => {
  for (const name of ['nightLate', 'nightHand', 'nightEspecial', 'nightBreak', 'nightCheck']) {
    const s = FIXTURES[name](NOW).state;
    assert.ok(nightDriftChip(s.schedule) !== null, name);
  }
  assert.equal(nightDriftChip(FIXTURES.nightOutOfReach(NOW).state.schedule)?.tone, 'outOfReach');
  for (const name of ['before', 'play', 'interval']) assert.equal(nightDriftChip(FIXTURES[name](NOW).state.schedule), null, `${name}: no night in the fixture`);
});

type HoldState = Pick<ShowState, 'status' | 'hold'>;
const holding = (extra: Record<string, unknown> = {}): HoldState => ({
  status: 'hold',
  hold: { sinceMs: 0, reason: 'hold', holdMusic: false, ...extra },
});

test('the active hold mode: none, Parlem (ducked, or an engine without `ducked`), Aguanta', () => {
  assert.equal(activeHoldMode(null), null);
  assert.equal(activeHoldMode({ status: 'playing', hold: null }), null);
  assert.equal(activeHoldMode(holding()), 'talk');
  assert.equal(activeHoldMode(holding({ ducked: true })), 'talk');
  assert.equal(activeHoldMode(holding({ ducked: false })), 'stay');
});

test("the show flow's own Hold is no Parlem (whats-left 2.3): a round's intro, the Interval, the end; a Celebration's only when on (D117)", () => {
  // The engine holds the round (status hold, ducked) under the scene's own music in these scenes.
  const flowHold = (scene: ShowState['scene'], parlem?: boolean) => ({
    ...holding({ ducked: true, reason: scene === 'celebration' ? 'claim' : 'music' }),
    scene,
    celebration: parlem === undefined ? null : { kind: 'line', round: 1, cardIds: [5], winningSongId: 9, sinceMs: 0, music: 'winningSong', parlem },
  }) as Pick<ShowState, 'status' | 'hold' | 'scene' | 'celebration'>;
  for (const scene of ['roundStart', 'interval', 'after'] as const) assert.equal(activeHoldMode(flowHold(scene)), null, scene);
  assert.equal(activeHoldMode(flowHold('celebration', false)), null);
  assert.equal(activeHoldMode(flowHold('celebration', true)), 'talk');
  assert.equal(activeHoldMode(flowHold('play')), 'talk', "a round's Parlem");
  assert.equal(activeHoldMode(flowHold('check')), 'talk', "a Claim's Hold (game-rules: the presenters stop new songs)");
  // Parlem's tap in a Celebration then turns its own Parlem on, and off.
  assert.deepEqual(holdPress('talk', activeHoldMode(flowHold('celebration', false))), { on: true, duck: true });
  assert.deepEqual(holdPress('talk', activeHoldMode(flowHold('celebration', true))), { on: false });
});

test('Parlem and Aguanta: each enters its mode, the active one releases, the other switches in place', () => {
  assert.deepEqual(holdPress('talk', null), { on: true, duck: true });
  assert.deepEqual(holdPress('stay', null), { on: true, duck: false });
  assert.deepEqual(holdPress('talk', 'talk'), { on: false }, 'pressing the active one releases');
  assert.deepEqual(holdPress('stay', 'stay'), { on: false });
  assert.deepEqual(holdPress('stay', 'talk'), { on: true, duck: false }, 'Parlem → Aguanta without releasing');
  assert.deepEqual(holdPress('talk', 'stay'), { on: true, duck: true });
});
