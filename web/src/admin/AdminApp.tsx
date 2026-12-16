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
import { Accounts } from './tabs/Accounts';
import { Settings } from './tabs/Settings';
import { Audit } from './tabs/Audit';
import { Users } from './tabs/Users';
import { Account } from './tabs/Account';
import { TABS, type Tab } from './nav';

function tabFromHash(): Tab {
  const h = location.hash.replace(/^#/, '');
  return TABS.find((t) => t.key === h)?.key ?? 'overview';
}

/** /admin 期間加上 noindex，離開時移除 */
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    const prevTitle = document.title;
    document.title = '管理後台 — Arpeglow';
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
  const [openReports, setOpenReports] = useState<number | null>(null);
  const confirm = useConfirm();

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  // 側邊欄「檢舉」的待處理數量：每次切換分頁時更新（處理完檢舉、切到別頁就會變少）
  useEffect(() => {
    let alive = true;
    adminApi
      .reports('open')
      .then((r) => alive && setOpenReports(r.items.length))
      .catch(() => alive && setOpenReports(null));
    return () => {
      alive = false;
    };
  }, [tab]);

  function go(t: Tab) {
    setTab(t);
    history.replaceState(null, '', `${location.pathname}#${t}`);
    scrollTo({ top: 0 });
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

  const groups = [...new Set(TABS.map((t) => t.group))];

  return (
    <div className="adm-shell">
      <aside className="adm-side">
        <div className="adm-brand">
          <BrandMark size={24} /> Arpeglow <span>管理後台</span>
        </div>
        <nav className="adm-nav" aria-label="後台分頁">
          {groups.map((g) => (
            <div key={g} className="adm-nav-group">
              <div className="adm-nav-label">{g}</div>
              {TABS.filter((t) => t.group === g).map((t) => (
                <button
                  key={t.key}
                  aria-current={tab === t.key ? 'page' : undefined}
                  className={tab === t.key ? 'active' : ''}
                  onClick={() => go(t.key)}
                >
                  <span className="adm-nav-icon" aria-hidden>
                    {t.icon}
                  </span>
                  <span className="adm-nav-text">{t.label}</span>
                  {t.key === 'reports' && !!openReports && (
                    <span className="adm-nav-badge" title={`${openReports} 筆待處理`}>
                      {openReports}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="adm-side-foot">
          <div className="adm-me">
            <span className="adm-avatar" aria-hidden>
              {user.username.slice(0, 1).toUpperCase()}
            </span>
            <span className="adm-break">{user.username}</span>
          </div>
          <div className="adm-row">
            <a href="/" className="adm-btn small">
              回到網站
            </a>
            <button className="adm-btn small" onClick={logout}>
              登出
            </button>
          </div>
        </div>
      </aside>
      <main className="adm-main">
        {tab === 'overview' && <Overview onGo={go} openReports={openReports} />}
        {tab === 'reports' && <Reports />}
        {tab === 'blocklist' && <Blocklist />}
        {tab === 'featured' && <Featured />}
        {tab === 'accounts' && <Accounts />}
        {tab === 'cache' && <CacheTab />}
        {tab === 'settings' && <Settings />}
        {tab === 'audit' && <Audit />}
        {tab === 'users' && <Users me={user} />}
        {tab === 'account' && <Account me={user} onLoggedOut={onLoggedOut} />}
      </main>
    </div>
  );
}
