// The release workflow (D379, .github/workflows/mac-release.yml) and the dmg it builds (dmg/settings.py): read as text,
// since it runs only on GitHub with the mac-release environment's secrets.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const MAC = path.resolve(import.meta.dirname, '..');
const REPO = path.resolve(MAC, '../..');
const workflow = fs.readFileSync(path.join(REPO, '.github/workflows/mac-release.yml'), 'utf8');

test('a mac-v tag, the mac-release environment, an arm64 macOS runner; every action pinned by its commit', () => {
  assert.match(workflow, /on:\n {2}push:\n {4}tags: \['mac-v\*'\]\n/);
  assert.match(workflow, /environment: mac-release\n/);
  assert.match(workflow, /runs-on: macos-26\n/);
  const uses = [...workflow.matchAll(/uses: (\S+)/g)].map((m) => m[1] ?? '');
  assert.ok(uses.length >= 2);
  for (const u of uses) assert.match(u, /^[\w-]+\/[\w-]+@[0-9a-f]{40}$/, `${u} is pinned by its commit`);
});

test('the secrets reach only the keychain step, and the keychain is deleted whatever happened', () => {
  const steps = workflow.split(/\n {6}- /);
  const withSecrets = steps.filter((s) => s.includes('secrets.'));
  assert.equal(withSecrets.length, 1);
  assert.match(withSecrets[0] ?? '', /^name: The certificate and the notary key, in a temporary keychain/);
  for (const s of ['APPLE_TEAM_ID', 'MACOS_CERTIFICATE_P12_BASE64', 'MACOS_CERTIFICATE_PASSWORD', 'APP_STORE_CONNECT_KEY_ID', 'APP_STORE_CONNECT_ISSUER_ID', 'APP_STORE_CONNECT_API_KEY_P8_BASE64']) {
    assert.match(withSecrets[0] ?? '', new RegExp(`${s}: \\$\\{\\{ secrets\\.${s} \\}\\}`), s);
  }
  // No team id or certificate name in the file: next year's team is a change of secrets.
  assert.doesNotMatch(workflow, /Developer ID Application: [A-Z]|\([A-Z0-9]{10}\)/);
  const last = steps.at(-1) ?? '';
  assert.match(last, /^name: Delete the temporary keychain\n {8}if: always\(\)\n/);
  assert.match(last, /security delete-keychain "\$RUNNER_TEMP\/quina-signing\.keychain-db"/);
});

test('in order: build --release, smoke, notarize + staple the app, the dmg signed + notarized + stapled, Gatekeeper, the releases', () => {
  const order = [
    'npm ci',
    'node apps/mac/tools/build.ts --release --identity "$IDENTITY" --dest "$WORK"',
    'node apps/mac/tools/smoke.ts --app "$WORK/Quina Musical.app"',
    'apps/mac/tools/notarize.sh "$WORK/QuinaMusical-app.zip"',
    'xcrun stapler staple "$WORK/Quina Musical.app"',
    'dmgbuild" -s apps/mac/dmg/settings.py -D app="$WORK/Quina Musical.app" "Quina Musical" "$WORK/QuinaMusical.dmg"',
    'codesign --force --sign "$IDENTITY" --timestamp "$WORK/QuinaMusical.dmg"',
    'apps/mac/tools/notarize.sh "$WORK/QuinaMusical.dmg"',
    'xcrun stapler staple "$WORK/QuinaMusical.dmg"',
    'spctl -a -vv -t exec "$WORK/Quina Musical.app"',
    'spctl -a -vv -t open --context context:primary-signature "$WORK/QuinaMusical.dmg"',
    'gh release create "$GITHUB_REF_NAME" "$WORK/QuinaMusical.dmg" --verify-tag --prerelease --latest=false',
    'gh release upload mac-latest "$WORK/QuinaMusical.dmg" --clobber',
  ];
  let at = -1;
  for (const line of order) {
    const i = workflow.indexOf(line);
    assert.ok(i > at, `${line} (after the one before)`);
    at = i;
  }
  assert.match(workflow, /gh release create mac-latest --target "\$GITHUB_SHA" --prerelease --latest=false/);
});

test('the dmg: the app and an Applications link over a plain background with its arrow, at 1x and 2x; the disk icon badged', () => {
  const settings = fs.readFileSync(path.join(MAC, 'dmg/settings.py'), 'utf8');
  // The app's icon on macOS's removable-disk icon (D386), drawn with PyObjC's Quartz, which the workflow installs.
  assert.match(settings, /^badge_icon = os\.path\.join\(app, "Contents", "Resources", info\["CFBundleIconFile"\]\)$/m);
  assert.doesNotMatch(settings, /^icon = /m, 'badge_icon only: dmgbuild uses a plain icon instead when both are set');
  assert.match(workflow, /pip" install --quiet dmgbuild==1\.6\.7 ds_store==1\.3\.3 mac_alias==2\.2\.3 \\\n\s+pyobjc-core==13\.0 pyobjc-framework-Cocoa==13\.0 pyobjc-framework-Quartz==13\.0\n/);
  assert.match(settings, /symlinks = \{"Applications": "\/Applications"\}/);
  assert.match(settings, /icon_locations = \{app_name: \(180, 190\), "Applications": \(460, 190\)\}/);
  assert.match(settings, /window_rect = \(\(\d+, \d+\), \(640, 400\)\)/);
  const size = (f: string) => {
    const png = fs.readFileSync(path.join(MAC, 'dmg', f));
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };
  assert.deepEqual(size('background.png'), [640, 400]);
  assert.deepEqual(size('background@2x.png'), [1280, 800]);
});
