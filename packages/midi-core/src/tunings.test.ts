import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { GUITAR, UKULELE } from './instrument.ts';
import {
  analyzeTunerFrame,
  centsFrom,
  midiToHz,
  nearestNote,
  nearestString,
  stringNumber,
  TUNINGS,
  TunerSmoother,
  tuneVerdict,
  tuningById,
} from './tunings.ts';

/** 撥弦：有泛音、會漸弱、帶一點雜音。seed 固定，結果可重現 */
function pluck(hz: number, rate: number, n: number, harmonics: number[], noise = 0.01, decayPerSec = 3): Float32Array {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const [k, g] of harmonics.entries()) s += g * Math.sin((2 * Math.PI * hz * (k + 1) * i) / rate + 0.7 * k);
    out[i] = 0.1 * s * Math.exp((-decayPerSec * i) / rate) + noise * rnd();
  }
  return out;
}

const GUITAR_HARMONICS = [0.5, 1, 0.8, 0.5, 0.4, 0.3, 0.2];
/** 手機麥克風收低音弦：基頻很弱，主要是泛音 */
const WEAK_FUNDAMENTAL = [0.1, 1, 0.6, 0.3];

describe('tunings data', () => {
  test('guitar and ukulele come from instrument.ts', () => {
    assert.deepEqual(tuningById('guitar-standard')!.strings, GUITAR.open);
    assert.deepEqual(tuningById('ukulele-standard')!.strings, UKULELE.open);
    // E2 A2 D3 G3 B3 E4
    assert.deepEqual([...GUITAR.open], [40, 45, 50, 55, 59, 64]);
  });

  test('low-G ukulele has G3 on string 4', () => {
    assert.deepEqual([...tuningById('ukulele-low-g')!.strings], [55, 60, 64, 69]);
  });

  test('chromatic has no strings; ids are unique', () => {
    assert.equal(tuningById('chromatic')!.strings.length, 0);
    assert.equal(new Set(TUNINGS.map((t) => t.id)).size, TUNINGS.length);
  });

  test('unknown or missing ids give null', () => {
    assert.equal(tuningById('banjo'), null);
    assert.equal(tuningById(null), null);
  });

  test('string numbers count from the thinnest string', () => {
    const g = tuningById('guitar-standard')!;
    assert.equal(stringNumber(g, 0), 6); // E2
    assert.equal(stringNumber(g, 5), 1); // E4
  });
});

describe('cents and nearest string', () => {
  test('midiToHz / centsFrom', () => {
    assert.ok(Math.abs(midiToHz(69) - 440) < 1e-9);
    assert.ok(Math.abs(midiToHz(40) - 82.4069) < 1e-3);
    assert.ok(Math.abs(centsFrom(midiToHz(40) * 2 ** (12 / 1200), 40) - 12) < 1e-9);
    assert.ok(Math.abs(centsFrom(midiToHz(40) * 2 ** (-30 / 1200), 40) + 30) < 1e-9);
  });

  test('nearestNote keeps fractional cents', () => {
    const r = nearestNote(440 * 2 ** (-12.5 / 1200));
    assert.equal(r.pitch, 69);
    assert.ok(Math.abs(r.cents + 12.5) < 1e-9);
  });

  test('picks the closest string even when far out of tune', () => {
    const g = GUITAR.open;
    assert.equal(nearestString(midiToHz(40), g), 0);
    assert.equal(nearestString(midiToHz(41.4), g), 0); // E2 +140 cents is still nearer E2 than A2
    assert.equal(nearestString(midiToHz(58), g), 4); // A#3 → B string
    assert.equal(nearestString(midiToHz(80), g), 5);
    assert.equal(nearestString(440, []), -1);
  });

  test('re-entrant ukulele: G4 is string 4, not near C4', () => {
    assert.equal(nearestString(midiToHz(67), UKULELE.open), 0);
    assert.equal(nearestString(midiToHz(61), UKULELE.open), 1);
  });

  test('verdict: ±5 cents is in tune', () => {
    assert.equal(tuneVerdict(0), 'in');
    assert.equal(tuneVerdict(5), 'in');
    assert.equal(tuneVerdict(-5), 'in');
    assert.equal(tuneVerdict(-5.1), 'low');
    assert.equal(tuneVerdict(12), 'high');
  });
});

describe('analyzeTunerFrame', () => {
  for (const rate of [44100, 48000]) {
    test(`low E2 at ${rate} Hz is within 2 cents and never an octave off`, () => {
      for (const harmonics of [GUITAR_HARMONICS, WEAK_FUNDAMENTAL]) {
        for (let c = -40; c <= 40; c += 4) {
          const hz = midiToHz(40) * 2 ** (c / 1200);
          const f = analyzeTunerFrame(pluck(hz, rate, 4096, harmonics), rate);
          assert.ok(f.hz != null, `no pitch at ${c} cents`);
          assert.ok(Math.abs(centsFrom(f.hz, 40) - c) < 2, `E2 ${c} cents read as ${centsFrom(f.hz, 40).toFixed(2)}`);
        }
      }
    });
  }

  test('every guitar and ukulele string reads within 2 cents', () => {
    for (const t of TUNINGS) {
      for (const pitch of t.strings) {
        const hz = midiToHz(pitch) * 2 ** (-17 / 1200);
        const f = analyzeTunerFrame(pluck(hz, 48000, 4096, GUITAR_HARMONICS), 48000);
        assert.ok(f.hz != null);
        assert.ok(Math.abs(centsFrom(f.hz, pitch) + 17) < 2, `${t.id} ${pitch}: ${centsFrom(f.hz, pitch)}`);
        assert.equal(nearestString(f.hz, t.strings), t.strings.indexOf(pitch));
      }
    }
  });

  test('silence and quiet noise give no pitch', () => {
    const quiet = pluck(110, 48000, 4096, [1], 0, 0).map((x) => x * 0.01);
    assert.equal(analyzeTunerFrame(new Float32Array(4096), 48000).hz, null);
    assert.equal(analyzeTunerFrame(quiet, 48000).hz, null);
    let seed = 3;
    const noise = new Float32Array(4096).map(() => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 0.3);
    assert.equal(analyzeTunerFrame(noise, 48000).hz, null);
  });
});

describe('TunerSmoother', () => {
  test('a single stray frame (octave slip) never reaches the reading', () => {
    const s = new TunerSmoother();
    let t = 0;
    for (const hz of [110, 110.2]) s.push({ hz, rms: 0.05 }, (t += 40));
    const stray = s.push({ hz: 220, rms: 0.05 }, (t += 40));
    assert.ok(stray.hz != null && Math.abs(stray.hz - 110.1) < 0.2, String(stray.hz));
    for (const hz of [109.9, 110.1]) s.push({ hz, rms: 0.05 }, (t += 40));
    const r = s.reading();
    assert.ok(r.hz != null && Math.abs(r.hz - 110.05) < 0.2, String(r.hz));
  });

  test('median of the window smooths small jitter', () => {
    const s = new TunerSmoother();
    let t = 0;
    for (const hz of [110, 110.6, 109.5, 110.1, 110.2]) s.push({ hz, rms: 0.05 }, (t += 40));
    assert.equal(s.reading().hz, 110.1);
  });

  test('a new string starts fresh once a second frame confirms it', () => {
    const s = new TunerSmoother();
    let t = 0;
    for (let i = 0; i < 5; i++) s.push({ hz: 82.4, rms: 0.05 }, (t += 40));
    assert.equal(s.push({ hz: 110, rms: 0.05 }, (t += 40)).hz, 82.4);
    assert.equal(s.push({ hz: 110.2, rms: 0.05 }, (t += 40)).hz, 110.1);
  });

  test('holds the reading while a plucked string fades, then clears', () => {
    const s = new TunerSmoother({ holdMs: 500 });
    s.push({ hz: 196, rms: 0.05 }, 0);
    const held = s.push({ hz: null, rms: 0.002 }, 300);
    assert.equal(held.hz, 196);
    assert.equal(held.live, false);
    assert.equal(s.push({ hz: null, rms: 0 }, 600).hz, null);
  });

  test('reset clears everything', () => {
    const s = new TunerSmoother();
    s.push({ hz: 196, rms: 0.05 }, 0);
    s.reset();
    assert.deepEqual(s.reading(), { hz: null, rms: 0, live: false });
  });
});
