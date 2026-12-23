import { PianoIcon } from './PianoIcons';
import './pianoSettings.css';
import type { PianoControls } from './pianoControls';
import { HandPicker } from './PracticePanel';

/** 暫停選單：蓋在鍵盤的位置，譜還看得到、還能拖出循環。設定從這裡進去 */
export function PianoPause({
  controls: c,
  where,
  loopText,
  onResume,
  onRestart,
  onLoopHere,
  onClearLoop,
  onSettings,
  onSong,
  onLibrary,
}: {
  controls: PianoControls;
  /** 停在哪裡，例如「第 3 / 16 小節」 */
  where: string;
  /** 循環的範圍，例如「第 3–4 小節」；沒有循環是 null */
  loopText: string | null;
  onResume: () => void;
  onRestart: () => void;
  /** 循環現在這一小節 */
  onLoopHere: () => void;
  onClearLoop: () => void;
  onSettings: () => void;
  onSong: () => void;
  onLibrary: () => void;
}) {
  return (
    <section className="pf-pause" aria-label="暫停">
      <p className="pf-pause-where">停在{where}</p>
      <button type="button" className="pf-btn pf-main" onClick={onResume} autoFocus>
        <PianoIcon name="play" />
        繼續練習
      </button>
      <HandPicker state={c.practice} />
      <span className="pf-stepper" role="group" aria-label="速度">
        <button type="button" onClick={() => c.rate.step(-1)} disabled={!c.rate.canDown} aria-label="放慢">
          −
        </button>
        <b>{c.rate.text}</b>
        <button type="button" onClick={() => c.rate.step(1)} disabled={!c.rate.canUp} aria-label="加快">
          +
        </button>
      </span>
      <button type="button" className="pf-btn" onClick={loopText ? onClearLoop : onLoopHere}>
        <PianoIcon name="loop" />
        {loopText ? `取消循環（${loopText}）` : '循環這一小節'}
      </button>
      <button type="button" className="pf-btn" onClick={onRestart}>
        <PianoIcon name="again" />
        從頭
      </button>
      <button type="button" className="pf-btn" onClick={onSettings}>
        <PianoIcon name="settings" />
        設定
      </button>
      <button type="button" className="pf-btn" onClick={onSong}>
        回歌曲頁
      </button>
      <button type="button" className="pf-btn" onClick={onLibrary}>
        <PianoIcon name="list" />
        換一首
      </button>
    </section>
  );
}
