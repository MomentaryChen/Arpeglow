/**
 * The app's one audio context (react-native-audio-api, Web Audio API on iOS / Android).
 */
import { AudioContext } from 'react-native-audio-api';
import type { AudioContextLike } from './types';
import type { ChordAudioContext } from '../chords/playEngine';
import { loadPiano } from './pianoAssets';
import type { PianoSamples } from './samples';

let ctx: AudioContext | null = null;

export function audioContext(): AudioContext {
  ctx ??= new AudioContext();
  return ctx;
}

/** The context as the structural type the player uses */
export const playerContext = (): AudioContextLike => audioContext() as unknown as AudioContextLike;

/** Piano samples for the shared context; null if they could not be loaded (the player falls back to a synth) */
export async function pianoSamples(): Promise<PianoSamples | null> {
  try {
    return await loadPiano(audioContext() as unknown as Parameters<typeof loadPiano>[0]);
  } catch (e) {
    console.warn('piano samples failed to load', e);
    return null;
  }
}

/** The context for chord play-along (metronome + plucked strings); shared, never closed */
export const chordContext = (): ChordAudioContext => audioContext() as unknown as ChordAudioContext;
