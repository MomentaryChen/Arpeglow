import type { RefObject } from 'react';
import { MAX_SONGS } from '@arpeglow/midi-core/songLibrary';
import { Icon } from '../components/Icon';
import { useMessages } from '../i18n';
import { PianoIcon } from './PianoIcons';
import { transcribePageMessages } from './transcribePage.messages';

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
  const t = useMessages(transcribePageMessages);
  const main = empty ? 'fix' : canSave === false || save === 'full' || save === 'failed' ? 'download' : 'save';
  return (
    <div className="pf-sheet pf-song-side tx-result" hidden={hidden} data-testid="tx-result">
      <header className="pf-song-head">
        <button type="button" className="tx-back" onClick={onBack}>
          <PianoIcon name="back" /> {t.changeFile}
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
      {empty === 'none-found' && <p className="tx-warn">{t.helpNoNotes}</p>}
      {empty === 'all-deleted' && <p className="tx-warn">{t.helpAllDeleted}</p>}
      <div className="tx-actions">
        {canSave !== false && (
          <button type="button" className={`pf-btn tx-go${main === 'save' ? ' pf-main' : ''}`} onClick={onSave} disabled={!!empty || canSave === null || save === 'saving' || save === 'saved'}>
            <Icon name={strings ? 'neck' : 'piano'} size={20} /> {save === 'saving' ? t.saving : t.save}
          </button>
        )}
        {canSave === false && (
          <p className="tx-warn" role="status">
            {t.cannotSave(strings)}
          </p>
        )}
        {save === 'full' && (
          <p className="tx-warn" role="alert">
            {t.saveFull(MAX_SONGS, strings)}
          </p>
        )}
        {save === 'failed' && (
          <p className="tx-warn" role="alert">
            {t.saveFailed}
          </p>
        )}
        <button type="button" className={`pf-btn tx-second${main === 'download' ? ' pf-main' : ''}`} onClick={onDownload} disabled={!!empty}>
          <PianoIcon name="download" /> {t.download}
        </button>
        <button type="button" className={`pf-btn tx-second${main === 'fix' ? ' pf-main' : ''}`} onClick={onFix}>
          <PianoIcon name="settings" /> {t.fix}
        </button>
        <p className="tx-copyright">{t.personalUse(strings)}</p>
      </div>
      {took && <p className="tx-hint tx-took">{took}</p>}
    </div>
  );
}
