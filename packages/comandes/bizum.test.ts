// The Bizum number rule, with comandes's own cases (@comandes/domain › test/bizum.test.ts at the pinned commit).
import assert from 'node:assert/strict';
import test from 'node:test';
import { BIZUM_REQUEST_TTL_MS, bizumPhone, bizumPhoneEnding, formatBizumPhone } from './bizum.ts';

test('a Spanish mobile, with or without its prefix, ignoring spaces and signs', () => {
  for (const typed of [
    '600000001',
    '600 00 00 01',
    '600-000-001',
    '(600) 000.001',
    '+34 600 000 001',
    '+34600000001',
    '0034 600000001',
    '34600000001',
    '  600000001  ',
  ]) {
    assert.equal(bizumPhone(typed), '+34600000001', typed);
  }
});

test('7s too, Redsys’s test number 700 000 000 among them', () => {
  assert.equal(bizumPhone('700000000'), '+34700000000');
  assert.equal(bizumPhone('700 000 000'), '+34700000000');
  assert.equal(bizumPhone('+34 700 000 002'), '+34700000002');
});

test('what can’t be a Spanish mobile is refused', () => {
  for (const typed of ['', '60000000', '6000000012', '910000000', '810000000', '+34 910 000 000', 'abc', '6x0000000']) {
    assert.equal(bizumPhone(typed), undefined, typed);
  }
});

test('a number from abroad, typed with its country code', () => {
  assert.equal(bizumPhone('+44 7700 900123'), '+447700900123');
  assert.equal(bizumPhone('0033 6 00 00 00 01'), '+33600000001');
  assert.equal(bizumPhone('+1 2'), undefined);
  assert.equal(bizumPhone('+0 600000001'), undefined);
  assert.equal(bizumPhone('+1234567890123456'), undefined);
});

test('a Spanish number shows in its usual groups, the rest as they are; the ending is the last three digits', () => {
  assert.equal(formatBizumPhone('+34600000001'), '600 00 00 01');
  assert.equal(formatBizumPhone('+447700900123'), '+447700900123');
  assert.equal(bizumPhoneEnding('+34600000001'), '001');
});

test('Bizum waits four minutes', () => {
  assert.equal(BIZUM_REQUEST_TTL_MS, 240_000);
});
