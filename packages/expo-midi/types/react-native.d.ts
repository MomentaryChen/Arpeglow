// Minimal stand-in for the parts of `react-native` used here (see types/expo.d.ts for why).
declare module 'react-native' {
  export const Platform: { OS: 'ios' | 'android' | 'web' | 'windows' | 'macos' | 'native' };
  export const AppState: {
    addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
  };
}
