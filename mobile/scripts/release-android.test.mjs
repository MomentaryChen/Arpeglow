import assert from 'node:assert/strict';
import test from 'node:test';
import { applyReleaseSigning, applyVersion, assertSameMobileVersion, isPrerelease, mobileTagVersion, releaseNotes, versionCodeOf } from './release-android.mjs';

const GRADLE = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
`;

test('versionCode packs semver without collisions below 100', () => {
  assert.equal(versionCodeOf('0.1.0'), 100);
  assert.equal(versionCodeOf('3.0.0'), 30000);
  assert.equal(versionCodeOf('3.1.2'), 30102);
  assert.ok(versionCodeOf('3.0.1') > versionCodeOf('3.0.0'));
  assert.throws(() => versionCodeOf('3.0'), /X\.Y\.Z/);
  assert.throws(() => versionCodeOf('1.100.0'), /<= 99/);
});

test('applyVersion sets the manifest version and Android versionCode', () => {
  const next = applyVersion({ expo: { name: 'App', android: { package: 'com.example' } } }, '3.0.0');
  assert.equal(next.expo.name, 'App');
  assert.equal(next.expo.version, '3.0.0');
  assert.equal(next.expo.android.package, 'com.example');
  assert.equal(next.expo.android.versionCode, 30000);
});

test('applyReleaseSigning points release at the upload key and leaves debug alone', () => {
  const signed = applyReleaseSigning(GRADLE);
  assert.match(signed, /UPLOAD_STORE_FILE/);
  assert.match(signed, /signingConfig signingConfigs\.debug/);
  assert.match(signed, /signingConfig signingConfigs\.release/);
  assert.equal(signed.match(/signingConfig signingConfigs\.debug/g).length, 1);
  assert.equal(applyReleaseSigning(signed), signed);
});

test('mobile tags stay off the site tag namespace', () => {
  assert.equal(mobileTagVersion('mobile-v0.2.0'), '0.2.0');
  assert.throws(() => mobileTagVersion('v0.2.0'), /mobile-vX\.Y\.Z/);
  assert.throws(() => mobileTagVersion('mobile-v1.2'), /mobile-vX\.Y\.Z/);
});

test('package.json and app.json must carry the same mobile version', () => {
  assert.equal(assertSameMobileVersion('0.1.0', '0.1.0'), '0.1.0');
  assert.throws(() => assertSameMobileVersion('0.1.0', '3.0.0'), /same/);
});

test('0.x is a pre-release, 1.0.0 and later are not', () => {
  assert.equal(isPrerelease('0.1.0'), true);
  assert.equal(isPrerelease('0.99.99'), true);
  assert.equal(isPrerelease('1.0.0'), false);
  assert.equal(isPrerelease('2.3.4'), false);
  assert.throws(() => isPrerelease('1.0'), /X\.Y\.Z/);
});

test('release notes list the changes and mark 0.x', () => {
  const notes = releaseNotes({ version: '0.2.0', previousTag: 'mobile-v0.1.0', subjects: ['feat: b', 'refactor: use @arpeglow/midi-core'] });
  assert.match(notes, /pre-release/);
  assert.match(notes, /## Changes since mobile-v0\.1\.0\n\n- feat: b\n/);
  assert.doesNotMatch(notes, /@arpeglow/);
});

test('release notes without a previous tag are capped', () => {
  const subjects = Array.from({ length: 53 }, (_, i) => `fix: ${i}`);
  const notes = releaseNotes({ version: '1.0.0', previousTag: null, subjects });
  assert.doesNotMatch(notes, /pre-release|since/);
  assert.match(notes, /- fix: 49\n- … and 3 earlier changes\n$/);
});
