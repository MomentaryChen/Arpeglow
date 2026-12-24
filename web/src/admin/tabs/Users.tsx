import { useState, type FormEvent } from 'react';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi } from '../api';
import type { AdminUser } from '../types';
import { PageHeader, ErrorBox, OneTimeSecret, fmtTime, useConfirm, useLoad } from '../ui';

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;

type Action = 'disable' | 'enable' | 'reset-totp' | 'reset-password' | 'unlock';
/** 會把對方登出的動作，確認按鈕用紅色 */
const DANGER: Action[] = ['disable', 'reset-totp', 'reset-password'];

export function Users({ me }: { me: AdminUser }) {
  const t = useMessages(adminMessages);
  const list = useLoad(() => adminApi.users(), []);
  const confirm = useConfirm();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<{ kind: Exclude<Action, 'reset-password'>; username: string } | null>(null);
  const [secret, setSecret] = useState<{ reset: boolean; username: string; password: string } | null>(null);

  const name = username.trim().toLowerCase();
  const validName = USERNAME_RE.test(name);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!validName || busy) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const r = await adminApi.createUser(name);
      setUsername('');
      setSecret({ reset: false, username: r.user.username, password: r.initialPassword });
      void list.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function act(u: AdminUser, kind: Action) {
    const { title, message, button } = t.userActions[kind];
    if (!(await confirm({ title, message: message(u.username), confirmLabel: button, danger: DANGER.includes(kind) }))) return;
    setError(null);
    setDone(null);
    try {
      if (kind === 'reset-password') {
        const r = await adminApi.resetUserPassword(u.id);
        setSecret({ reset: true, username: u.username, password: r.initialPassword });
      } else {
        await adminApi.userAction(u.id, kind);
        setDone({ kind, username: u.username });
      }
      void list.reload();
    } catch (err) {
      setError(err);
    }
  }

  const now = Date.now();
  return (
    <div className="adm-stack">
      <PageHeader tab="users">
        <button className="adm-btn" onClick={() => void list.reload()}>
          {t.refresh}
        </button>
      </PageHeader>
      <form className="adm-panel adm-inline-form" onSubmit={create}>
        <label className="adm-field grow">
          <span>{t.userNew}</span>
          <input
            className="adm-input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={32}
            aria-invalid={(!!name && !validName) || undefined}
          />
        </label>
        <button className="adm-btn primary" disabled={busy || !validName}>
          {busy ? t.adding : t.userAdd}
        </button>
      </form>
      <p className="adm-muted adm-small adm-tight">{t.usersHelp}</p>
      {done && <div className="adm-info">{t.userActionDone[done.kind](done.username)}</div>}
      <ErrorBox error={error} />
      <ErrorBox error={list.error} />
      {list.loading && !list.data && <div className="adm-muted">{t.loading}</div>}
      {list.data && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>{t.username}</th>
                <th>{t.status}</th>
                <th>{t.lastSignIn}</th>
                <th>{t.created}</th>
                <th>{t.actions}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((u) => {
                const locked = !!u.lockedUntil && new Date(u.lockedUntil).getTime() > now;
                const self = u.id === me.id;
                return (
                  <tr key={u.id} className={u.disabled ? 'adm-dim' : ''}>
                    <td>
                      <b>{u.username}</b>
                      {self && <span className="adm-tag"> {t.you}</span>}
                    </td>
                    <td>
                      <div className="adm-tags">
                        {u.disabled ? <span className="adm-tag bad">{t.userDisabled}</span> : <span className="adm-tag ok">{t.userActive}</span>}
                        {!u.totpEnabled && <span className="adm-tag warn">{t.userNoTotp}</span>}
                        {locked && <span className="adm-tag bad">{t.userLockedUntil(fmtTime(u.lockedUntil))}</span>}
                      </div>
                    </td>
                    <td className="adm-nowrap">{fmtTime(u.lastLoginAt)}</td>
                    <td className="adm-nowrap">
                      {fmtTime(u.createdAt)}
                      {u.createdBy && <div className="adm-small adm-muted">{t.userCreatedBy(u.createdBy)}</div>}
                    </td>
                    <td>
                      <div className="adm-actions">
                        {u.disabled ? (
                          <button className="adm-btn small" onClick={() => act(u, 'enable')}>
                            {t.userActions.enable.button}
                          </button>
                        ) : (
                          !self && (
                            <button className="adm-btn small danger" onClick={() => act(u, 'disable')}>
                              {t.userActions.disable.button}
                            </button>
                          )
                        )}
                        {!self && (
                          <>
                            <button className="adm-btn small" onClick={() => act(u, 'reset-password')}>
                              {t.userActions['reset-password'].button}
                            </button>
                            <button className="adm-btn small" onClick={() => act(u, 'reset-totp')}>
                              {t.userResetTotp}
                            </button>
                          </>
                        )}
                        {locked && (
                          <button className="adm-btn small" onClick={() => act(u, 'unlock')}>
                            {t.userActions.unlock.button}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="adm-muted adm-small">{t.usersOwnPassword}</p>
      {secret && (
        <OneTimeSecret title={secret.reset ? t.userPasswordReset : t.userCreated} username={secret.username} secret={secret.password} onClose={() => setSecret(null)} />
      )}
    </div>
  );
}
