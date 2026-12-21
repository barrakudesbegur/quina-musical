// The volume sliders a fresh Game starts with (D139): the journal's newest go into the plan; nothing else moves them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_VOLUME_DEFAULTS, unityVolumes, volumeDb, checkGamePlan, type GamePlan } from '@quina/protocol';
import { journalledVolumes, keepingVolumes, refreshFactoryMix, withVolumes } from '../../src/domain/volumes.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import { PLAN } from '../support/plan.ts';

test('the newest volumes an upload journals, with when; only the keys the protocol knows', () => {
  const b = new JournalBuilder('g-volumes').settings().startRound().land(2);
  assert.equal(journalledVolumes(b.entries), null, 'no slider moved, no plan volumes: nothing to fold');
  b.settings({ volumes: { master: 80 } }).land(1).settings({ volumes: { master: 70, songs: 90, laterSlider: 5 } as never });
  const last = b.entries.at(-1);
  assert.deepEqual(journalledVolumes(b.entries), { volumes: { master: 70, songs: 90 }, atMs: last?.atMs });
  // A round started after carries the same settings: still the newest.
  b.startRound();
  assert.deepEqual(journalledVolumes(b.entries)?.volumes, { master: 70, songs: 90 });
});

test('folding into the plan merges, in the protocol order, and says when nothing changes', () => {
  const plan: GamePlan = { ...PLAN, volumes: { songs: 90, pausa: 60 } };
  const folded = withVolumes(plan, { pausa: 50, master: 80 });
  assert.deepEqual(folded?.volumes, { master: 80, songs: 90, pausa: 50 });
  assert.deepEqual(Object.keys(folded?.volumes ?? {}), ['master', 'songs', 'pausa']);
  assert.equal(withVolumes(plan, { pausa: 60 }), null, 'the same volumes: nothing to save');
  assert.deepEqual(withVolumes(PLAN, { end: 0 })?.volumes, { end: 0 }, 'a plan with none yet');
});

test('volumes saved under an old key (`voices`, before 5 Dec 2026) fold in as their new one (`chime`)', () => {
  const b = new JournalBuilder('g-renamed').settings({ volumes: { master: 80, voices: 120 } as never });
  assert.deepEqual(journalledVolumes(b.entries)?.volumes, { master: 80, chime: 120 }, "an old engine's journal");
  const plan = { ...PLAN, volumes: { master: 75, voices: 100 } } as GamePlan;
  assert.deepEqual(withVolumes(plan, { chime: 110 })?.volumes, { master: 75, chime: 110 }, 'the new key wins, the old one goes');
  assert.equal(withVolumes(plan, { chime: 100 }), null, 'the same level under its new key: nothing to save');
});

test("a plan saved from Admin or the laptop keeps the cloud's volumes: only the sliders move them", () => {
  const current: GamePlan = { ...PLAN, volumes: { master: 80 } };
  assert.deepEqual(keepingVolumes({ ...PLAN, title: 'Nou', volumes: { master: 20 } }, current), { ...PLAN, title: 'Nou', volumes: { master: 80 } });
  assert.deepEqual(keepingVolumes({ ...PLAN, title: 'Nou' }, current).volumes, { master: 80 }, 'an editor that drops the field loses nothing');
  assert.equal('volumes' in keepingVolumes({ ...PLAN, volumes: { master: 20 } }, PLAN), false, 'none in the cloud: none');
  assert.equal('volumes' in keepingVolumes({ ...PLAN, volumes: { master: 20 } }, null), false, 'no plan yet: none');
});

test('refresh only the untouched factory mix on the reviewed edition, once', () => {
  const version = 1797731339349;
  const original = { ...PLAN, volumes: { ...LEGACY_VOLUME_DEFAULTS, throws: 141 } };
  const migrated = refreshFactoryMix('26', version, original);
  assert.deepEqual(migrated, { ...original, volumes: { ...original.volumes, throws: 140 } });
  assert.equal(refreshFactoryMix('26', version, migrated), null);
  assert.equal(refreshFactoryMix('26', version + 1, original), null);
  assert.equal(refreshFactoryMix('27', version, original), null);
  assert.equal(refreshFactoryMix('26', version, { ...original, volumes: { ...original.volumes, songs: 99 } }), null);
});

test('mixed-version saves preserve the other channels and never reapply playlist trims', () => {
  const prior: GamePlan = { ...PLAN, volumes: { master: 34, songsParlem: 80, pausa: 75, doors: 90 } };
  const b = new JournalBuilder('g-unity').settings({ volumes: { scale: 'unity', breaks: 100 } });
  const updated = withVolumes(prior, journalledVolumes(b.entries)!.volumes)!;
  assert.ok(checkGamePlan(updated).ok);
  assert.equal(updated.volumes?.scale, 'unity');
  const levels = unityVolumes(updated.volumes!);
  assert.equal(levels.master, 34);
  assert.equal(volumeDb(levels.breaks), 0);
  assert.ok(Math.abs(volumeDb(levels.pausa) - (volumeDb(75) + volumeDb(80) - 6)) < 1e-8);
  assert.ok(Math.abs(volumeDb(levels.doors) - volumeDb(90) + 6) < 1e-8);
  assert.equal(withVolumes(updated, { scale: 'unity', breaks: 100 }), null);
  const old = withVolumes(updated, { pausa: 100 })!;
  assert.ok(Math.abs(volumeDb(old.volumes!.pausa!) - (volumeDb(80) - 6)) < 1e-8);
  assert.equal(old.volumes?.breaks, 100);
  assert.equal(checkGamePlan({ ...PLAN, volumes: { scale: 'unknown' } }).ok, false);
  assert.ok(checkGamePlan({ ...PLAN, volumes: { scale: 'unity', ...unityVolumes({ pausa: 150, songsParlem: 150 }) } }).ok);
});

test('zero on either old background control remains silent and the old trim is applied only once', () => {
  for (const old of [{ pausa: 0 }, { songsParlem: 0 }]) {
    const mix = unityVolumes(old);
    assert.equal(mix.pausa, 0);
    assert.deepEqual(unityVolumes({ ...mix, scale: 'unity' }), mix);
  }
});
