import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPOTIFY_RECOVERING } from '@quina/protocol';
import { RecoveryNotice } from '../../../../console/logic/spotify-notice.ts';

test('a lost Spotify receiver is news once, outside play, and again only after it has been ready', () => {
  const notice = new RecoveryNotice();
  const view = (eligible: boolean, problem = SPOTIFY_RECOVERING, ready = false) => ({ eligible, problem, ready });
  assert.equal(notice.due(view(false)), false, 'nobody can use Spotify in play');
  assert.equal(notice.due(view(true)), true);
  assert.equal(notice.due(view(true)), false);
  assert.equal(notice.due(view(false)), false);
  assert.equal(notice.due(null), false, 'the console’s own line dropped');
  assert.equal(notice.due(view(true)), false, 'the same loss in the next Break');
  assert.equal(notice.due(view(true, '', true)), false, 'ready again says nothing');
  assert.equal(notice.due(view(true, 'Cal un compte Spotify Premium.')), false, 'a fault has its own toast');
  assert.equal(notice.due(view(true)), true);
});
