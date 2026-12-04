import { useState, type FormEvent } from 'react';
import { adminApi } from '../api';
import type { AdminUser } from '../types';
import { ErrorBox, OneTimeSecret, errorText, fmtTime, useConfirm, useLoad } from '../ui';

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;

export function Users({ me }: { me: AdminUser }) {
  const list = useLoad(() => adminApi.users(), []);
  const confirm = useConfirm();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ title: string; username: string; password: string } | null>(null);

  const name = username.trim().toLowerCase();
  const validName = USERNAME_RE.test(name);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!validName || busy) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const r = await adminApi.createUser(name);
      setUsername('');
      setSecret({ title: '已新增管理員', username: r.user.username, password: r.initialPassword });
      void list.reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function act(u: AdminUser, kind: 'disable' | 'enable' | 'reset-totp' | 'reset-password' | 'unlock') {
    const texts = {
      disable: ['停用管理員', `停用「${u.username}」？對方會立即被登出，所有信任裝置也會失效。`, '停用', true],
      enable: ['啟用管理員', `重新啟用「${u.username}」？`, '啟用', false],
      'reset-totp': [
        '重設兩步驟驗證',
        `重設「${u.username}」的兩步驟驗證？對方會被登出、信任裝置失效，下次登入時要重新掃 QR code。`,
        '重設',
        true,
      ],
      'reset-password': [
        '重設密碼',
        `重設「${u.username}」的密碼？會產生新的隨機密碼（只顯示一次），對方會被登出、信任裝置失效。`,
        '重設密碼',
        true,
      ],
      unlock: ['解除鎖定', `清除「${u.username}」的登入失敗次數並解除鎖定？`, '解除鎖定', false],
    } as const;
    const [title, message, confirmLabel, danger] = texts[kind];
    if (!(await confirm({ title, message, confirmLabel, danger }))) return;
    setError(null);
    setMsg(null);
    try {
      if (kind === 'reset-password') {
        const r = await adminApi.resetUserPassword(u.id);
        setSecret({ title: '已重設密碼', username: u.username, password: r.initialPassword });
      } else {
        await adminApi.userAction(u.id, kind);
        setMsg(`已${confirmLabel}：${u.username}`);
      }
      void list.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  const now = Date.now();
  return (
    <div className="adm-stack">
      <div className="adm-toolbar">
        <h2>管理員</h2>
        <button className="adm-btn" onClick={() => void list.reload()}>
          重新整理
        </button>
      </div>
      <form className="adm-panel adm-inline-form" onSubmit={create}>
        <label className="adm-field grow">
          <span>新增管理員帳號（3–32 字，小寫英數與 _ . -）</span>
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
          {busy ? '新增中…' : '新增'}
        </button>
      </form>
      <p className="adm-muted adm-small adm-tight">所有管理員的權限相同。新帳號會產生一組隨機初始密碼，只顯示一次。</p>
      {msg && <div className="adm-info">{msg}</div>}
      <ErrorBox>{error}</ErrorBox>
      <ErrorBox>{list.error}</ErrorBox>
      {list.loading && !list.data && <div className="adm-muted">載入中…</div>}
      {list.data && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>帳號</th>
                <th>狀態</th>
                <th>最後登入</th>
                <th>建立</th>
                <th>操作</th>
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
                      {self && <span className="adm-tag"> 你</span>}
                    </td>
                    <td>
                      <div className="adm-tags">
                        {u.disabled ? <span className="adm-tag bad">已停用</span> : <span className="adm-tag ok">啟用中</span>}
                        {!u.totpEnabled && <span className="adm-tag warn">尚未設定 TOTP</span>}
                        {locked && <span className="adm-tag bad">鎖定至 {fmtTime(u.lockedUntil)}</span>}
                      </div>
                    </td>
                    <td className="adm-nowrap">{fmtTime(u.lastLoginAt)}</td>
                    <td className="adm-nowrap">
                      {fmtTime(u.createdAt)}
                      {u.createdBy && <div className="adm-small adm-muted">由 {u.createdBy}</div>}
                    </td>
                    <td>
                      <div className="adm-actions">
                        {u.disabled ? (
                          <button className="adm-btn small" onClick={() => act(u, 'enable')}>
                            啟用
                          </button>
                        ) : (
                          !self && (
                            <button className="adm-btn small danger" onClick={() => act(u, 'disable')}>
                              停用
                            </button>
                          )
                        )}
                        {!self && (
                          <>
                            <button className="adm-btn small" onClick={() => act(u, 'reset-password')}>
                              重設密碼
                            </button>
                            <button className="adm-btn small" onClick={() => act(u, 'reset-totp')}>
                              重設 TOTP
                            </button>
                          </>
                        )}
                        {locked && (
                          <button className="adm-btn small" onClick={() => act(u, 'unlock')}>
                            解除鎖定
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
      <p className="adm-muted adm-small">要修改自己的密碼請到「我的帳號」。</p>
      {secret && (
        <OneTimeSecret title={secret.title} username={secret.username} secret={secret.password} onClose={() => setSecret(null)} />
      )}
    </div>
  );
}
