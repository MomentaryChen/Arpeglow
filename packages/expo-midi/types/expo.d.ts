// Minimal stand-in for the parts of the `expo` package this module uses, so the package can be
// type-checked inside the pnpm workspace without installing Expo / React Native (which would also land
// in the server's Docker build). tsconfig.json includes this folder; an app that
// imports @arpeglow/expo-midi resolves the real `expo` types.
declare module 'expo' {
  export class NativeModule<Events extends Record<string, (...args: any[]) => void> = Record<never, never>> {
    addListener<K extends keyof Events>(eventName: K, listener: Events[K]): { remove(): void };
  }
  export function requireOptionalNativeModule<T = any>(name: string): T | null;
}
