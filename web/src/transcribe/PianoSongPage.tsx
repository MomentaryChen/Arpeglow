import type { ReactNode } from 'react';
import './pianoLibrary.css';
import { PianoIcon } from './PianoIcons';
import type { PianoControls } from './pianoControls';
import { HandPicker, TRIAL_NOTE } from './PracticePanel';

/** 歌曲頁：試聽、選手與速度，按「學」或「考」進到整頁練習 */
export function PianoSongPage({
  title,
  info,
  controls: c,
  preview,
  inputLight,
  player,
  actions,
  onBack,
  onStart,
  onFullScore,
  onSettings,
}: {
  title: string;
  /** 音符數、長度、軌數 */
  info: string;
  controls: PianoControls;
  /** 譜、瀑布、卷簾與鍵盤（照「試聽時顯示」） */
  preview: ReactNode;
  /** 用什麼彈的狀態燈；還沒選過是 null */
  inputLight: ReactNode;
  /** 試聽的播放鍵與進度條 */
  player: ReactNode;
  /** 這首專屬的動作，例如下載自己的錄音 */
  actions?: ReactNode;
  onBack: () => void;
  onStart: (mode: 'wait' | 'rhythm') => void;
  onFullScore: () => void;
  onSettings: () => void;
}) {
  const mic = c.input.mic;
  return (
    <div className="pf-song">
      <div className="pf-sheet pf-song-side">
        <header className="pf-song-head">
          <button type="button" className="pf-square" onClick={onBack} aria-label="回曲庫">
            <PianoIcon name="back" />
          </button>
          <div className="pf-song-name">
            <h1 data-testid="song-title">{title}</h1>
            <p>{info}</p>
          </div>
          {actions}
        </header>
        <div className="pf-song-start" role="group" aria-label="開始練習">
          <HandPicker state={c.practice} />
          <span className="pf-song-rate">
            <span className="tool-label" aria-hidden="true">
              速度
            </span>
            <span className="pf-stepper" role="group" aria-label="開始速度">
              <button type="button" onClick={() => c.rate.step(-1)} disabled={!c.rate.canDown} aria-label="放慢">
                −
              </button>
              <b>{c.rate.text}</b>
              <button type="button" onClick={() => c.rate.step(1)} disabled={!c.rate.canUp} aria-label="加快">
                +
              </button>
            </span>
          </span>
          {/* 上次用的那一個是實心的主按鈕；上次用「考」但現在是麥克風，就換「學」當主按鈕（CSS） */}
          <div className="pf-modes">
            <button type="button" className={`pf-mode${c.practice.mode === 'wait' ? ' last' : ''}`} onClick={() => onStart('wait')}>
              <strong>學（等待）</strong>
              <span>停在下一組，等你彈對才往下</span>
            </button>
            <button type="button" className={`pf-mode${c.practice.mode === 'rhythm' ? ' last' : ''}`} onClick={() => onStart('rhythm')} disabled={mic}>
              <strong>考（節奏）</strong>
              <span>{mic ? '麥克風分不出彈早或彈晚，要接 MIDI 琴才能考' : '照拍子往下走，判準、早、晚'}</span>
            </button>
          </div>
          {inputLight}
          {c.input.trial && (
            <p className="practice-trial-note" role="note">
              <span className="trial-badge">試玩</span> {TRIAL_NOTE.replace(/^試玩：/, '')}
            </p>
          )}
        </div>
      </div>
      <section className="pf-sheet pf-song-listen" aria-label="試聽">
        <div className="pf-song-tools">
          <div className="pf-song-player">{player}</div>
          <button type="button" className="pf-btn" onClick={onFullScore}>
            <PianoIcon name="score" />
            全譜
          </button>
          <button type="button" className="pf-btn" onClick={onSettings}>
            <PianoIcon name="settings" />
            練習設定
          </button>
        </div>
        {preview}
      </section>
    </div>
  );
}
