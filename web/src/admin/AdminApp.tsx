import { useEffect, useRef, useState } from 'react';
import './admin.css';
import { adminApi, setSessionLostHandler } from './api';
import { Login, type LoginMode } from './Login';
import { BrandMark } from '../components/BrandMark';
import type { AdminUser } from './types';
import { ConfirmProvider, useConfirm } from './ui';
import { Overview } from './tabs/Overview';
import { Reports } from './tabs/Reports';
import { Blocklist } from './tabs/Blocklist';
import { Featured } from './tabs/Featured';
import { CacheTab } from './tabs/Cache';
import { Settings } from './tabs/Settings';
import { Audit } from './tabs/Audit';
import { Users } from './tabs/Users';
import { Account } from './tabs/Account';

const TABS = [
  ['overview', '總覽'],
  ['reports', '檢舉'],
  ['blocklist', '封鎖清單'],
  ['featured', '精選影片'],
  ['cache', '快取'],
  ['settings', '設定'],
  ['audit', '稽核紀錄'],
  ['users', '管理員'],
  ['account', '我的帳號'],
] as const;
type Tab = (typeof TABS)[number][0];

function tabFromHash(): Tab {
  const h = location.hash.replace(/^#/, '');
  return (TABS.find(([k]) => k === h)?.[0] ?? 'overview') as Tab;
}

/** /admin 期間加上 noindex，離開時移除 */
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    const prevTitle = document.title;
    document.title = '管理後台 — yt2MIDI';
    return () => {
      meta.remove();
      document.title = prevTitle;
    };
  }, []);
}

export default function AdminApp() {
  useNoIndex();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<LoginMode>('login');
  // 已經登出後才回來的舊請求（401）不要把「已登出」改成「登入已過期」
  const loggedIn = useRef(false);
  loggedIn.current = !!user;

  useEffect(() => {
    setSessionLostHandler(() => {
      if (!loggedIn.current) return;
      loggedIn.current = false;
      setNotice('登入已過期或已被登出，請重新登入');
      setUser(null);
    });
    // 先看是不是還沒有任何管理者（網頁初始化）；這支 API 失敗時當作一般登入
    Promise.all([
      adminApi.setupStatus().catch(() => null),
      adminApi.me().then((r) => r.user ?? null).catch(() => null),
    ])
      .then(([setup, me]) => {
        setUser(me);
        if (!me && setup?.needed) setMode(setup.enabled ? 'setup' : 'setup_disabled');
      })
      .finally(() => setChecking(false));
    return () => setSessionLostHandler(null);
  }, []);

  if (checking) return <div className="adm-root adm-center adm-muted">載入中…</div>;

  return (
    <div className="adm-root">
      <ConfirmProvider>
        {user ? (
          <Shell
            user={user}
            onLoggedOut={(msg) => {
              loggedIn.current = false;
              setNotice(msg);
              setUser(null);
            }}
          />
        ) : (
          <Login
            key={mode}
            initialMode={mode}
            notice={notice}
            onDone={(u) => {
              setNotice(null);
              setMode('login'); // 初始化完成後，之後登出 / 過期都回到一般登入
              setUser(u);
            }}
          />
        )}
      </ConfirmProvider>
    </div>
  );
}

function Shell({ user, onLoggedOut }: { user: AdminUser; onLoggedOut: (msg: string) => void }) {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const confirm = useConfirm();

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  function go(t: Tab) {
    setTab(t);
    history.replaceState(null, '', `${location.pathname}#${t}`);
  }

  async function logout() {
    if (!(await confirm({ title: '登出', message: '確定要登出嗎？（信任裝置不會被移除）', confirmLabel: '登出' }))) return;
    try {
      await adminApi.logout();
    } catch {
      /* 無論如何都回到登入畫面 */
    }
    onLoggedOut('已登出');
  }

  return (
    <div className="adm-shell">
      <header className="adm-header">
        <div className="adm-brand">
          <BrandMark size={24} /> yt2MIDI <span>管理後台</span>
        </div>
        <div className="adm-user">
          <span className="adm-muted">{user.username}</span>
          <a href="/" className="adm-btn small">
            回到網站
          </a>
          <button className="adm-btn small" onClick={logout}>
            登出
          </button>
        </div>
      </header>
      <nav className="adm-tabs" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => go(k)}>
            {label}
          </button>
        ))}
      </nav>
      <main className="adm-main">
        {tab === 'overview' && <Overview />}
        {tab === 'reports' && <Reports />}
        {tab === 'blocklist' && <Blocklist />}
        {tab === 'featured' && <Featured />}
        {tab === 'cache' && <CacheTab />}
        {tab === 'settings' && <Settings />}
        {tab === 'audit' && <Audit />}
        {tab === 'users' && <Users me={user} />}
        {tab === 'account' && <Account me={user} onLoggedOut={onLoggedOut} />}
      </main>
    </div>
  );
}
