// «Anunci» on the console (the user, 5 Dec 2026: "make a anouncement button, that plays the chime and enters parlem
// mode ... think what is the best way to put that in the console"): logic/announce.ts, its place in the thumb cluster
// (logic/cluster-layout.ts, console.css's grid) and its words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SHOW_SCENES, type ShowState } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { DEFAULT_CHIME_MS, announceSends, announceView } from '../../../../console/logic/announce.ts';
import { clusterLayout, showsTalk } from '../../../../console/logic/cluster-layout.ts';
import { canSend, controlsModel } from '../../../../console/logic/scene.ts';
import { ACTIONS } from '../../../../console/actions.ts';
import { CONSOLE_COMMANDS } from '../../../../console/config.ts';
import { S, commandText } from '../../../../console/strings.ts';
import { CONCEPTS } from '../../../../../packages/ui/concepts.ts';

const NOW = 1_800_000_000_000;
const state = (name: string): ShowState => FIXTURES[name]!(NOW).state;
const can = (name: string) => {
  const s = state(name);
  return canSend('announce', { state: s, flow: flowOf(s), online: true });
};

test('it acts exactly where Parlem\'s tap does, and in Pausa; never offline', () => {
  for (const name of ['play', 'hold', 'stay', 'check', 'celebration', 'interval', 'before', 'beforeMusic', 'after', 'afterMusic', 'pause', 'intervalPausa']) {
    const s = state(name);
    const flow = flowOf(s);
    const parlem = controlsModel({ state: s, flow, online: true }).hold.enabled;
    assert.equal(can(name), parlem || flow.pause !== null, name);
  }
  assert.equal(can('pause'), true, 'in Pausa: the chime (Parlem is on, D128)');
  assert.equal(can('roundStart'), false, "a round's intro: no Parlem, no «Anunci»");
  assert.equal(can('shuffle'), false, 'nor its Shuffle');
  const s = state('play');
  assert.equal(canSend('announce', { state: s, flow: flowOf(s), online: false }), false);
});

test('a tap sends only when it can, and not while the chime rings; ringing lights it for the chime\'s length', () => {
  const idle = announceView({ canAnnounce: true, lockedBy: null, chime: null });
  assert.deepEqual(idle, { enabled: true, lockedBy: null, ringing: false, swingMs: DEFAULT_CHIME_MS });
  assert.equal(announceSends(idle), true);
  const ringing = announceView({ canAnnounce: true, lockedBy: null, chime: state('announce').chime ?? null });
  assert.deepEqual([ringing.ringing, ringing.swingMs, ringing.enabled, announceSends(ringing)], [true, 6000, true, false]);
  // Just pressed: the runtime hasn't said the chime's length yet.
  assert.equal(announceView({ canAnnounce: true, lockedBy: null, chime: { sinceMs: NOW, durationMs: null } }).swingMs, DEFAULT_CHIME_MS);
  // Locked as Parlem is (D234's hold elsewhere, Q33's pad): disabled, by the same console.
  const locked = announceView({ canAnnounce: true, lockedBy: 'Tauleta', chime: null });
  assert.deepEqual([locked.enabled, locked.lockedBy, announceSends(locked)], [false, 'Tauleta', false]);
  assert.equal(announceSends(announceView({ canAnnounce: false, lockedBy: null, chime: null })), false);
});

test('it sits right before Parlem wherever Parlem shows: the cluster\'s grid has its narrow place in each such shape', () => {
  const css = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../console/console.css'), 'utf8');
  /** Every grid-template-areas the rule `selector` gets (the tablet's, and a phone's in a media query), as rows. */
  const grids = (selector: string) =>
    [...css.matchAll(new RegExp(`^\\s*${selector.replace(/[.[\]'()]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`, 'gm'))]
      .map((m) => m[1]!.match(/grid-template-areas:([^;]*);/)?.[1])
      .filter((g): g is string => g !== undefined)
      .map((g) => [...g.matchAll(/'([^']+)'/g)].map((r) => r[1]!.split(' ')));
  const rowOf = (rows: string[][], area: string) => rows.find((r) => r.includes(area));
  for (const [selector, count] of [['.thumb-cluster', 1], ['.thumb-cluster[data-top]', 1], [".thumb-cluster[data-layout='doors']", 1], [".thumb-cluster[data-layout='break']", 2], [".thumb-cluster[data-layout='end']", 1]] as const) {
    const all = grids(selector);
    assert.equal(all.length, count, `${selector}: its grids (the break's phone one too)`);
    for (const rows of all) {
      const row = rowOf(rows, 'talk');
      assert.ok(row, `${selector}: Parlem's row`);
      assert.equal(row.length, 12);
      assert.equal(row.filter((a) => a === 'announce').length, 2, `${selector}: «Anunci» a sixth of the row`);
      assert.equal(row.lastIndexOf('announce') + 1, row.indexOf('talk'), `${selector}: right before Parlem`);
    }
  }
  // Where Parlem doesn't show (a round's intro), no «Anunci» (ThumbCluster shows it with Parlem).
  for (const scene of SHOW_SCENES) for (const introduced of [false, true]) {
    const layout = clusterLayout(scene, false, null, introduced);
    assert.equal(showsTalk(layout), !(scene === 'roundStart' && introduced), `${scene} introduced=${introduced}`);
  }
});

test('its look and words: Parlem\'s colour, soft, the bell over «Anunci»; the command named in toasts', () => {
  assert.deepEqual([ACTIONS.announce.color, ACTIONS.announce.variant, ACTIONS.announce.icon, ACTIONS.announce.iconPlacement], [CONCEPTS.hold.color, 'soft', 'bell', 'top']);
  assert.equal(CONCEPTS.announce.color, CONCEPTS.hold.color);
  assert.equal(S.cluster.announce, 'Anunci');
  assert.ok(CONSOLE_COMMANDS.includes('announce'));
  assert.equal(commandText('announce'), 'Anunci');
  assert.equal(S.volumes.keys.chime.label, 'Campaneta');
  assert.equal(S.soundTest.plays.chime, "La campaneta de l'Anunci");
});
