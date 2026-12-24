# Mobile app version

The site and the mobile app have separate versions. They are released at different times, and Android's `versionCode` should only grow when the app itself is released.

## Site

- The version is `version` in the root `package.json`; changes are recorded in `CHANGELOG.md`.
- The Git tag is `vX.Y.Z`.
- This tag does **not** build an APK, and a site release does not change `mobile/package.json` or `mobile/app.json`.

## Mobile app

Two fields must hold the same `X.Y.Z`:

| File | Field |
|---|---|
| `mobile/package.json` | `version` |
| `mobile/app.json` | `expo.version` |

The version is now `0.1.0`. It stays at `0.x` while features are missing and the app is not ready for people to install. The first version meant for people to install is `1.0.0`.

To release an APK:

1. Set both fields to the new version. Its `versionCode` must be higher than the last release's.
2. Push the tag `mobile-vX.Y.Z` (for example `mobile-v0.2.0`). Do not use `v0.2.0`; that is a site tag.
3. The version in the tag must equal those two fields, or `.github/workflows/android-release.yml` fails.

The APK's version name is this `X.Y.Z`. Android's `versionCode` is `major × 10000 + minor × 100 + patch`, so minor and patch must be 99 or less: `0.1.0` → `100`, `0.2.0` → `200`, `1.0.0` → `10000`. For one application id, `versionCode` can only grow.

The file is `mobile-X.Y.Z-arm64.apk` (only arm64-v8a is built for now). It is attached to the `mobile-vX.Y.Z` GitHub Release, not to the site's `vX.Y.Z` release.

### What the GitHub Release looks like

- **Pre-release or not** follows from the version: `0.x` is published as a pre-release, `1.0.0` and later as a normal release. There is nothing to choose by hand.
- **It is never "Latest".** The workflow sets `make_latest: false`, so the repository's Latest release is always a site `vX.Y.Z`.
- **The notes** list the commits to `mobile/` and `packages/` since the previous `mobile-v*` tag, or the newest 50 when there is no earlier tag.

**Actions → Android release → Run workflow** builds the version in the manifests as an artifact and does not publish a Release. The run's summary shows the notes and the pre-release flag that a tag would get. The button appears once the workflow file is on `main`.

## Native module

`packages/expo-midi` is a library with its own `version`, tied to neither the site nor the app. Change it only when the module's API changes.
