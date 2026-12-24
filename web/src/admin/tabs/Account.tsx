import { useState, type FormEvent } from 'react';
import { getMessages } from '../../i18n';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi, AdminApiError, notifySessionLost } from '../api';
import type { AdminUser, TrustedDevice } from '../types';
import { PageHeader, ErrorBox, fmtTime, useConfirm, useLoad } from '../ui';

const MIN_PASSWORD = 12;

/** 把 User-Agent 摘要成「Chrome · Windows」 */
function uaSummary(ua: string | null): string {
  if (!ua) return getMessages(adminMessages).unknownDevice;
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

export function Account({ me, onLoggedOut }: { me: AdminUser; onLoggedOut: () => void }) {
  const t = useMessages(adminMessages);
  const confirm = useConfirm();
  const devices = useLoad(() => adminApi.devices(), []);
  const [devError, setDevError] = useState<unknown>(null);

  async function revoke(d: TrustedDevice | 'all', current: boolean) {
    const ok = await confirm(
      d === 'all'
        ? {
            title: t.revokeAllTitle,
            message: t.revokeAllConfirm,
            confirmLabel: t.revokeAll,
            danger: true,
          }
        : {
            title: t.revokeTitle,
            message: t.revokeConfirm(uaSummary(d.userAgent), current),
            confirmLabel: t.revoke,
            danger: true,
          },
    );
    if (!ok) return;
    setDevError(null);
    try {
      await adminApi.revokeDevice(d === 'all' ? 'all' : d.id);
      void devices.reload();
    } catch (e) {
      setDevError(e);
    }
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

  const items = devices.data?.items ?? [];
  const now = Date.now();
  return (
    <div className="adm-stack">
      <PageHeader tab="account">
        <button className="adm-btn" onClick={logout}>
          {t.signOut}
        </button>
      </PageHeader>
      <section className="adm-panel">
        <div className="adm-kv">
          <span>{t.username}</span>
          <b>{me.username}</b>
          <span>{t.lastSignIn}</span>
          <span>{fmtTime(me.lastLoginAt)}</span>
          <span>{t.createdAt}</span>
          <span>{fmtTime(me.createdAt)}</span>
        </div>
      </section>

      <ChangePassword onChanged={() => void devices.reload()} />

      <section className="adm-panel">
        <div className="adm-toolbar">
          <h3>{t.devices}</h3>
          {items.length > 0 && (
            <button className="adm-btn small danger" onClick={() => revoke('all', false)}>
              {t.revokeAll}
            </button>
          )}
        </div>
        <p className="adm-muted adm-small adm-tight">{t.devicesHelp}</p>
        <ErrorBox error={devices.error} />
        <ErrorBox error={devError} />
        {devices.loading && !devices.data && <div className="adm-muted">{t.loading}</div>}
        {devices.data && items.length === 0 && <div className="adm-empty">{t.devicesEmpty}</div>}
        {items.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>{t.device}</th>
                  <th>IP</th>
                  <th>{t.created}</th>
                  <th>{t.lastUsed}</th>
                  <th>{t.expires}</th>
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
                        {current && <span className="adm-tag ok"> {t.thisDevice}</span>}
                      </td>
                      <td className="adm-nowrap">{d.ip ?? ''}</td>
                      <td className="adm-nowrap">{fmtTime(d.createdAt)}</td>
                      <td className="adm-nowrap">{fmtTime(d.lastUsedAt)}</td>
                      <td className="adm-nowrap">
                        {fmtTime(d.expiresAt)}
                        {expired && <span className="adm-tag"> {t.expired}</span>}
                      </td>
                      <td>
                        <button className="adm-btn small" onClick={() => revoke(d, current)}>
                          {t.revoke}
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
  const t = useMessages(adminMessages);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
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
      // 目前密碼錯誤是 400 INVALID_CURRENT_PASSWORD；401 一律代表登入過期
      if (err instanceof AdminApiError && err.status === 401) notifySessionLost();
      else setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="adm-panel adm-form" onSubmit={submit}>
      <h3>{t.changePassword}</h3>
      <input type="text" autoComplete="username" hidden readOnly />
      <label className="adm-field">
        <span>{t.currentPassword}</span>
        <input className="adm-input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      </label>
      <label className="adm-field">
        <span>{t.newPassword(MIN_PASSWORD)}</span>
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
        <span>{t.newPasswordAgain}</span>
        <input
          className="adm-input"
          type="password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
          aria-invalid={mismatch || undefined}
        />
      </label>
      {tooShort && <div className="adm-small adm-bad">{t.newPasswordTooShort(MIN_PASSWORD)}</div>}
      {mismatch && <div className="adm-small adm-bad">{t.newPasswordMismatch}</div>}
      {next && current && next === current && <div className="adm-small adm-bad">{t.newPasswordSame}</div>}
      <ErrorBox error={error} />
      {done && <div className="adm-info">{t.passwordChanged}</div>}
      <div>
        <button className="adm-btn primary" disabled={!valid || busy}>
          {busy ? t.changingPassword : t.changePassword}
        </button>
      </div>
    </form>
  );
}
