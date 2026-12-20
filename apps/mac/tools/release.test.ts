// The release workflow (D379, .github/workflows/mac-release.yml) and the dmg it builds (dmg/settings.py): read as text,
// since it runs only on GitHub with the mac-release environment's secrets.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SPARKLE_FEED_URL, SPARKLE_VERSION } from './bundle.ts';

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

test('Apple’s secrets reach only the keychain step, Sparkle’s key only the appcast step; the keychain is deleted whatever happened', () => {
  const steps = workflow.split(/\n {6}- /);
  const withSecrets = steps.filter((s) => s.includes('secrets.'));
  assert.equal(withSecrets.length, 2);
  const [keychain, appcast] = withSecrets;
  assert.match(keychain ?? '', /^name: The certificate and the notary key, in a temporary keychain/);
  for (const s of ['APPLE_TEAM_ID', 'MACOS_CERTIFICATE_P12_BASE64', 'MACOS_CERTIFICATE_PASSWORD', 'APP_STORE_CONNECT_KEY_ID', 'APP_STORE_CONNECT_ISSUER_ID', 'APP_STORE_CONNECT_API_KEY_P8_BASE64']) {
    assert.match(keychain ?? '', new RegExp(`${s}: \\$\\{\\{ secrets\\.${s} \\}\\}`), s);
  }
  assert.doesNotMatch(keychain ?? '', /SPARKLE/);
  // D379: the EdDSA private key, from the mac-release environment, on stdin only (never in a file, never echoed).
  assert.match(appcast ?? '', /^name: Sparkle's appcast, signed with the EdDSA key\n {8}env:\n {10}SPARKLE_EDDSA_PRIVATE_KEY: \$\{\{ secrets\.SPARKLE_EDDSA_PRIVATE_KEY \}\}\n {8}run:/);
  assert.deepEqual([...(appcast ?? '').matchAll(/secrets\.(\w+)/g)].map((m) => m[1]), ['SPARKLE_EDDSA_PRIVATE_KEY']);
  const uses = (appcast ?? '').split('\n').filter((l) => l.includes('$SPARKLE_EDDSA_PRIVATE_KEY'));
  assert.equal(uses.length, 2);
  for (const l of uses) assert.match(l, /^\s+printf '%s' "\$SPARKLE_EDDSA_PRIVATE_KEY" \| /, `${l.trim()}: piped, nothing else`);
  assert.match(appcast ?? '', /\| apps\/mac\/\.build\/artifacts\/sparkle\/Sparkle\/bin\/generate_appcast --ed-key-file - \\/);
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
    'node apps/mac/tools/sparkle-key.ts --check apps/mac/Resources/sparkle-public-key.txt',
    'cp "$WORK/QuinaMusical.dmg" "$WORK/appcast/QuinaMusical.dmg"',
    'generate_appcast --ed-key-file -',
    'gh release create "$GITHUB_REF_NAME" "$WORK/QuinaMusical.dmg" "$WORK/appcast/appcast.xml" --verify-tag --prerelease --latest=false',
  ];
  let at = -1;
  for (const line of order) {
    const i = workflow.indexOf(line);
    assert.ok(i > at, `${line} (after the one before)`);
    at = i;
  }
  // The repository's releases are immutable: both files go up in the one create (gh uploads them before it publishes),
  // and nothing is ever uploaded to or edited on a published release.
  assert.equal((workflow.match(/^ +gh release /gm) ?? []).length, 1);
  assert.doesNotMatch(workflow, /mac-latest|--clobber|gh release (upload|edit)/);
});

test('the appcast (D379): on the versioned release, the apps’ feed through the cloud’s redirect, its enclosure that release’s dmg, the release’s notes', () => {
  // The feed every app reads is the cloud's /mac/appcast.xml, which redirects to the file this workflow puts on
  // mac-v<package.json's version> (apps/cloud/src/domain/mac-release.ts; apps/cloud/test/node/mac-release.test.ts).
  assert.equal(SPARKLE_FEED_URL, 'https://quina.barrakudesbegur.org/mac/appcast.xml');
  // generate_appcast's download URL prefix is this release's download folder, so the enclosure is its dmg.
  assert.match(workflow, /dmg_url="\$GITHUB_SERVER_URL\/\$GITHUB_REPOSITORY\/releases\/download\/\$GITHUB_REF_NAME\/QuinaMusical\.dmg"/);
  assert.match(workflow, /--download-url-prefix "\$\{dmg_url%QuinaMusical\.dmg\}" --embed-release-notes "\$WORK\/appcast"/);
  assert.match(workflow, /grep -F "url=\\"\$dmg_url\\"" "\$WORK\/appcast\/appcast\.xml"/);
  assert.match(workflow, /grep -F "<sparkle:version>\$VERSION<\/sparkle:version>"/);
  // R4's release notes for the release; the update window gets only their version line (the user's (b)).
  assert.match(workflow, /echo "NOTES=Quina Musical \$version per a Mac \(\$\{GITHUB_SHA::8\}\)\. Obre QuinaMusical\.dmg i arrossega l'app a Aplicacions\."/);
  assert.match(workflow, /echo "UPDATE_NOTES=Quina Musical \$version per a Mac \(\$\{GITHUB_SHA::8\}\)\."\n/);
  assert.match(workflow, /printf '%s\\n' "\$UPDATE_NOTES" > "\$WORK\/appcast\/QuinaMusical\.txt"/);
  assert.equal((workflow.match(/--title "🤖 Quina Musical \$VERSION \(Mac\)" --notes "🤖 \$NOTES"/g) ?? []).length, 1);
  // generate_appcast is the pinned Sparkle's own (SwiftPM's artifact of Package.swift's exact version).
  assert.match(fs.readFileSync(path.join(MAC, 'Package.swift'), 'utf8'), new RegExp(`exact: "${SPARKLE_VERSION.replace(/\./g, '\\.')}"`));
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
