import { useEffect, useState, type FormEvent } from 'react';
import { navigate } from '../router';
import { clearDevice, refreshAccount, signIn, useAccount } from './session';
import { DELETE_CONFIRM_WORD, formatBytes, formatDate, signInLabel } from './messages';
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
        <h1>帳號</h1>
        <p className="muted">
          {navigator.onLine ? '這個網站目前沒有開放登入。不登入一樣可以使用所有功能。' : '目前離線，連上網路後才能登入或查看帳號。'}
        </p>
      </section>
    );
  }

  if (account.status === 'signedOut') {
    return (
      <section className="legal acct-page">
        <h1>帳號</h1>
        <p>你還沒有登入。</p>
        <p className="muted">登入是選用的，只用來在不同裝置之間同步你的資料。不登入一樣可以使用所有功能。</p>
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
        帳號
      </h1>
      {load.state === 'loading' && <p className="muted">載入中…</p>}
      {load.state === 'error' && <p className="error">帳號資料載入失敗，請稍後重新整理。</p>}

      {me && (
        <>
          <h2>登入方式</h2>
          <IdentityList
            identities={me.account.identities}
            providers={account.providers}
            onChanged={() => {
              setReload((n) => n + 1);
              void refreshAccount(); // 帳號選單上的登入方式跟著更新
            }}
          />
          <p className="muted small">
            帳號建立於 {formatDate(me.account.createdAt)}。本站只向登入服務取得一組代號，不會取得你的 e-mail、名字或大頭貼；頭像是依帳號代號自動產生的圖案。
          </p>

          <h2>雲端空間</h2>
          <p>
            已使用 {formatBytes(me.usage.bytes)}，上限 {formatBytes(me.usage.quota)}。
          </p>
        </>
      )}

      {me && <AccountNotices accountId={me.account.id} />}

      <h2>匯出資料</h2>
      <p>下載這個帳號在雲端上的所有資料（同步的和弦譜、曲子、練習紀錄等），格式是 NDJSON。</p>
      <div className="acct-row">
        <a className="btn" href="/api/account/export" download>
          匯出我的資料
        </a>
      </div>

      <h2>登出</h2>
      <p>登出時可以選擇保留或清除這台裝置上的資料。</p>
      <div className="acct-row">
        <button type="button" className="btn" onClick={() => setSigningOut(true)}>
          登出…
        </button>
      </div>

      <h2>刪除帳號</h2>
      <p>刪除帳號會永久刪除雲端上屬於這個帳號的所有資料，包括同步的資料與帳號的練習紀錄，無法復原。</p>
      <div className="acct-row">
        <button type="button" className="btn danger" onClick={() => setDeleting(true)}>
          刪除帳號…
        </button>
      </div>

      {signingOut && <SignOutDialog onClose={() => setSigningOut(false)} />}
      {deleting && <DeleteAccountDialog onClose={() => setDeleting(false)} />}
    </section>
  );
}

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = word.trim() === DELETE_CONFIRM_WORD;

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
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
    } catch {
      setBusy(false);
      setError('刪除失敗，請確認網路連線後再試一次。');
      return;
    }
    if (!res.ok) {
      setBusy(false);
      setError(
        res.status === 401
          ? '登入已經過期，請重新登入後再刪除。'
          : res.status === 404
            ? '目前還不能刪除帳號，請稍後再試。'
            : `刪除失敗（${res.status}），請稍後再試。`,
      );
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
        <h2 id="acct-delete-title">刪除帳號</h2>
        <p>
          這會<strong>永久刪除</strong>雲端上屬於這個帳號的所有資料，並清除這台裝置上的資料。其他裝置上還沒刪掉的資料會留在那些裝置上。
        </p>
        <label className="field">
          請輸入「{DELETE_CONFIRM_WORD}」確認
          <input value={word} onChange={(e) => setWord(e.target.value)} autoFocus autoComplete="off" disabled={busy} />
        </label>
        {error && (
          <p className="error-text small" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="submit" className="acct-danger-solid" disabled={!ready || busy}>
            {busy ? '刪除中…' : '永久刪除帳號'}
          </button>
        </div>
      </form>
    </div>
  );
}
