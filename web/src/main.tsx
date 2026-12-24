import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './scoreTokens.css';
import './styles.css';
import { syncThemeColor } from './theme';
import { currentInstrument, subscribeInstrument } from './instrumentMode';
import { initAccount } from './account/session';
import { initSync } from './sync';
import { startPracticeClaim } from './practiceClaim';
import { oldSearchRedirect } from './searchEntry';
import { registerServiceWorker } from './pwa/register';
import { initLocale } from './i18n';

// 以前分享的搜尋連結 /?q=歌名 → /find?q=歌名
const moved = oldSearchRedirect(location);
if (moved) history.replaceState(history.state, '', moved);

// 選用登入：功能關閉時（/api/config 沒有 provider）什麼都不做。
// 同步和練習人認領都要在 initAccount 之前訂閱，第一次載入就已登入也收得到：
// initSync 先訂閱；startPracticeClaim 訂閱後才呼叫 initAccount
initSync();
void startPracticeClaim(initAccount);

// body 也標上目前的樂器：桌面的底色、放在 body 的對話框與提示才拿得到樂器色（scoreTokens.css 的 [data-score-inst]）
function markInstrument() {
  document.body.dataset.scoreInst = currentInstrument().profile.id;
  syncThemeColor();
}
markInstrument();
subscribeInstrument(markInstrument);

// 語言決定好、這個語言的文字到了才畫第一個畫面（預設語言不用下載，馬上就好）
void initLocale().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);

registerServiceWorker();
