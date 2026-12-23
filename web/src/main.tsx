import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './scoreTokens.css';
import './styles.css';
import './theme';
import { initAccount } from './account/session';
import { initSync } from './sync';
import { startPracticeClaim } from './practiceClaim';

// 選用登入：功能關閉時（/api/config 沒有 provider）什麼都不做。
// 同步和練習人認領都要在 initAccount 之前訂閱，第一次載入就已登入也收得到：
// initSync 先訂閱；startPracticeClaim 訂閱後才呼叫 initAccount
initSync();
void startPracticeClaim(initAccount);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
