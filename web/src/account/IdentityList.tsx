import { useEffect, useState } from 'react';
import { formatDate, providerName, unlinkErrorMessage } from './messages';
import { ProviderIcon } from './providerIcon';
import { Icon } from '../components/Icon';

/**
 * 帳號頁的「登入方式」清單（docs/account-sync-design.md §5.5，G7）：只在帳號頁的 chunk 裡，不進首頁入口。
 * - 已連結的：顯示連結日期與「取消連結」（唯一的一個不能取消，按鈕停用並說明原因；取消前要確認）
 * - 啟用中但還沒連結的：「連結」→ 整頁導到 /api/auth/:provider/start?link=1&returnTo=/account，
 *   回來時 #signin=…&link=… 由 session.ts / AccountMenu 顯示結果
 * 每個 provider 最多連結一個身分（伺服器以 provider 為單位取消連結）。
 */

export interface Identity {
  provider: string;
  createdAt: string;
}

type Toast = { ok: boolean; text: string };

/** 連結的網址（同站路徑；伺服器會再檢查 returnTo） */
export const linkUrl = (provider: string, returnTo = '/account') =>
  `/api/auth/${encodeURIComponent(provider)}/start?${new URLSearchParams({ link: '1', returnTo })}`;

export default function IdentityList({
  identities,
  providers,
  onChanged,
}: {
  identities: Identity[];
  /** 啟用中的 provider（/api/config） */
  providers: readonly string[];
  /** 取消連結成功後重新讀取帳號資料 */
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const linked = new Set(identities.map((i) => i.provider));
  const notLinked = providers.filter((p) => !linked.has(p));
  const onlyOne = identities.length <= 1;

  useEffect(() => {
    if (!toast?.ok) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <>
      <ul className="acct-identities" data-testid="acct-identities">
        {identities.map((i) => (
          <li key={i.provider} className="acct-identity">
            <span>
              <strong className="acct-provider-name">
                <ProviderIcon id={i.provider} />
                {providerName(i.provider)}
              </strong>
              {formatDate(i.createdAt) && <span className="muted small">　{formatDate(i.createdAt)} 連結</span>}
            </span>
            <button
              type="button"
              className="btn small"
              disabled={onlyOne}
              aria-label={`取消連結 ${providerName(i.provider)}`}
              aria-describedby={onlyOne ? 'acct-last-identity' : undefined}
              onClick={() => setConfirming(i.provider)}
            >
              取消連結
            </button>
          </li>
        ))}
        {notLinked.map((p) => (
          <li key={p} className="acct-identity">
            <span>
              <strong className="acct-provider-name">
                <ProviderIcon id={p} />
                {providerName(p)}
              </strong>
              <span className="muted small">　尚未連結</span>
            </span>
            <a className="btn small" href={linkUrl(p)} aria-label={`連結 ${providerName(p)}`}>
              連結
            </a>
          </li>
        ))}
      </ul>
      {onlyOne && (
        <p id="acct-last-identity" className="muted small">
          這是目前唯一的登入方式，不能取消連結；先連結另一種登入方式才能取消。
        </p>
      )}
      {notLinked.length > 0 && (
        <p className="muted small">連結其他登入方式後，用任何一個登入都會進到同一個帳號。已經用來建立其他帳號的登入方式不能連結（不會合併帳號）。</p>
      )}

      {confirming && (
        <UnlinkDialog
          provider={confirming}
          onClose={() => setConfirming(null)}
          onDone={(t) => {
            setConfirming(null);
            setToast(t);
            if (t.ok) onChanged();
          }}
        />
      )}
      {toast && (
        <div className={`acct-toast acct-toast-page${toast.ok ? '' : ' error'}`} role={toast.ok ? 'status' : 'alert'}>
          <span>{toast.text}</span>
          <button type="button" className="acct-toast-close" aria-label="關閉提示" onClick={() => setToast(null)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </>
  );
}

function UnlinkDialog({ provider, onClose, onDone }: { provider: string; onClose: () => void; onDone: (t: Toast) => void }) {
  const [busy, setBusy] = useState(false);
  const name = providerName(provider);

  async function onConfirm() {
    if (busy) return;
    setBusy(true);
    let status = 0;
    let code: string | undefined;
    try {
      // 沒有 body：CSRF 只檢查 Origin（瀏覽器自動帶）
      const res = await fetch(`/api/account/identities/${encodeURIComponent(provider)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      status = res.status;
      if (!res.ok) code = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
    } catch {
      status = 0;
    }
    setBusy(false);
    if (status === 204 || status === 200) onDone({ ok: true, text: `已取消連結 ${name}。` });
    else onDone({ ok: false, text: unlinkErrorMessage(status, code) });
  }

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="modal acct-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acct-unlink-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && !busy && onClose()}
      >
        <h2 id="acct-unlink-title">取消連結 {name}</h2>
        <p>取消後就不能再用這個 {name} 帳號登入這個帳號，雲端上的資料不受影響。已經登入的裝置會保持登入。</p>
        <p className="muted small">之後再用這個 {name} 帳號登入，會建立一個新的空帳號。</p>
        <div className="actions">
          <button type="button" onClick={onClose} disabled={busy} autoFocus>
            取消
          </button>
          <button type="button" className="acct-danger-solid" onClick={onConfirm} disabled={busy}>
            {busy ? '處理中…' : '取消連結'}
          </button>
        </div>
      </div>
    </div>
  );
}
