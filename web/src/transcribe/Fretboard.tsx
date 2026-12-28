/**
 * 吉他 / 烏克麗麗指板。一格一個音，點下去跟螢幕鍵盤一樣發聲並送進跟彈判定。
 * 跟六線譜一樣，最細（最高）的弦在最上面：吉他由上而下 E4 B3 G3 D3 A2 E2，烏克麗麗 A4 E4 C4 G4。
 */
import { Fragment, useEffect, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { placeOnFretboard, stringInstrument } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { noteLabel } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret
import type { SpotLike } from './instrumentNotes';
import { useStringOpen } from '../ukuleleStrings';
import { pressScreenKey, releaseScreenKey } from './screenPiano';
import { getMessages, useMessages } from '../i18n';
import { useTheme } from '../theme';
import { stageVars } from '../instrumentPalette';
import { tabLaneMessages } from './tabLane.messages';
import { fingerName } from './tabLaneGame';

/** 音名（升降取常見寫法：C♯ E♭ F♯ A♭ B♭），例如 E2、B♭3 */
export function pitchName(pitch: number): string {
  return noteLabel(pitch, { spelling: 'common' });
}

/** `E2弦 空弦`、`B3弦 1品`。名字是空弦音高，不是這一格按下去的音 */
export function fretSpotLabel(openPitch: number, fret: number): string {
  return getMessages(tabLaneMessages).cell(pitchName(openPitch), fret);
}

interface Props {
  instrument: 'guitar' | 'ukulele';
  /** 目前這一組要彈的音（沒給 spots 時單獨找指法） */
  pitches?: number[];
  /** 下一組的音：淡淡標出來，手可以先移過去 */
  next?: number[];
  /** 目前這一組已經找好的位置（整首一起找的指法，跟 TAB 捲軸一樣）。給了就不看 pitches。有手指就寫在圓點裡 */
  spots?: SpotLike[];
  /** 下一組已經找好的位置。給了就不看 next */
  nextSpots?: SpotLike[];
  hit?: Set<number>;
  wrong?: Set<number>;
  /** 手指有些是 TAB 檔寫的（說明文字跟著改） */
  fileFingers?: boolean;
}

const EMPTY = new Set<number>();
const NONE: number[] = [];
/** 指板上有記號的品，數字加粗方便找位置 */
const INLAYS = [3, 5, 7, 9, 12, 15];

export function Fretboard({ instrument, pitches = NONE, next = NONE, spots: given, nextSpots, hit = EMPTY, wrong = EMPTY, fileFingers = false }: Props) {
  /** 空弦音高：烏克麗麗低音 G 時 4 弦是 G3（品格一樣，音低一個八度） */
  const tuning = useStringOpen(instrument);
  const inst = stringInstrument(instrument, tuning);
  const theme = useTheme();
  const t = useMessages(tabLaneMessages);
  const spots: SpotLike[] = given ?? (inst ? placeOnFretboard(pitches, instrument, tuning) : []);
  const spotAt = new Map(spots.map((s) => [`${s.string}:${s.fret}`, s]));
  const nexts: SpotLike[] = nextSpots ?? (inst && next.length ? placeOnFretboard(next, instrument, tuning) : []);
  const nextAt = new Map(nexts.map((s) => [`${s.string}:${s.fret}`, s]));
  /** 有程式推算的手指（整首一起找的指法）才顯示手指與把位 */
  const fingered = spots.some((s) => s.finger !== undefined) || nexts.some((s) => s.finger !== undefined);
  // 把位：這一組有按弦才標；要換把位時寫「移到」。這一組都彈完了（spots 空）就看下一組
  const lead = spots.find((s) => s.fret > 0 && s.position !== undefined) ?? (spots.length ? undefined : nexts.find((s) => s.fret > 0 && s.position !== undefined));
  const position = lead?.position;
  const shift = lead?.shiftTo !== undefined;
  const pointers = useRef(new Map<number, number>());
  const keys = useRef(new Set<number>());

  function pointerDown(e: ReactPointerEvent<HTMLButtonElement>, pitch: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    pointers.current.set(e.pointerId, pitch);
    pressScreenKey(pitch);
  }

  function pointerEnd(e: ReactPointerEvent<HTMLButtonElement>) {
    const pitch = pointers.current.get(e.pointerId);
    if (pitch === undefined) return;
    pointers.current.delete(e.pointerId);
    for (const held of pointers.current.values()) if (held === pitch) return;
    releaseScreenKey(pitch);
  }

  function keyDown(e: ReactKeyboardEvent<HTMLButtonElement>, pitch: number) {
    if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (keys.current.has(pitch)) return;
    keys.current.add(pitch);
    pressScreenKey(pitch, 'keys');
  }

  function keyUp(e: ReactKeyboardEvent<HTMLButtonElement>, pitch: number) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (!keys.current.delete(pitch)) return;
    releaseScreenKey(pitch, 'keys');
  }

  useEffect(() => {
    const held = pointers.current;
    const keyed = keys.current;
    return () => {
      const pitches = new Set(held.values());
      held.clear();
      for (const pitch of pitches) releaseScreenKey(pitch);
      for (const pitch of keyed) releaseScreenKey(pitch, 'keys');
      keyed.clear();
    };
  }, []);

  if (!inst) return null;
  const lowG = instrument === 'ukulele' && inst.open[0] < inst.open[1];
  const label = t.fretboard(instrumentName(instrument), lowG);
  const frets = inst.frets;

  return (
    // 把位、記號品的顏色跟著這塊指板的樂器（不跟著網站目前的樂器）；「現在要彈」「下一個」寫著手指號碼，用中性色 --stage-dot
    <div className={`fretboard ${instrument}`} style={stageVars(instrument, theme) as CSSProperties} role="group" aria-label={label} data-tuning={lowG ? 'low-g' : undefined}>
      {fingered && (
        // 一直留著這一列（全部空弦時是空的），換組時指板不會上下跳
        <div className={`fretboard-position${shift ? ' shift' : ''}`} role="status">
          {position !== undefined && <span>{shift ? t.positionShift(position) : t.position(position)}</span>}
        </div>
      )}
      <div className="fretboard-scroll">
        <div className="fretboard-grid" style={{
            gridTemplateColumns: `auto repeat(${frets + 1}, minmax(42px, 1fr))`,
            gridTemplateRows: `auto repeat(${inst.open.length}, 1fr)`,
          }}>
          <span className="fretboard-corner" />
          {Array.from({ length: frets + 1 }, (_, fret) => (
            <span key={fret} className={`fretboard-fretnum${INLAYS.includes(fret) ? ' inlay' : ''}`}>
              {fret === 0 ? t.open : fret}
            </span>
          ))}
          {inst.open
            .map((open, stringIndex) => ({ open, stringIndex }))
            .reverse()
            .map(({ open, stringIndex }) => (
            <Fragment key={stringIndex}>
              <span className="fretboard-string" title={lowG && stringIndex === 0 ? t.lowG : undefined}>
                {pitchName(open)}
              </span>
              {Array.from({ length: frets + 1 }, (_, fret) => {
                const pitch = inst.open[stringIndex] + fret;
                const here = spotAt.get(`${stringIndex}:${fret}`);
                const spot = here !== undefined;
                const isWrong = wrong.has(pitch);
                const isHit = spot && hit.has(pitch);
                const isTarget = spot && !hit.has(pitch);
                const nextHere = spot ? undefined : nextAt.get(`${stringIndex}:${fret}`);
                const isNext = nextHere !== undefined;
                // 圓點裡的手指：要彈、彈對了、下一個都寫；空弦（0）跟按錯不寫
                const finger = isWrong ? undefined : (here ?? nextHere)?.finger;
                const showFinger = finger !== undefined && finger > 0;
                const mark = isWrong ? 'wrong' : isHit ? 'hit' : isTarget ? 'target' : isNext ? 'next' : '';
                const cls = ['fretboard-cell', fret === 0 ? 'open' : '', mark]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <button
                    key={fret}
                    type="button"
                    className={cls}
                    aria-label={fretSpotLabel(open, fret)}
                    title={showFinger ? t.cellFinger(pitchName(open), fret, fingerName(finger), !!(here ?? nextHere)?.fromFile) : undefined}
                    onPointerDown={(e) => pointerDown(e, pitch)}
                    onPointerUp={pointerEnd}
                    onPointerLeave={pointerEnd}
                    onPointerCancel={pointerEnd}
                    onKeyDown={(e) => keyDown(e, pitch)}
                    onKeyUp={(e) => keyUp(e, pitch)}
                    onBlur={() => {
                      if (keys.current.delete(pitch)) releaseScreenKey(pitch, 'keys');
                    }}
                  >
                    {showFinger && (
                      <span className="fret-finger" aria-hidden="true">
                        {finger}
                      </span>
                    )}
                  </button>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
      <div className="fretboard-legend small" aria-hidden="true">
        <span><i className="fl-mark target" /> {t.legendNow}</span>
        <span><i className="fl-mark next" /> {t.legendNext}</span>
        <span><i className="fl-mark hit" /> {t.legendHit}</span>
        <span><i className="fl-mark wrong" /> {t.legendWrong}</span>
        {fingered && <span>{t.legendFingers(fileFingers)}</span>}
        <span className="muted">{t.legendHelp}</span>
      </div>
    </div>
  );
}
