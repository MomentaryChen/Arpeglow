import { useState, type FormEvent } from 'react';
import { adminApi, AdminApiError, notifySessionLost } from '../api';
import type { AdminUser, TrustedDevice } from '../types';
import { ErrorBox, errorText, fmtTime, useConfirm, useLoad } from '../ui';

const MIN_PASSWORD = 12;

/** 把 User-Agent 摘要成「Chrome · Windows」 */
function uaSummary(ua: string | null): string {
  if (!ua) return '未知裝置';
  const browser =
    /Edg\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : '';
  const os =
    /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
    : /Linux/.test(ua) ? 'Linux'
    : '';
  return [browser, os].filter(Boolean).join(' · ') || ua.slice(0, 60);
}

export function Account({ me, onLoggedOut }: { me: AdminUser; onLoggedOut: (msg: string) => void }) {
  const confirm = useConfirm();
  const devices = useLoad(() => adminApi.devices(), []);
  const [devError, setDevError] = useState<string | null>(null);

  async function revoke(d: TrustedDevice | 'all', current: boolean) {
    const ok = await confirm(
      d === 'all'
        ? {
            title: '撤銷全部信任裝置',
            message: '撤銷後，所有裝置下次登入都需要輸入兩步驟驗證碼（目前的登入不受影響）。',
            confirmLabel: '全部撤銷',
            danger: true,
          }
        : {
            title: '撤銷信任裝置',
            message: `撤銷「${uaSummary(d.userAgent)}」${current ? '（這台裝置）' : ''}？該裝置下次登入需要輸入兩步驟驗證碼。`,
            confirmLabel: '撤銷',
            danger: true,
          },
    );
    if (!ok) return;
    setDevError(null);
    try {
      await adminApi.revokeDevice(d === 'all' ? 'all' : d.id);
      void devices.reload();
    } catch (e) {
      setDevError(errorText(e));
    }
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

  const items = devices.data?.items ?? [];
  const now = Date.now();
  return (
    <div className="adm-stack">
      <div className="adm-toolbar">
        <h2>我的帳號</h2>
        <button className="adm-btn" onClick={logout}>
          登出
        </button>
      </div>
      <section className="adm-panel">
        <div className="adm-kv">
          <span>帳號</span>
          <b>{me.username}</b>
          <span>最後登入</span>
          <span>{fmtTime(me.lastLoginAt)}</span>
          <span>建立時間</span>
          <span>{fmtTime(me.createdAt)}</span>
        </div>
      </section>

      <ChangePassword onChanged={() => void devices.reload()} />

      <section className="adm-panel">
        <div className="adm-toolbar">
          <h3>信任裝置</h3>
          {items.length > 0 && (
            <button className="adm-btn small danger" onClick={() => revoke('all', false)}>
              全部撤銷
            </button>
          )}
        </div>
        <p className="adm-muted adm-small adm-tight">
          登入時勾選「記住這台裝置 90 天」的裝置，在期限內只需要帳號密碼。改密碼、重設兩步驟驗證或帳號停用時會全部失效。
        </p>
        <ErrorBox>{devices.error}</ErrorBox>
        <ErrorBox>{devError}</ErrorBox>
        {devices.loading && !devices.data && <div className="adm-muted">載入中…</div>}
        {devices.data && items.length === 0 && <div className="adm-empty">沒有信任裝置</div>}
        {items.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>裝置</th>
                  <th>IP</th>
                  <th>建立</th>
                  <th>最後使用</th>
                  <th>到期</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((d) => {
                  const current = d.id === devices.data?.currentId;
                  const expired = new Date(d.expiresAt).getTime() <= now;
                  return (
                    <tr key={d.id} className={expired ? 'adm-dim' : ''}>
                      <td title={d.userAgent ?? ''}>
                        {uaSummary(d.userAgent)}
                        {current && <span className="adm-tag ok"> 這台裝置</span>}
                      </td>
                      <td className="adm-nowrap">{d.ip ?? ''}</td>
                      <td className="adm-nowrap">{fmtTime(d.createdAt)}</td>
                      <td className="adm-nowrap">{fmtTime(d.lastUsedAt)}</td>
                      <td className="adm-nowrap">
                        {fmtTime(d.expiresAt)}
                        {expired && <span className="adm-tag"> 已過期</span>}
                      </td>
                      <td>
                        <button className="adm-btn small" onClick={() => revoke(d, current)}>
                          撤銷
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ChangePassword({ onChanged }: { onChanged: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const tooShort = next.length > 0 && next.length < MIN_PASSWORD;
  const mismatch = again.length > 0 && next !== again;
  const valid = !!current && next.length >= MIN_PASSWORD && next === again && next !== current;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await adminApi.changePassword(current, next);
      setCurrent('');
      setNext('');
      setAgain('');
      setDone(true);
      onChanged();
    } catch (err) {
      // 這支 API 的 401 通常代表目前密碼錯誤；UNAUTHORIZED 才是登入過期
      if (err instanceof AdminApiError && err.status === 401 && err.code === 'UNAUTHORIZED') notifySessionLost();
      else setError(err instanceof AdminApiError && err.status === 401 ? '目前的密碼不正確' : errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="adm-panel adm-form" onSubmit={submit}>
      <h3>修改密碼</h3>
      <input type="text" autoComplete="username" hidden readOnly />
      <label className="adm-field">
        <span>目前的密碼</span>
        <input className="adm-input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      </label>
      <label className="adm-field">
        <span>新密碼（至少 {MIN_PASSWORD} 字）</span>
        <input
          className="adm-input"
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          aria-invalid={tooShort || undefined}
        />
      </label>
      <label className="adm-field">
        <span>再輸入一次新密碼</span>
        <input
          className="adm-input"
          type="password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
          aria-invalid={mismatch || undefined}
        />
      </label>
      {tooShort && <div className="adm-small adm-bad">新密碼至少需要 {MIN_PASSWORD} 字</div>}
      {mismatch && <div className="adm-small adm-bad">兩次輸入的新密碼不一樣</div>}
      {next && current && next === current && <div className="adm-small adm-bad">新密碼不能和目前的密碼相同</div>}
      <ErrorBox>{error}</ErrorBox>
      {done && <div className="adm-info">密碼已修改。其他已登入的工作階段與所有信任裝置都已失效。</div>}
      <div>
        <button className="adm-btn primary" disabled={!valid || busy}>
          {busy ? '修改中…' : '修改密碼'}
        </button>
      </div>
    </form>
  );
}
