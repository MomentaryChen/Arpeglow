import { EscHint } from '../escape';
import { PianoIcon } from './PianoIcons';
import './pianoSettings.css';
import type { PianoControls } from './pianoControls';
import { HandPicker } from './PracticePanel';
import type { MouseEvent } from 'react';

/** 暫停選單：練習畫面最下面的一條，譜還看得到、還能拖出循環（矮螢幕收起鍵盤讓位）。由重要到不重要排，設定從這裡進去 */
export function PianoPause({
  controls: c,
  where,
  loopText,
  canDrag,
  onResume,
  onRestart,
  onLoopHere,
  onClearLoop,
  onSettings,
  onSong,
  onChangeSong,
}: {
  controls: PianoControls;
  /** 停在哪裡，例如「第 3 / 16 小節」 */
  where: string;
  /** 循環的範圍，例如「第 3–4 小節」；沒有循環是 null */
  loopText: string | null;
  /** 畫面上有五線譜：提示可以在譜上拖出循環 */
  canDrag: boolean;
  onResume: () => void;
  onRestart: () => void;
  /** 循環現在這一小節 */
  onLoopHere: () => void;
  onClearLoop: () => void;
  onSettings: () => void;
  onSong: () => void;
  /** 打開「換一首」選單 */
  onChangeSong: (e: MouseEvent<HTMLElement>) => void;
}) {
  return (
    <section className="pf-pause" aria-label="暫停">
      <div className="pf-pause-go">
        <button type="button" className="pf-btn pf-main" onClick={onResume} autoFocus>
          <PianoIcon name="play" size={26} />
          繼續練習
        </button>
        <p className="pf-pause-where">
          停在{where}
          {canDrag && !loopText && <small>在譜上左右拖，可以循環那幾小節</small>}
        </p>
      </div>
      {/* 設定彈窗也有一份「手」：各自包一個 form，兩組同名的單選鈕才不會互相取消 */}
      <form className="pf-pause-hand" onSubmit={(e) => e.preventDefault()}>
        <HandPicker state={c.practice} />
      </form>
      <span className="pf-stepper" role="group" aria-label="速度">
        <button type="button" onClick={() => c.rate.step(-1)} disabled={!c.rate.canDown} aria-label="放慢">
          −
        </button>
        <b aria-live="polite">{c.rate.text}</b>
        <button type="button" onClick={() => c.rate.step(1)} disabled={!c.rate.canUp} aria-label="加快">
          +
        </button>
      </span>
      <button type="button" className="pf-btn pf-pause-loop" onClick={loopText ? onClearLoop : onLoopHere}>
        <PianoIcon name="loop" />
        {loopText ? `取消循環（${loopText}）` : '循環這一小節'}
      </button>
      <div className="pf-pause-more">
        <button type="button" className="pf-btn" onClick={onRestart}>
          <PianoIcon name="again" />
          從頭
        </button>
        <button type="button" className="pf-btn" onClick={onSettings}>
          <PianoIcon name="settings" />
          設定
        </button>
        <button type="button" className="pf-btn pf-pause-leave" onClick={onSong} title="結束練習，回歌曲頁（Esc）" aria-keyshortcuts="Escape">
          <PianoIcon name="back" />
          回歌曲頁
          <EscHint />
        </button>
        <button type="button" className="pf-btn pf-pause-leave" onClick={onChangeSong}>
          <PianoIcon name="list" />
          換一首
        </button>
      </div>
    </section>
  );
}
