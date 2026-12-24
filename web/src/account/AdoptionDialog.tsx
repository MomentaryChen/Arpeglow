import { useEffect } from 'react';
import type { Collection } from '@arpeglow/midi-core/sync/types';
import type { AdoptionChoice } from '../sync';
import { useMessages } from '../i18n';
import { adoptionMessages } from './adoption.messages';
import { countLines } from './adoptionText';

/**
 * 登入後、第一次同步前：這台裝置上已經有資料時問要不要併進帳號（docs/account-sync-design.md §7.5）。
 *   - 併進這個帳號：上傳到帳號，其他登入的裝置也看得到
 *   - 只留在這台裝置：這些資料不上傳；帳號的資料照常同步到這台，之後新增的也會同步
 *   - 稍後再說（Esc、取消）：這次先不同步，下次開啟網站時再問
 * 沒選之前什麼都不會上傳。
 * added：已經同步過的帳號，網頁更新後多了幾種會同步的資料，只問那幾種；其他資料不等回答，照常同步。
 */

export default function AdoptionDialog({
  counts,
  onChoose,
  busy = false,
  added = false,
}: {
  counts: Partial<Record<Collection, number>>;
  onChoose: (c: AdoptionChoice) => void;
  /** 選了、正在存回答：按鈕先停用 */
  busy?: boolean;
  /** 只問更新後才開始同步的資料 */
  added?: boolean;
}) {
  const t = useMessages(adoptionMessages);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onChoose('later');
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onChoose, busy]);

  return (
    <div className="modal-backdrop">
      <div className="modal acct-dialog" role="dialog" aria-modal="true" aria-labelledby="acct-adopt-title" aria-busy={busy}>
        <h2 id="acct-adopt-title">{t.title}</h2>
        <p>{t.lead(added)}</p>
        <ul className="acct-counts" data-testid="adopt-counts">
          {countLines(counts).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="acct-choices">
          <button type="button" className="acct-choice" onClick={() => onChoose('merge')} disabled={busy} autoFocus>
            <strong>{t.merge}</strong>
            <span className="muted small">{t.mergeDetail}</span>
          </button>
          <button type="button" className="acct-choice" onClick={() => onChoose('localOnly')} disabled={busy}>
            <strong>{t.localOnly}</strong>
            <span className="muted small">{t.localOnlyDetail((counts.sectionMastery ?? 0) > 0)}</span>
          </button>
        </div>
        <div className="actions">
          <button type="button" onClick={() => onChoose('later')} disabled={busy}>
            {t.later}
          </button>
        </div>
        <p className="muted small">{t.laterDetail(added)}</p>
      </div>
    </div>
  );
}
