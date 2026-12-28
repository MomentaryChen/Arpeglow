/** 打拍子（鋼琴）的一小節：一條線的節奏譜，音符與休止符用 VexFlow 畫 */
import { useLayoutEffect, useRef } from 'react';
import { Beam, Dot, Formatter, Renderer, Stave, StaveNote, Voice } from 'vexflow/bravura';
import { DURATIONS } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import type { TapFigure } from '@arpeglow/midi-core/tapDrill';
import { useTheme } from '../theme';
import { readScoreColors } from '../transcribe/scoreColors';

const W = 360;
const H = 84;

/** onPlaced：每個音（不含休止符）的中心在寬度的幾分之幾，判定的字對齊用 */
export default function BarStaff({ figures, first, onPlaced }: { figures: readonly TapFigure[]; first: boolean; onPlaced: (xs: number[]) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const theme = useTheme();
  const placed = useRef(onPlaced);
  placed.current = onPlaced;

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const { v } = readScoreColors(el.closest('.app') ?? document.documentElement);
    el.innerHTML = '';
    const renderer = new Renderer(el, Renderer.Backends.SVG);
    renderer.resize(W, H);
    el.style.width = ''; // VexFlow 5 的 resize 會把外層也寫死成這個寬度，大小要照 CSS
    const ctx = renderer.getContext();
    ctx.setFillStyle(v('ink'));
    ctx.setStrokeStyle(v('ink'));
    const stave = new Stave(2, -14, W - 4, { leftBar: first }).setStyle({ strokeStyle: v('rule') });
    // 只留中間那一條線
    stave.setConfigForLines([0, 1, 2, 3, 4].map((i) => ({ visible: i === 2 })));
    if (first) stave.addTimeSignature('4/4');
    stave.setContext(ctx).drawWithStyle();
    const notes = figures.map((f) => {
      const d = DURATIONS[f.dur];
      const n = new StaveNote({ keys: ['b/4'], duration: d.code + (f.rest ? 'r' : ''), dots: d.dots, stemDirection: 1 });
      if (d.dots) Dot.buildAndAttach([n], { all: true });
      return n;
    });
    const voice = new Voice({ numBeats: 4, beatValue: 4 }).addTickables(notes);
    // 一拍一組符槓；切分（八分、四分、八分）不會連在一起
    const beams = Beam.generateBeams(notes, { groups: Beam.getDefaultBeamGroups('4/4'), stemDirection: 1 });
    new Formatter().joinVoices([voice]).formatToStave([voice], stave);
    voice.draw(ctx, stave);
    for (const b of beams) b.setContext(ctx).draw();
    placed.current(notes.flatMap((n, i) => (figures[i].rest ? [] : [(n.getAbsoluteX() + n.getGlyphWidth() / 2) / W])));
    const svg = el.querySelector('svg');
    if (svg) {
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.style.width = svg.style.height = '';
    }
  }, [figures, first, theme]);

  return <div ref={host} className="bar-staff" aria-hidden="true" />;
}
