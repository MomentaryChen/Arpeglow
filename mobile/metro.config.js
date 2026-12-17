// Metro in the pnpm-workspaces monorepo. pnpm-workspace.yaml sets nodeLinker: hoisted, so node_modules
// looks like npm workspaces. Expo's default config already watches the repo root and resolves hoisted
// packages, so @arpeglow/midi-core (TypeScript source) and the piano samples in web/public/samples/piano
// are picked up without extra settings.
//
// One React per bundle: the web app's react (19.3.1) and the version Expo pins for React Native
// (19.3.0) differ, and pnpm decides which one is hoisted to the root (currently 19.3.0; web's copy
// sits in web/node_modules, and web/vite.config.ts dedupes it). With
// `experiments.autolinkingModuleResolution` (app.json) Expo resolves react / react-native and the
// native modules "sticky" from this app, so hoisted packages such as react-native or Skia get
// mobile's react too. `pnpm --filter ./mobile check:single-react` verifies it on an exported bundle.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
