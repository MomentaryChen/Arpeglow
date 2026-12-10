/**
 * 吉他 / 烏克麗麗指板。一格一個音，點下去跟螢幕鍵盤一樣發聲並送進跟彈判定。
 * 第 0 列是 stringInstrument().open[0]（吉他低音 E、烏克麗麗高音 G）。
 */
import { Fragment, useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { pitchAt, placeOnFretboard, stringInstrument } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { pressScreenKey, releaseScreenKey } from './screenPiano';

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

export function pitchName(pitch: number): string {
  return `${NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
}

/** `E2弦 空弦`、`B3弦 1品`。名字是空弦音高，不是這一格按下去的音 */
export function fretSpotLabel(openPitch: number, fret: number): string {
  const name = pitchName(openPitch);
  return fret === 0 ? `${name}弦 空弦` : `${name}弦 ${fret}品`;
}

interface Props {
  instrument: 'guitar' | 'ukulele';
  /** 目前這一組要彈的音 */
  pitches: number[];
  hit?: Set<number>;
  wrong?: Set<number>;
}

const EMPTY = new Set<number>();

export function Fretboard({ instrument, pitches, hit = EMPTY, wrong = EMPTY }: Props) {
  const inst = stringInstrument(instrument);
  const spots = inst ? placeOnFretboard(pitches, instrument) : [];
  const spotKey = new Set(spots.map((s) => `${s.string}:${s.fret}`));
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
  const label = instrument === 'guitar' ? '吉他指板' : '烏克麗麗指板';
  const frets = inst.frets;

  return (
    <div className="fretboard" role="group" aria-label={label}>
      <div className="fretboard-scroll">
        <div className="fretboard-grid" style={{ gridTemplateColumns: `auto repeat(${frets + 1}, 42px)` }}>
          <span className="fretboard-corner" />
          {Array.from({ length: frets + 1 }, (_, fret) => (
            <span key={fret} className="fretboard-fretnum">
              {fret === 0 ? '空' : fret}
            </span>
          ))}
          {inst.open.map((open, stringIndex) => (
            <Fragment key={stringIndex}>
              <span className="fretboard-string">{pitchName(open)}</span>
              {Array.from({ length: frets + 1 }, (_, fret) => {
                const pitch = pitchAt(instrument, stringIndex, fret)!;
                const spot = spotKey.has(`${stringIndex}:${fret}`);
                const isWrong = wrong.has(pitch);
                const isHit = spot && hit.has(pitch);
                const isTarget = spot && !hit.has(pitch);
                const cls = ['fretboard-cell', fret === 0 ? 'open' : '', isWrong ? 'wrong' : isHit ? 'hit' : isTarget ? 'target' : '']
                  .filter(Boolean)
                  .join(' ');
                return (
                  <button
                    key={fret}
                    type="button"
                    className={cls}
                    aria-label={fretSpotLabel(open, fret)}
                    onPointerDown={(e) => pointerDown(e, pitch)}
                    onPointerUp={pointerEnd}
                    onPointerLeave={pointerEnd}
                    onPointerCancel={pointerEnd}
                    onKeyDown={(e) => keyDown(e, pitch)}
                    onKeyUp={(e) => keyUp(e, pitch)}
                    onBlur={() => {
                      if (keys.current.delete(pitch)) releaseScreenKey(pitch, 'keys');
                    }}
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
