import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { backTo, currentStep, onStepChange, pushStep, resetStep } from './transcribeFlow';

/** Just enough of the browser history to test the steps */
let entries: unknown[] = [];
let at = 0;
let listeners = new Set<() => void>();
const urls: string[] = [];

beforeEach(() => {
  entries = [null];
  at = 0;
  listeners = new Set();
  urls.length = 0;
  const g = globalThis as Record<string, unknown>;
  g.location = { href: 'http://x/transcribe?yt=abc' };
  g.window = {
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  };
  g.history = {
    get state() {
      return entries[at];
    },
    pushState(s: unknown, _: string, url: string) {
      entries = [...entries.slice(0, at + 1), s];
      at++;
      urls.push(url);
    },
    replaceState(s: unknown) {
      entries[at] = s;
    },
    go(n: number) {
      at += n;
      listeners.forEach((f) => f());
    },
  };
});

test('result and fix each add one entry and keep ?yt= in the address', () => {
  pushStep('result');
  pushStep('fix');
  assert.equal(currentStep(), 'fix');
  assert.equal(entries.length, 3);
  assert.deepEqual(urls, ['http://x/transcribe?yt=abc', 'http://x/transcribe?yt=abc']);
});

test('backTo goes from fix to the result, then to choosing a file', () => {
  const seen: unknown[] = [];
  onStepChange((s) => seen.push(s));
  pushStep('result');
  pushStep('fix');
  backTo('result');
  backTo(null);
  assert.deepEqual(seen, ['result', null]);
});

test('a reload starts at choosing a file, and steps of the piano pages are not mistaken for these', () => {
  entries = [{ transcribeStep: 'fix' }];
  resetStep();
  assert.equal(currentStep(), null);
  entries = [{ pianoStep: 'practice' }];
  assert.equal(currentStep(), null);
});
