/**
 * TAB 跑道（節奏遊戲）的開發測試頁：/dev/tab-lane-game.html?inst=guitar&theme=dark&mode=rhythm&chords=1
 * 吉他的節奏模式還沒接上麥克風判定前，用假的 RhythmPractice 先看判定區、分數列長什麼樣子。
 * mode：rhythm（節奏，預設）／ wait（等待）／ none（沒在練）。
 */
import { StrictMode, useEffect, useMemo, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { buildSteps, Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { RhythmPractice } from '@arpeglow/midi-core/rhythm'; // pragma: allowlist secret
import { setTheme } from '../src/theme';
import { TabLane } from '../src/transcribe/TabLane';
import { LaneBars } from '../src/tab/laneBars';
import type { Note } from '../src/transcribe/engine';
import '../src/scoreTokens.css';
import '../src/styles.css';

const q = new URLSearchParams(location.search);
const inst = q.get('inst') === 'ukulele' ? 'ukulele' : 'guitar';
const mode = q.get('mode') ?? 'rhythm';
const withChords = q.get('chords') === '1';
setTheme(q.get('theme') === 'light' ? 'light' : 'dark');

/** 小星星：C C G G A A G ｜ F F E E D D C，一拍 0.5 秒 */
const MELODY = [60, 60, 67, 67, 69, 69, 67, 0, 65, 65, 64, 64, 62, 62, 60];
const BEAT = 0.5;
const note = (pitch: number, start: number, duration: number): Note => ({ pitch, start, duration, velocity: 80 }) as Note;

/** 一小節四拍，第一個音在第 1 秒 */
const BARS = [1, 3, 5, 7];

function fixtureNotes(): Note[] {
  const out: Note[] = [];
  MELODY.forEach((p, i) => {
    if (p) out.push(note(p, 1 + i * BEAT, p === 67 && i === 6 ? BEAT * 2 : BEAT * 0.9));
  });
  if (withChords) {
    // 伴奏：每兩拍一個三和弦（C、F、C、G、C）
    const CH: [number, number[]][] = [
      [0, [48, 52, 55]],
      [2, [53, 57, 60]],
      [4, [48, 52, 55]],
      [6, [43, 47, 50]],
      [8, [53, 57, 60]],
      [10, [48, 52, 55]],
      [12, [43, 47, 50]],
      [14, [48, 52, 55]],
    ];
    out.length = 0;
    for (const [b, ps] of CH) for (const p of ps) out.push(note(p, 1 + b * BEAT, BEAT * 1.8));
  }
  return out.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

function App() {
  const notes = useMemo(fixtureNotes, []);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const position = Number(q.get('pos') ?? (withChords ? 3.95 : 3.02));
  const practice = useMemo(() => {
    const steps = buildSteps(notes, 'both');
    if (mode === 'none') return null;
    if (mode === 'wait') {
      const p = new Practice(steps, 'both', notes);
      // 前四組彈完（第二組按錯過一次）
      let t = 0;
      for (let i = 0; i < 4; i++) {
        if (i === 1) {
          p.press(61, (t += 100));
          p.release(61);
        }
        for (const pitch of steps[i].pitches) p.press(pitch, (t += 100));
        for (const pitch of steps[i].pitches) p.release(pitch);
      }
      return p;
    }
    const p = new RhythmPractice(steps, 'both', notes);
    // 準、早、晚、漏掉，再一個準：最後一個等畫面出來後才彈，判定區才會放特效
    const offs = [0.004, -0.12, 0.13, null];
    offs.forEach((o, i) => {
      if (o !== null) for (const pitch of steps[i].pitches) p.play(pitch, steps[i].time + o);
    });
    p.poll(steps[4].time - 0.01);
    return p;
  }, [notes]);

  useEffect(() => {
    const id = setTimeout(() => {
      if (practice instanceof RhythmPractice) {
        const i = practice.idx;
        for (const pitch of practice.steps[i].pitches) practice.play(pitch, practice.steps[i].time + 0.012);
      } else if (practice) {
        const i = practice.idx;
        for (const pitch of practice.steps[i].pitches) practice.press(pitch, 5000);
      }
      bump();
    }, 400);
    return () => clearTimeout(id);
  }, [practice]);

  const sections = [
    { start: 0, end: 4.5 },
    { start: 4.5, end: 9 },
  ];
  return (
    <div style={{ padding: 16, background: 'var(--bg)', minHeight: '100vh' }}>
      <div className="stage-views">
        <LaneBars.Provider value={BARS}>
          <TabLane instrument={inst} notes={notes} position={position} pxPerSec={170} practice={practice} method={withChords ? 'chords' : 'melody'} sections={sections} />
        </LaneBars.Provider>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
