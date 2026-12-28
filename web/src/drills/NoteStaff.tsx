/** 認音的譜：一個音，畫在高音譜、低音譜，或上下兩行都畫。用 VexFlow（跟五線譜檢視同一套音符圖形） */
import { useLayoutEffect, useRef } from 'react';
import { Accidental, Formatter, Renderer, Stave, StaveConnector, StaveNote, Voice } from 'vexflow/bravura';
import type { DrillStaff, NoteItem } from '@arpeglow/midi-core/noteDrill';
import { useMessages } from '../i18n';
import { useTheme } from '../theme';
import { readScoreColors } from '../transcribe/scoreColors';
import { noteDrillMessages } from './noteDrill.messages';

const W = 260;
/** 譜表外面留給加線的高度；兩行譜之間要放得下上面往下、下面往上各兩三條加線 */
const TREBLE_Y = 4;
const BASS_Y = 104;
const LEFT = 18;

export default function NoteStaff({ item, staves, state }: { item: NoteItem; staves: readonly DrillStaff[]; state: 'ask' | 'ok' | 'wrong' }) {
  const t = useMessages(noteDrillMessages);
  const host = useRef<HTMLDivElement>(null);
  const theme = useTheme();
  const grand = staves.length > 1;

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const { v } = readScoreColors(el.closest('.app') ?? document.documentElement);
    const ink = v('ink');
    const color = state === 'ok' ? v('v-ok') : state === 'wrong' ? v('v-miss') : ink;
    el.innerHTML = '';
    const H = grand ? 226 : 128;
    const renderer = new Renderer(el, Renderer.Backends.SVG);
    renderer.resize(W, H);
    el.style.width = ''; // VexFlow 5 的 resize 會把外層也寫死成這個寬度，大小要照 CSS
    const ctx = renderer.getContext();
    ctx.setFillStyle(ink);
    ctx.setStrokeStyle(ink);
    const drawn = new Map<DrillStaff, Stave>();
    for (const clef of staves) {
      const stave = new Stave(LEFT, grand && clef === 'bass' ? BASS_Y : TREBLE_Y, W - LEFT - 6).setStyle({ strokeStyle: v('rule') });
      stave.setDefaultLedgerLineStyle({ strokeStyle: color, lineWidth: 1.4 });
      stave.addClef(clef).setContext(ctx).drawWithStyle();
      drawn.set(clef, stave);
    }
    const [top, bottom] = [drawn.get('treble'), drawn.get('bass')];
    if (top && bottom) {
      new StaveConnector(top, bottom).setType('brace').setContext(ctx).draw();
      new StaveConnector(top, bottom).setType('singleLeft').setContext(ctx).draw();
      new StaveConnector(top, bottom).setType('singleRight').setContext(ctx).draw();
    }
    const stave = drawn.get(item.staff)!;
    stave.setNoteStartX(stave.getNoteStartX() + 50); // 音不要黏在譜號旁邊
    const note = new StaveNote({ clef: item.staff, keys: [item.key], duration: 'w' });
    const acc = item.key.split('/')[0].slice(1);
    if (acc) note.addModifier(new Accidental(acc));
    note.setStyle({ fillStyle: color, strokeStyle: color });
    const voice = new Voice({ numBeats: 4, beatValue: 4 }).addTickables([note]);
    new Formatter().joinVoices([voice]).format([voice], 70);
    voice.draw(ctx, stave);
    const svg = el.querySelector('svg');
    if (svg) {
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.style.width = svg.style.height = '';
    }
  }, [item, staves, grand, state, theme]);

  return (
    <div
      ref={host}
      className={`note-staff${grand ? ' grand' : ''}`}
      role="img"
      aria-label={t.question(item.staff)}
      data-testid="note-question"
      data-pitch={item.pitch}
    />
  );
}
