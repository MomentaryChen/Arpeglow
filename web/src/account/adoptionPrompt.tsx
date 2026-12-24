import { createRoot } from 'react-dom/client';
import type { Collection } from '@arpeglow/midi-core/sync/types';
import type { AdoptionChoice } from '../sync/runtime';
import AdoptionDialog from './AdoptionDialog';
import { onAccountChange } from './session';
import './account.css';

/**
 * 預設的合併資料對話框（§7.5）：要問的時候才下載（首頁入口不包含它），自己掛一個 React root 在 body 上，
 * 所以不管在哪一頁、帳號選單有沒有掛上都問得到。登出了就當作「稍後再說」，同步那邊不會一直等。
 * 選了之後先存好回答（save）才關掉：使用者看到對話框關了就換頁，回答也不會遺失。
 */
export function promptAdoption(counts: Partial<Record<Collection, number>>, save?: (c: AdoptionChoice) => Promise<void>, added = false): Promise<AdoptionChoice> {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let settled = false;
    let busy = false;
    const close = (c: AdoptionChoice) => {
      if (settled) return;
      settled = true;
      off();
      root.unmount();
      host.remove();
      resolve(c);
    };
    const off = onAccountChange((next) => {
      if (next.status !== 'signedIn') close('later');
    });
    const choose = (c: AdoptionChoice) => {
      if (busy || settled) return;
      if (c === 'later' || !save) return close(c);
      busy = true;
      root.render(<AdoptionDialog counts={counts} onChoose={choose} added={added} busy />);
      save(c).then(
        () => close(c),
        (err) => {
          // 存不起來（IndexedDB 出錯）：還是照選的做，startSync 會再試著存一次
          console.warn('[sync] saving the adoption answer failed', err);
          close(c);
        },
      );
    };
    root.render(<AdoptionDialog counts={counts} onChoose={choose} added={added} />);
  });
}
