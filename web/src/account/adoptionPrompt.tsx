import { createRoot } from 'react-dom/client';
import type { Collection } from '@arpeglow/midi-core/sync/types';
import type { AdoptionChoice } from '../sync/runtime';
import AdoptionDialog from './AdoptionDialog';
import { onAccountChange } from './session';
import './account.css';

/**
 * 預設的合併資料對話框（§7.5）：要問的時候才下載（首頁入口不包含它），自己掛一個 React root 在 body 上，
 * 所以不管在哪一頁、帳號選單有沒有掛上都問得到。登出了就當作「稍後再說」，同步那邊不會一直等。
 */
export function promptAdoption(counts: Partial<Record<Collection, number>>): Promise<AdoptionChoice> {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let settled = false;
    const done = (c: AdoptionChoice) => {
      if (settled) return;
      settled = true;
      off();
      root.unmount();
      host.remove();
      resolve(c);
    };
    const off = onAccountChange((next) => {
      if (next.status !== 'signedIn') done('later');
    });
    root.render(<AdoptionDialog counts={counts} onChoose={done} />);
  });
}
