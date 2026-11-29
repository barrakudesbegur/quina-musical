// The relay keeps the show page's latest `drum` snapshot for a page that connects later (relay/drum-snapshot.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { LatestDrum } from '../relay/drum-snapshot.ts';

test("a late page hears the latest snapshot; it goes with the page that sent it", () => {
  const drum = new LatestDrum<string>();
  assert.equal(drum.current(), null);
  drum.sent('show-1', '{"a":1}');
  drum.sent('show-1', '{"a":2}');
  assert.equal(drum.current(), '{"a":2}');
  drum.sent('show-2', '{"b":1}');
  drum.left('show-1');
  assert.equal(drum.current(), '{"b":1}', 'another page leaving changes nothing');
  drum.left('show-2');
  assert.equal(drum.current(), null);
});
