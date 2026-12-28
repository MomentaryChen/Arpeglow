import { useEffect, useState, type FormEvent } from 'react';
import { rich, useMessages } from '../i18n';
import { navigate } from '../router';
import { clearDevice, refreshAccount, signIn, useAccount } from './session';
import { accountDate, deleteErrorMessage, formatBytes } from './accountText';
import { accountMessages } from './messages';
import { signinMessages } from './signin.messages';
import { signInLabel } from './signinText';
import IdentityList from './IdentityList';
import { AccountAvatar } from './avatar';
import SignOutDialog from './SignOutDialog';
import { AccountNotices } from './Notices';

/**
 * 帳號頁（/account，另外打包）：登入方式、雲端空間、匯出資料、登出、刪除帳號。
 * 匯出（GET /api/account/export）由 G2 實作、刪除（POST /api/account/delete）由 G4 實作；這裡只呼叫。
 */

interface Me {
  account: { id: string; createdAt: string; identities: { provider: string; createdAt: string }[] };
  usage: { bytes: number; quota: number };
}

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ok'; me: Me };

export default function AccountPage() {
  const t = useMessages(accountMessages);
  const { optional } = useMessages(signinMessages);
  const account = useAccount();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [signingOut, setSigningOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /** 取消連結後重新讀取 /me */
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (account.status !== 'signedIn') return;
    let alive = true;
    // 取消連結後重新讀取時保留目前的畫面（提示訊息在清單元件裡，不能被卸載）
    setLoad((l) => (reload > 0 && l.state === 'ok' ? l : { state: 'loading' }));
    fetch('/api/account/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(async (r) => {
        if (r.status === 401) {
          // session 已經過期：讓 session.ts 更新狀態，這頁就會改顯示「還沒登入」
          void refreshAccount();
          return;
        }
        if (!r.ok) throw new Error(String(r.status));
        const me = (await r.json()) as Me;
        if (alive) setLoad({ state: 'ok', me });
      })
      .catch(() => alive && setLoad({ state: 'error' }));
    return () => {
      alive = false;
    };
  }, [account.status, account.accountId, reload]);

  if (account.status === 'off') {
    return (
      <section className="legal acct-page">
        <h1>{t.title}</h1>
        <p className="muted">
          {navigator.onLine ? t.signinClosed : t.offline}
        </p>
      </section>
    );
  }

  if (account.status === 'signedOut') {
    return (
      <section className="legal acct-page">
        <h1>{t.title}</h1>
        <p>{t.notSignedIn}</p>
        <p className="muted">{optional}</p>
        <div className="acct-row">
          {account.providers.map((p) => (
            <button key={p} type="button" className="btn primary" onClick={() => signIn(p)}>
              {signInLabel(p)}
            </button>
          ))}
        </div>
      </section>
    );
  }

  const me = load.state === 'ok' ? load.me : null;

  return (
    <section className="legal acct-page">
      <h1 className="acct-title">
        {account.accountId && <AccountAvatar id={account.accountId} size={36} />}
        {t.title}
      </h1>
      {load.state === 'loading' && <p className="muted">{t.loading}</p>}
      {load.state === 'error' && <p className="error">{t.loadFailed}</p>}

      {me && (
        <>
          <h2>{t.methods}</h2>
          <IdentityList
            identities={me.account.identities}
            providers={account.providers}
            onChanged={() => {
              setReload((n) => n + 1);
              void refreshAccount(); // 帳號選單上的登入方式跟著更新
            }}
          />
          <p className="muted small">{t.createdOn(accountDate(me.account.createdAt))}</p>

          <h2>{t.storage}</h2>
          <p>{t.usage(formatBytes(me.usage.bytes), formatBytes(me.usage.quota))}</p>
        </>
      )}

      {me && <AccountNotices accountId={me.account.id} />}

      <h2>{t.exportTitle}</h2>
      <p>{t.exportText}</p>
      <div className="acct-row">
        <a className="btn" href="/api/account/export" download>
          {t.exportButton}
        </a>
      </div>

      <h2>{t.signOutTitle}</h2>
      <p>{t.signOutText}</p>
      <div className="acct-row">
        <button type="button" className="btn" onClick={() => setSigningOut(true)}>
          {t.signOutButton}
        </button>
      </div>

      <h2>{t.deleteTitle}</h2>
      <p>{t.deleteText}</p>
      <div className="acct-row">
        <button type="button" className="btn danger" onClick={() => setDeleting(true)}>
          {t.deleteButton}
        </button>
      </div>

      {signingOut && <SignOutDialog onClose={() => setSigningOut(false)} />}
      {deleting && <DeleteAccountDialog onClose={() => setDeleting(false)} />}
    </section>
  );
}

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const t = useMessages(accountMessages);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  /** 失敗的 HTTP 狀態碼；0 是連不上 */
  const [error, setError] = useState<number | null>(null);
  const ready = word.trim() === t.confirmWord;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    let res: Response;
    try {
      res = await fetch('/api/account/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        // 固定的字，跟介面語言無關；使用者打的字只在畫面上比對
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
    } catch {
      setBusy(false);
      setError(0);
      return;
    }
    if (!res.ok) {
      setBusy(false);
      setError(res.status);
      return;
    }
    // 伺服器已經刪除帳號：清掉這台裝置上的資料，再更新登入狀態
    try {
      await clearDevice();
    } catch {
      // 帳號已經刪除；裝置上沒清掉的資料變成匿名資料，不影響
    }
    await refreshAccount();
    navigate('/');
  }

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <form
        className="modal acct-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acct-delete-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={onSubmit}
      >
        <h2 id="acct-delete-title">{t.deleteTitle}</h2>
        <p>{rich(t.deleteWarning((text) => <strong>{text}</strong>))}</p>
        <label className="field">
          {t.confirmLabel(t.confirmWord)}
          <input value={word} onChange={(e) => setWord(e.target.value)} autoFocus autoComplete="off" disabled={busy} />
        </label>
        {error !== null && (
          <p className="error-text small" role="alert">
            {deleteErrorMessage(error)}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={onClose} disabled={busy}>
            {t.cancel}
          </button>
          <button type="submit" className="acct-danger-solid" disabled={!ready || busy}>
            {busy ? t.deleting : t.deleteForever}
          </button>
        </div>
      </form>
    </div>
  );
}
