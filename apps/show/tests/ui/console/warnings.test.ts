import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consoleWarnings } from '../../../../console/logic/warnings.ts';

test('setup reminders stay in settings, but a lost remote or an unplayable round needs attention during play', () => {
  const setup = consoleWarnings('empty', 'missing', '', false);
  assert.deepEqual(setup.map(i => i.target), ['entered', 'equipment']);
  assert.ok(setup.every(i => !i.duringPlay && i.level === 'warning'));
  const active = consoleWarnings('round-2', 'lost', '', false);
  assert.ok(active.every(i => i.duringPlay && i.level === 'urgent'));
  assert.match(active[0].label, /vàlid/);
  assert.notEqual(active[1].label, setup[1].label);
});

test('the offline rehearsal relay does not interrupt the show for an absent cloud link', () => {
  assert.equal(consoleWarnings('', '', 'cloud', true)[0].duringPlay, false);
  assert.equal(consoleWarnings('', '', 'cloud', false)[0].duringPlay, true);
  assert.equal(consoleWarnings('', '', 'offline', true)[0].level, 'urgent');
  assert.equal(consoleWarnings('', 'battery', '', false)[0].duringPlay, true);
  assert.deepEqual(consoleWarnings('', '', '', false), []);
});
