# Facts checked 2026-12-23

| Fact | Source |
|---|---|
| Web MIDI: not supported in iOS/iPadOS Safari up to 27.3, nor in desktop Safari. Supported in Chrome for Android 159 and Samsung Internet. | caniuse `midi.json` |
| Firefox for Android 162: caniuse lists no Web MIDI. | caniuse `midi.json` |
| Fullscreen API on iPad: partial. The browser shows an overlay button that cannot be disabled. Not available on iPhone. | caniuse `fullscreen.json`, note 5 |
| Screen Wake Lock: iOS/iPadOS Safari from 18.4. | MDN browser-compat-data `WakeLock.json` |
| `ScreenOrientation.lock()`: Chrome for Android 38+. iOS value is a mirror of desktop Safari, not resolved here, so the design never depends on it. | MDN browser-compat-data `ScreenOrientation.json` |
| In this repo only chord play uses a wake lock (`ChordPlayPage.tsx:1145`); piano practice does not. | grep |

Consequence: practice must fill the page with plain CSS. Native full screen is an extra, never a requirement.
On iPad the only scored input is the microphone, and with the microphone the timed test is disabled today.
