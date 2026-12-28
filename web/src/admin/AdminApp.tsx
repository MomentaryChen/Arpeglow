import { useEffect, useRef, useState } from 'react';
import './admin.css';
import { useMessages } from '../i18n';
import { adminMessages } from './messages';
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
import { usePageTitle } from '../pageTitle';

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
    return () => meta.remove();
  }, []);
}

export default function AdminApp() {
  const t = useMessages(adminMessages);
  useNoIndex();
  usePageTitle(t.pageTitle);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [notice, setNotice] = useState<'expired' | 'signedOut' | null>(null);
  const [mode, setMode] = useState<LoginMode>('login');
  // 已經登出後才回來的舊請求（401）不要把「已登出」改成「登入已過期」
  const loggedIn = useRef(false);
  loggedIn.current = !!user;

  useEffect(() => {
    setSessionLostHandler(() => {
      if (!loggedIn.current) return;
      loggedIn.current = false;
      setNotice('expired');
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

  if (checking) return <div className="adm-root adm-center adm-muted">{t.loading}</div>;

  return (
    <div className="adm-root">
      <ConfirmProvider>
        {user ? (
          <Shell
            user={user}
            onLoggedOut={() => {
              loggedIn.current = false;
              setNotice('signedOut');
              setUser(null);
            }}
          />
        ) : (
          <Login
            key={mode}
            initialMode={mode}
            notice={notice && t.notices[notice]}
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

function Shell({ user, onLoggedOut }: { user: AdminUser; onLoggedOut: () => void }) {
  const t = useMessages(adminMessages);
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

  function go(next: Tab) {
    setTab(next);
    history.replaceState(null, '', `${location.pathname}#${next}`);
    scrollTo({ top: 0 });
  }

  async function logout() {
    if (!(await confirm({ title: t.signOut, message: t.signOutConfirm, confirmLabel: t.signOut }))) return;
    try {
      await adminApi.logout();
    } catch {
      /* 無論如何都回到登入畫面 */
    }
    onLoggedOut();
  }

  const groups = [...new Set(TABS.map((x) => x.group))];

  return (
    <div className="adm-shell">
      <aside className="adm-side">
        <div className="adm-brand">
          <BrandMark size={24} /> Arpeglow <span>{t.brand}</span>
        </div>
        <nav className="adm-nav" aria-label={t.nav}>
          {groups.map((g) => (
            <div key={g} className="adm-nav-group">
              <div className="adm-nav-label">{t.navGroups[g]}</div>
              {TABS.filter((x) => x.group === g).map((x) => (
                <button
                  key={x.key}
                  aria-current={tab === x.key ? 'page' : undefined}
                  className={tab === x.key ? 'active' : ''}
                  onClick={() => go(x.key)}
                >
                  <span className="adm-nav-icon" aria-hidden>
                    {x.icon}
                  </span>
                  <span className="adm-nav-text">{t.tabs[x.key].label}</span>
                  {x.key === 'reports' && !!openReports && (
                    <span className="adm-nav-badge" title={t.openReportsBadge(openReports)}>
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
              {t.backToSite}
            </a>
            <button className="adm-btn small" onClick={logout}>
              {t.signOut}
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
