import { useEffect, useState } from 'react';
import { useMessages } from '../i18n';
import { accountDate, unlinkErrorMessage } from './accountText';
import { accountMessages } from './messages';
import { ProviderIcon } from './providerIcon';
import { signinMessages } from './signin.messages';
import { providerName } from './signinText';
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

/** 取消連結的結果；換語言時才組成文字 */
type Toast = { ok: true; provider: string } | { ok: false; status: number; code?: string };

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
  const t = useMessages(accountMessages);
  const { closeNotice } = useMessages(signinMessages);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const linked = new Set(identities.map((i) => i.provider));
  const notLinked = providers.filter((p) => !linked.has(p));
  const onlyOne = identities.length <= 1;

  useEffect(() => {
    if (!toast?.ok) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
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
              {accountDate(i.createdAt) && <span className="muted small">　{t.linkedOn(accountDate(i.createdAt))}</span>}
            </span>
            <button
              type="button"
              className="btn small"
              disabled={onlyOne}
              aria-label={t.unlinkLabel(providerName(i.provider))}
              aria-describedby={onlyOne ? 'acct-last-identity' : undefined}
              onClick={() => setConfirming(i.provider)}
            >
              {t.unlink}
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
              <span className="muted small">　{t.notLinked}</span>
            </span>
            <a className="btn small" href={linkUrl(p)} aria-label={t.linkLabel(providerName(p))}>
              {t.link}
            </a>
          </li>
        ))}
      </ul>
      {onlyOne && (
        <p id="acct-last-identity" className="muted small">
          {t.onlyMethod}
        </p>
      )}
      {notLinked.length > 0 && (
        <p className="muted small">{t.linkHelp}</p>
      )}

      {confirming && (
        <UnlinkDialog
          provider={confirming}
          onClose={() => setConfirming(null)}
          onDone={(result) => {
            setConfirming(null);
            setToast(result);
            if (result.ok) onChanged();
          }}
        />
      )}
      {toast && (
        <div className={`acct-toast acct-toast-page${toast.ok ? '' : ' error'}`} role={toast.ok ? 'status' : 'alert'}>
          <span>{toast.ok ? t.unlinked(providerName(toast.provider)) : unlinkErrorMessage(toast.status, toast.code)}</span>
          <button type="button" className="acct-toast-close" aria-label={closeNotice} onClick={() => setToast(null)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </>
  );
}

function UnlinkDialog({ provider, onClose, onDone }: { provider: string; onClose: () => void; onDone: (t: Toast) => void }) {
  const t = useMessages(accountMessages);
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
    if (status === 204 || status === 200) onDone({ ok: true, provider });
    else onDone({ ok: false, status, code });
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
        <h2 id="acct-unlink-title">{t.unlinkLabel(name)}</h2>
        <p>{t.unlinkText(name)}</p>
        <p className="muted small">{t.unlinkNote(name)}</p>
        <div className="actions">
          <button type="button" onClick={onClose} disabled={busy} autoFocus>
            {t.cancel}
          </button>
          <button type="button" className="acct-danger-solid" onClick={onConfirm} disabled={busy}>
            {busy ? t.working : t.unlink}
          </button>
        </div>
      </div>
    </div>
  );
}
