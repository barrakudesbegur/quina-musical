// Plan B on the console: reading a resume code, the command it sends, which code the device keeps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatResumeToken, type ResumeToken } from '@quina/protocol';
import { nextSavedCode, readResume, resumeCommand, resumeSummary } from '../../../../packages/rules/resume.ts';

const token: ResumeToken = {
  round: 3,
  kind: 'normal',
  shuffleSeed: 123456789,
  shuffleAttempts: 2,
  position: 17,
  lastSongId: 41,
  lineConfirmedFrom: 12,
  text: '',
};
token.text = formatResumeToken(token);

test('a code typed with spaces and lower case reads back to the same point', () => {
  const draft = readResume(` ${token.text.toLowerCase().replace(/-/g, ' - ')} `);
  assert.equal(draft.error, null);
  assert.equal(draft.text, token.text);
  assert.deepEqual(draft.point && resumeCommand(draft.point), {
    round: 3, kind: 'normal', shuffleSeed: 123456789, position: 17, lineConfirmedFrom: 12, lastSongId: 41, shuffleAttempts: 2, cardType: 'normal',
  });
});

test("a code carries the round's card type to resumeAt", () => {
  const text = formatResumeToken({ ...token, cardType: 'desgraciat' });
  assert.equal(resumeCommand(readResume(text).point!).cardType, 'desgraciat');
  assert.equal(resumeCommand(readResume(formatResumeToken({ ...token, kind: 'special' })).point!).cardType, 'especial', "no T part: the kind's default");
});

test("a code carries the round's card side to resumeAt (D178: its pool is the Queue's songs)", () => {
  const text = formatResumeToken({ ...token, side: 2 });
  assert.match(text, /-C2$/);
  assert.equal(resumeCommand(readResume(text).point!).side, 2);
  assert.equal(resumeCommand(readResume(token.text).point!).side, undefined, 'no C part: side 1, which the engine takes by default');
});

test('empty and malformed codes are told apart', () => {
  assert.equal(readResume('   ').error, 'empty');
  assert.equal(readResume('Q3N-NOPE').error, 'invalid');
});

test('the device keeps the latest code, and a snapshot without one changes nothing', () => {
  assert.equal(nextSavedCode(null, token), token.text);
  assert.equal(nextSavedCode('Q2N-0000000-5', null), 'Q2N-0000000-5');
  assert.equal(nextSavedCode('Q2N-0000000-5', undefined), 'Q2N-0000000-5');
});

test('between rounds the device keeps no code: the round it named is over (Q36)', () => {
  assert.equal(nextSavedCode('Q2N-0000000-5', null, true), null, 'a Break, an intro, after the night');
  assert.equal(nextSavedCode(null, token, true), token.text, 'a code the engine sends is kept');
  assert.equal(nextSavedCode('Q2N-0000000-5', null, false), 'Q2N-0000000-5', "a replacement laptop's doors: kept for it");
});

test('the preview counts songs from 1', () => {
  const point = readResume(token.text).point!;
  assert.deepEqual(resumeSummary(point), { round: 3, kind: 'normal', counted: 18, lastSongId: 41, lineFromSong: 13 });
  const fresh = readResume('Q1E-0000000--1').point!;
  assert.deepEqual(resumeSummary(fresh), { round: 1, kind: 'special', counted: 0, lastSongId: null, lineFromSong: null });
});

test('the private recovery line stays paired with its short code and keeps ranges out of activity', async () => {
  const { activityCommandFields, recoveryWithCards } = await import('@quina/protocol');
  const recovery = recoveryWithCards(token.text, '1-8', '1-8, 10');
  assert.equal(readResume(recovery).point?.recovery, recovery);
  assert.equal(readResume(recovery).text, token.text);
  assert.equal(nextSavedCode(null, { ...token, recovery }), recovery);
  assert.equal(nextSavedCode(recovery, null), recovery, 'a spare at the doors');
  assert.equal(nextSavedCode(recovery, token), token.text, 'a newer bare code replaces the entire previous pair');
  assert.equal(nextSavedCode(recovery, null, true), null, 'the break clears both');
  for (const bad of [token.text + '|1', token.text + '|0|1', token.text + '|1|99-999999', recovery + '|1']) {
    assert.equal(readResume(bad).error, 'invalid');
  }
  assert.equal(activityCommandFields({ cmd: 'resumeAt', recovery }).recovery, '(kept out)');
  assert.equal(activityCommandFields({ cmd: 'start', code: recovery }, new Set()).code, '(kept out)');
});

test('private detection metadata is bounded, validates its relationships and carries no activation', async () => {
  const { recoveryWithCards, readRecoveryCards } = await import('@quina/protocol');
  const seen = Array.from({ length: 5000 }, (_, i) => 2 * i + 1);
  const live = { edition: '26', enabled: false, seen, excluded: [3], inferred: [2] };
  const full = recoveryWithCards(token.text, '1', '1-2', { ...live });
  assert.ok(full.length < 2600);
  assert.deepEqual(readRecoveryCards(full)?.live, live);
  for (const meta of ['26?|1|3|2|', '26+|1|1|2|', '26+|1||3|', '26+|1||1|', '26+|0|||', '26+|1|||0', '26+|1|2|', '26+|~ab|||']) {
    assert.equal(readResume(token.text + '|1|1-2|' + meta).error, 'invalid');
  }
});
