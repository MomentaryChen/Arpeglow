// Expo config plugin for @arpeglow/expo-midi. Plain CommonJS (nothing builds it).
//
//   "plugins": [["@arpeglow/expo-midi", { "bluetoothAlwaysPermission": "…" }]]
//
// iOS: adds NSBluetoothAlwaysUsageDescription, which Apple's Bluetooth MIDI pairing screen
// (showBluetoothPairing) needs — without it iOS terminates the app when the screen opens.
// Pass `bluetoothAlwaysPermission: false` to leave Info.plist alone (no Bluetooth MIDI).
// Android: nothing to do; the module's own manifest declares android.software.midi (not required).
const { createRunOncePlugin, withInfoPlist } = require('expo/config-plugins');

const pkg = require('./package.json');

const DEFAULT_BLUETOOTH = 'Allow $(PRODUCT_NAME) to connect to Bluetooth MIDI instruments such as pianos and keyboards.';

function withExpoMidi(config, props = {}) {
  const text = props.bluetoothAlwaysPermission === undefined ? DEFAULT_BLUETOOTH : props.bluetoothAlwaysPermission;
  if (text === false) return config;
  return withInfoPlist(config, (c) => {
    // keep a description the app already set
    if (!c.modResults.NSBluetoothAlwaysUsageDescription) c.modResults.NSBluetoothAlwaysUsageDescription = text;
    return c;
  });
}

module.exports = createRunOncePlugin(withExpoMidi, pkg.name, pkg.version);
