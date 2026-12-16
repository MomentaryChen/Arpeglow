import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './theme';
import { initAccount } from './account/session';

// 選用登入：功能關閉時（/api/config 沒有 provider）什麼都不做
void initAccount();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
