// sparkle-key.ts (D379): the release workflow's check that its EdDSA private key is the pair of the apps' public key.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { publicKeyOf } from './sparkle-key.ts';

const SCRIPT = path.join(import.meta.dirname, 'sparkle-key.ts');

/** A key pair as generate_keys makes it: the private key `-x` exports (the seed, base64), the public one `-p` prints. */
function pair(): { privateKey: string; publicKey: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const b64 = (s: string | undefined) => Buffer.from(s ?? '', 'base64url').toString('base64');
  return { privateKey: b64(privateKey.export({ format: 'jwk' }).d), publicKey: b64(publicKey.export({ format: 'jwk' }).x) };
}

test('the public half of a generate_keys private key (its 32-byte seed)', () => {
  const p = pair();
  assert.equal(publicKeyOf(p.privateKey), p.publicKey);
  assert.equal(publicKeyOf(`${p.privateKey}\n`), p.publicKey, 'a trailing newline is fine');
  // RFC 8032's first test vector.
  const seed = Buffer.from('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60', 'hex').toString('base64');
  assert.equal(Buffer.from(publicKeyOf(seed), 'base64').toString('hex'), 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');
  assert.throws(() => publicKeyOf(Buffer.alloc(64).toString('base64')), /64 bytes, not the 32-byte seed/);
});

test('--check: the private key on stdin against the public key file; a stranger refused, and never printed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-sparkle-key-'));
  try {
    const p = pair();
    const file = path.join(dir, 'sparkle-public-key.txt');
    fs.writeFileSync(file, `${p.publicKey}\n`);
    const run = (input: string) => spawnSync(process.execPath, [SCRIPT, '--check', file], { input, encoding: 'utf8' });
    const ok = run(p.privateKey);
    assert.equal(ok.status, 0, ok.stderr);
    const other = pair();
    const bad = run(other.privateKey);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /the apps would refuse this update/);
    assert.doesNotMatch(bad.stdout + bad.stderr, new RegExp(other.privateKey.replace(/[+/=]/g, '\\$&')), 'the private key never in the output');
    assert.equal(spawnSync(process.execPath, [SCRIPT], { input: '', encoding: 'utf8' }).status, 1, 'usage');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
