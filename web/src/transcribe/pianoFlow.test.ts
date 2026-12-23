import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { backTo, currentStep, onStepChange, pushStep, resetStep } from './pianoFlow';

/** Just enough of the browser history to test the steps */
let entries: unknown[] = [];
let at = 0;
let listeners = new Set<() => void>();

beforeEach(() => {
  entries = [null];
  at = 0;
  listeners = new Set();
  const g = globalThis as Record<string, unknown>;
  g.location = { href: 'http://x/midi' };
  g.window = {
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  };
  g.history = {
    get state() {
      return entries[at];
    },
    pushState(s: unknown) {
      entries = [...entries.slice(0, at + 1), s];
      at++;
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

test('library, song, practice each add one history entry; pushing the same step twice adds none', () => {
  assert.equal(currentStep(), null);
  pushStep('song');
  pushStep('song');
  pushStep('practice');
  assert.equal(currentStep(), 'practice');
  assert.equal(entries.length, 3);
});

test('backTo walks back to the song page or straight to the library and reports it', () => {
  const seen: unknown[] = [];
  const off = onStepChange((s) => seen.push(s));
  pushStep('song');
  pushStep('practice');
  backTo('song');
  pushStep('practice');
  backTo(null);
  backTo(null);
  off();
  history.go(1);
  assert.deepEqual(seen, ['song', null]);
});

test('a reload in practice starts again from the library and keeps other state', () => {
  entries = [{ other: 1, pianoStep: 'practice' }];
  resetStep();
  assert.equal(currentStep(), null);
  assert.deepEqual(entries[0], { other: 1 });
});
