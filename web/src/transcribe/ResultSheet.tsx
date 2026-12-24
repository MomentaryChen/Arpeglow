import type { RefObject } from 'react';
import { MAX_SONGS } from '@arpeglow/midi-core/songLibrary';
import { Icon } from '../components/Icon';
import { PianoIcon } from './PianoIcons';

export type SaveState = 'idle' | 'saving' | 'saved' | 'full' | 'failed';

interface Props {
  headingRef: RefObject<HTMLHeadingElement | null>;
  hidden: boolean;
  title: string;
  /** 音符數（或沒有音的說明）、長度、速度 */
  count: string;
  duration: string;
  tempo: string;
  empty: 'none-found' | 'all-deleted' | null;
  /** 錄音太長只轉前面一段之類的提醒 */
  notice: string | null;
  /** 轉譜花了多久、用哪個後端 */
  took: string | null;
  strings: boolean;
  /** null = 還在確認瀏覽器能不能儲存 */
  canSave: boolean | null;
  save: SaveState;
  onSave: () => void;
  onDownload: () => void;
  onFix: () => void;
  onBack: () => void;
}

/** 步驟 2「結果」的左邊那張紙：這是什麼、接下來要做什麼。試聽在旁邊（ListenPlayer） */
export function ResultSheet({ headingRef, hidden, title, count, duration, tempo, empty, notice, took, strings, canSave, save, onSave, onDownload, onFix, onBack }: Props) {
  const page = strings ? '「TAB 指彈」' : '「練習」';
  const main = empty ? 'fix' : canSave === false || save === 'full' || save === 'failed' ? 'download' : 'save';
  return (
    <div className="pf-sheet pf-song-side tx-result" hidden={hidden} data-testid="tx-result">
      <header className="pf-song-head">
        <button type="button" className="tx-back" onClick={onBack}>
          <PianoIcon name="back" /> 換一個音檔
        </button>
        <div className="pf-song-name">
          <h1 ref={headingRef} tabIndex={-1} data-testid="tx-title">
            {title}
          </h1>
          <p className="tx-count">{count}</p>
          <p>
            {duration}
            {tempo && ` · ${tempo}`}
          </p>
        </div>
      </header>
      {notice && <p className="tx-warn">{notice}</p>}
      {empty === 'none-found' && <p className="tx-warn">可以按「修正」，在「轉譜設定」調低門檻，或換一個樂器聲比較清楚的音檔。</p>}
      {empty === 'all-deleted' && <p className="tx-warn">可以按「修正」，在「改音符」按「還原」把音拿回來。</p>}
      <div className="tx-actions">
        {canSave !== false && (
          <button type="button" className={`pf-btn tx-go${main === 'save' ? ' pf-main' : ''}`} onClick={onSave} disabled={!!empty || canSave === null || save === 'saving' || save === 'saved'}>
            <Icon name={strings ? 'neck' : 'piano'} size={20} /> {save === 'saving' ? '儲存中…' : '存到我的曲子並練習'}
          </button>
        )}
        {canSave === false && (
          <p className="tx-warn" role="status">
            這個瀏覽器現在不能儲存曲子（可能是無痕視窗，或擋掉了網站資料）。請先下載 MIDI，再到{page}開啟檔案來練。
          </p>
        )}
        {save === 'full' && (
          <p className="tx-warn" role="alert">
            我的曲子已經存滿 {MAX_SONGS} 首。離開這一頁結果就不在了，請先下載 MIDI，再到{page}的「我的曲子」刪掉一些。
          </p>
        )}
        {save === 'failed' && (
          <p className="tx-warn" role="alert">
            沒有存成功（瀏覽器的儲存空間可能不足）。請先下載 MIDI 留著。
          </p>
        )}
        <button type="button" className={`pf-btn tx-second${main === 'download' ? ' pf-main' : ''}`} onClick={onDownload} disabled={!!empty}>
          <PianoIcon name="download" /> 下載 MIDI
        </button>
        <button type="button" className={`pf-btn tx-second${main === 'fix' ? ' pf-main' : ''}`} onClick={onFix}>
          <PianoIcon name="settings" /> 修正
        </button>
        <p className="tx-copyright">受著作權保護的曲子，轉出的 MIDI 僅限個人練習，請勿公開散布。{!strings && 'MIDI 分左右手兩軌。'}</p>
      </div>
      {took && <p className="tx-hint tx-took">{took}</p>}
    </div>
  );
}
