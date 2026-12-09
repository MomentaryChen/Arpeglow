import assert from 'node:assert/strict';
import test from 'node:test';
import { applyReleaseSigning, applyVersion, changelogSection, versionCodeOf } from './release-android.mjs';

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

test('changelogSection returns one release and nothing for a missing version', () => {
  const md = '## [Unreleased]\n\n- soon\n\n## [3.0.0] - 2026-12-08\n\nHello\n\n## [2.0.0] - 2026-12-01\n\nOlder\n';
  assert.equal(changelogSection(md, '3.0.0'), '## [3.0.0] - 2026-12-08\n\nHello\n');
  assert.equal(changelogSection(md, '9.9.9'), '');
});
