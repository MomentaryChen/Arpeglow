import { useEffect } from 'react';
import type { Collection } from '@arpeglow/midi-core/sync/types';
import type { AdoptionChoice } from '../sync';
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
        <h2 id="acct-adopt-title">要把這台裝置上的資料併進帳號嗎？</h2>
        <p>{added ? '跟彈的成績現在也可以跟著帳號同步了。這台裝置上有以前只存在這裡的紀錄：' : '這台裝置上有還沒同步的資料：'}</p>
        <ul className="acct-counts" data-testid="adopt-counts">
          {countLines(counts).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="acct-choices">
          <button type="button" className="acct-choice" onClick={() => onChoose('merge')} disabled={busy} autoFocus>
            <strong>併進這個帳號</strong>
            <span className="muted small">上傳到你的帳號（只有你看得到），在你登入的其他裝置上也看得到。</span>
          </button>
          <button type="button" className="acct-choice" onClick={() => onChoose('localOnly')} disabled={busy}>
            <strong>只留在這台裝置</strong>
            <span className="muted small">
              上面這些資料留在這台、不會上傳；帳號裡的資料一樣會同步到這台，之後新增的也會同步{(counts.sectionMastery ?? 0) > 0 ? '（已經有段落熟練度的曲子，熟練度之後也只記在這台）' : ''}。想改成併進帳號：登出時選「保留」，再登入一次。
            </span>
          </button>
        </div>
        <div className="actions">
          <button type="button" onClick={() => onChoose('later')} disabled={busy}>
            稍後再說
          </button>
        </div>
        <p className="muted small">{added ? '選「稍後再說」這些紀錄先留在這台、不會上傳，下次開啟網站時會再問；其他資料照常同步。' : '選「稍後再說」這次先不同步，下次開啟網站時會再問。'}</p>
      </div>
    </div>
  );
}
