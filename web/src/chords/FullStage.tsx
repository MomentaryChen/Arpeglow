/** 「整頁譜」：整份譜在框裡自己捲（頁面不捲），旁邊（直的螢幕在上面）是現在與下一個和弦 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { chordShape } from '@arpeglow/midi-core/chordShapes';
import { musicMessages } from '@arpeglow/midi-core/music/messages';
import { useMessages } from '../i18n';
import { bigStageMessages } from './bigStage.messages';
import { Beats, useBeatMarks, useMeasure, useSize, type StageProps } from './BigStage';
import { reducedMotion, useFrame } from './frameBus';
import { TimingBadge } from './ListenPanel';
import { Neck, neckHeight } from './Neck';
import { SheetView } from './SheetView';
import { chordRun, eventRun, runProgress } from './stageFit';

export function FullStage(props: StageProps & { title: string; onLine: (line: number) => void }) {
  const { bus, instrument, sheet, events, index, beat, countIn, countInTotal, beatsPerBar, pattern, loop, easy, verdict, title, onLine } = props;
  const t = useMessages(bigStageMessages);
  const words = useMessages(musicMessages).judgement;
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const prog = useRef<HTMLDivElement>(null);
  const beatsBox = useRef<HTMLDivElement>(null);
  const { w: W, h: H } = useSize(root);
  const beatsSize = useSize(beatsBox);
  const cur = events[index] ?? null;
  const guitar = instrument === 'guitar';
  const run = useMemo(() => (guitar ? chordRun : eventRun)(events, index, loop), [guitar, events, index, loop]);
  const next = run.next !== null ? events[run.next] : null;
  const shape = cur ? chordShape(cur.chord, instrument, { easy }) : null;
  const nextShape = next ? chordShape(next.chord, instrument, { easy }) : null;
  const left = Math.max(1, Math.ceil(run.to - beat - 1e-6));
  const top = W < 1000 && W < H * 1.3;
  const nw = Math.round(top ? Math.min(150, W * 0.25) : Math.min(170, H * 0.3));
  const strings = guitar ? 6 : 4;
  // 寬的時候「下一個」的圖用剩下的高度（扣掉現在的和弦、拍子與上面的字），不會被拍子蓋住
  const rest = H - neckHeight(nw, strings) - (H < 480 ? 0 : 325);
  const nw2 = Math.round(top ? nw * 0.8 : Math.max(44, Math.min(nw * 0.62, (rest * 100) / neckHeight(100, strings))));

  // 判定的字縮到放得進「現在」那一格（有的語言比較長）。2.1 是形狀與留白的寬度（em），毫秒數在這個大小固定是 12px
  const measure = useMeasure(root);
  const cell = top ? W / 2 : H < 480 ? Math.max(280, W * 0.36) / 2 : Math.max(240, W * 0.25);
  const verdictMax = verdict ? (cell - (verdict.deltaMs === null ? 0 : 12 * measure('+000 ms'))) / (measure(words[verdict.verdict]) + 2.1) : 0;

  useBeatMarks(bus, root, { beatsPerBar, pattern, countInTotal });
  useFrame(bus, (f) => {
    if (!prog.current) return;
    const b = reducedMotion() ? Math.floor(f.beat + 1e-6) : f.beat;
    prog.current.style.transform = `scaleX(${f.countIn !== null || run.next === null ? 0 : runProgress(run, b)})`;
  });

  // 目前這一行留在框裡
  const line = cur?.line ?? -1;
  useLayoutEffect(() => {
    const box = scroller.current;
    const el = box?.querySelector<HTMLElement>(`[data-line="${line}"]`);
    if (!box || !el) return;
    const y = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, y - box.clientHeight * 0.3), behavior: bus.last.moving && !reducedMotion() ? 'smooth' : 'auto' });
  }, [line, bus, W, H]);

  return (
    <div className={`cp-fullview${top ? ' is-top' : ''}`} ref={root} data-testid="cp-full">
      <div className="cp-full-side">
        <div className="cp-full-now">
          <div className="cp-full-name" data-testid="cp-current">
            {cur && <ChordName name={cur.chord} />}
          </div>
          {shape && cur && W > 0 && <Neck shape={shape} name={cur.chord} w={nw} h={neckHeight(nw, strings)} />}
          {verdict && countIn === null && (
            <div className="cp-plate" style={{ fontSize: `min(calc(var(--cp-v) * 0.75), ${verdictMax}px)` }}>
              <TimingBadge last={verdict} />
            </div>
          )}
        </div>
        <div className="cp-full-next">
          <div className="cp-full-prog" ref={prog} />
          {countIn !== null ? (
            <>
              <div className="cp-blue" data-testid="cp-countdown">
                {t.startsIn(countIn)}
              </div>
              <div className="cp-countin" data-testid="cp-countin">
                {countIn}
              </div>
            </>
          ) : next ? (
            <>
              <div className="cp-blue" data-testid="cp-countdown">
                {next.chord === cur?.chord ? t.same : t.changesIn(left)}
              </div>
              <div className="cp-full-name" data-testid="cp-next">
                <ChordName name={next.chord} />
              </div>
              {nextShape && W > 0 && <Neck shape={nextShape} name={next.chord} w={nw2} h={neckHeight(nw2, strings)} />}
            </>
          ) : (
            <div className="cp-blue" data-testid="cp-countdown">
              {t.toTheEnd}
            </div>
          )}
        </div>
        <div className="cp-full-beats" ref={beatsBox}>
          {beatsSize.w > 0 && (
            <svg width={beatsSize.w} height={beatsSize.h}>
              <Beats box={{ x: 2, y: 2, w: beatsSize.w - 4, h: beatsSize.h - 8 }} beatsPerBar={beatsPerBar} pattern={pattern} />
            </svg>
          )}
        </div>
      </div>
      <div className={`cp-full-sheet is-${instrument}`} ref={scroller} role="region" aria-label={t.sheet} tabIndex={0}>
        <p className="cp-full-title">{title}</p>
        <SheetView sheet={sheet} events={events} activeLine={line} activeSegment={cur?.segment ?? -1} loop={loop} onLine={onLine} />
      </div>
    </div>
  );
}

/** 太長時在低音的 / 前面換行 */
function ChordName({ name }: { name: string }) {
  const [main, bass] = name.split('/');
  return (
    <>
      {main}
      {bass && (
        <>
          <wbr />/{bass}
        </>
      )}
    </>
  );
}
