import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './theme';
import { initAccount } from './account/session';
import { initSync } from './sync';

// 選用登入：功能關閉時（/api/config 沒有 provider）什麼都不做。同步要先訂閱，才接得到第一次的登入狀態
initSync();
void initAccount();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
