// apps/mac/fixtures/*.json: one AppView per mockup state (test-worlds.ts), and index.json, which mockup image each
// fixture draws and with what open. Swift's tests decode every one (plan §1.5). This test fails when a fixture is
// stale; `npm run fixtures -w @quina/mac` writes them again.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { APP_PROTOCOL_VERSION } from '@quina/protocol';
import { MOCKUPS, WORLDS } from './test-worlds.ts';
import { view } from './view.ts';

const DIR = path.resolve(import.meta.dirname, '../fixtures');
const UPDATE = process.env.QUINA_UPDATE_FIXTURES === '1';
const text = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

function expected(): Map<string, string> {
  const files = new Map<string, string>();
  for (const [name, world] of Object.entries(WORLDS)) files.set(`${name}.json`, text({ v: APP_PROTOCOL_VERSION, name, view: view(world()) }));
  files.set('index.json', text({ v: APP_PROTOCOL_VERSION, mockups: MOCKUPS }));
  return files;
}

test('the fixtures are the views of the mockup Worlds', () => {
  const files = expected();
  if (UPDATE) {
    fs.mkdirSync(DIR, { recursive: true });
    for (const f of fs.readdirSync(DIR)) if (f.endsWith('.json') && !files.has(f)) fs.rmSync(path.join(DIR, f));
    for (const [f, content] of files) fs.writeFileSync(path.join(DIR, f), content);
  }
  const onDisk = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();
  assert.deepEqual(onDisk, [...files.keys()].sort(), 'the fixtures folder holds exactly one file per World, plus index.json');
  for (const [f, content] of files) assert.equal(fs.readFileSync(path.join(DIR, f), 'utf8'), content, `${f} is stale: npm run fixtures -w @quina/mac`);
});

test('every mockup in the index names a fixture that exists', () => {
  for (const m of MOCKUPS) assert.ok(WORLDS[m.fixture], `${m.image} → ${m.fixture}`);
});
