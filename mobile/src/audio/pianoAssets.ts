/**
 * Loads the piano samples into a react-native-audio-api AudioContext.
 *
 * The files are the web app's (web/public/samples/piano, Salamander Grand Piano V3 by Alexander
 * Holm, CC BY 3.0 — see LICENSE.txt there); Metro bundles them as assets straight from that folder,
 * so there is one copy in the repo. decodeAudioData accepts the asset module id.
 */
import { sampleList, findOnset, type PianoSamples } from './samples';
import type { AudioBufferLike } from './types';

/* eslint-disable @typescript-eslint/no-require-imports */
const FILES: Record<string, number> = {
  'A0.mp3': require('../../../web/public/samples/piano/A0.mp3'),
  'C1.mp3': require('../../../web/public/samples/piano/C1.mp3'),
  'Ds1.mp3': require('../../../web/public/samples/piano/Ds1.mp3'),
  'Fs1.mp3': require('../../../web/public/samples/piano/Fs1.mp3'),
  'A1.mp3': require('../../../web/public/samples/piano/A1.mp3'),
  'C2.mp3': require('../../../web/public/samples/piano/C2.mp3'),
  'Ds2.mp3': require('../../../web/public/samples/piano/Ds2.mp3'),
  'Fs2.mp3': require('../../../web/public/samples/piano/Fs2.mp3'),
  'A2.mp3': require('../../../web/public/samples/piano/A2.mp3'),
  'C3.mp3': require('../../../web/public/samples/piano/C3.mp3'),
  'Ds3.mp3': require('../../../web/public/samples/piano/Ds3.mp3'),
  'Fs3.mp3': require('../../../web/public/samples/piano/Fs3.mp3'),
  'A3.mp3': require('../../../web/public/samples/piano/A3.mp3'),
  'C4.mp3': require('../../../web/public/samples/piano/C4.mp3'),
  'Ds4.mp3': require('../../../web/public/samples/piano/Ds4.mp3'),
  'Fs4.mp3': require('../../../web/public/samples/piano/Fs4.mp3'),
  'A4.mp3': require('../../../web/public/samples/piano/A4.mp3'),
  'C5.mp3': require('../../../web/public/samples/piano/C5.mp3'),
  'Ds5.mp3': require('../../../web/public/samples/piano/Ds5.mp3'),
  'Fs5.mp3': require('../../../web/public/samples/piano/Fs5.mp3'),
  'A5.mp3': require('../../../web/public/samples/piano/A5.mp3'),
  'C6.mp3': require('../../../web/public/samples/piano/C6.mp3'),
  'Ds6.mp3': require('../../../web/public/samples/piano/Ds6.mp3'),
  'Fs6.mp3': require('../../../web/public/samples/piano/Fs6.mp3'),
  'A6.mp3': require('../../../web/public/samples/piano/A6.mp3'),
  'C7.mp3': require('../../../web/public/samples/piano/C7.mp3'),
  'Ds7.mp3': require('../../../web/public/samples/piano/Ds7.mp3'),
  'Fs7.mp3': require('../../../web/public/samples/piano/Fs7.mp3'),
  'A7.mp3': require('../../../web/public/samples/piano/A7.mp3'),
  'C8.mp3': require('../../../web/public/samples/piano/C8.mp3'),
};

interface DecodingContext {
  decodeAudioData(input: number | string | ArrayBuffer): Promise<AudioBufferLike>;
}

let cache: Promise<PianoSamples> | null = null;

/** Decode all 30 samples once; on failure the cache is cleared so the next call retries */
export function loadPiano(ctx: DecodingContext): Promise<PianoSamples> {
  if (!cache) {
    const p = Promise.all(
      sampleList().map(async ({ pitch, file }) => {
        const buffer = await ctx.decodeAudioData(FILES[file]);
        return { pitch, buffer, offset: findOnset(buffer) };
      }),
    ).then((samples) => ({ samples }));
    p.catch(() => (cache = null));
    cache = p;
  }
  return cache;
}
