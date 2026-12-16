import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './theme';
import { initAccount } from './account/session';
import { startPracticeClaim } from './practiceClaim';

// 選用登入：功能關閉時（/api/config 沒有 provider）什麼都不做。
// 登入後認領這個瀏覽器的匿名練習人：startPracticeClaim 先訂閱再呼叫 initAccount，第一次載入就已登入也收得到
void startPracticeClaim(initAccount);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
