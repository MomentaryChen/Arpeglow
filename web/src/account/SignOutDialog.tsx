import { useEffect, useState } from 'react';
import { useMessages } from '../i18n';
import { SIGN_OUT_FAILED, signOut } from './session';
import { signOutMessages } from './signOut.messages';

/**
 * 登出對話框（docs/account-sync-design.md §7.5）：兩個選擇
 *   - 登出，保留這台裝置上的資料（資料變回匿名，下次登入時再收進帳號）
 *   - 登出並清除這台裝置上的資料（共用電腦用）
 */
export default function SignOutDialog({ onClose }: { onClose: () => void }) {
  const t = useMessages(signOutMessages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<keyof typeof t.errors | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function run(clearDevice: boolean) {
    setBusy(true);
    setError(null);
    try {
      await signOut({ clearDevice });
      onClose();
    } catch (err) {
      setBusy(false);
      // signOut 先登出伺服器再清除裝置：清除失敗時其實已經登出了
      const msg = err instanceof Error ? err.message : '';
      setError(clearDevice && !msg.startsWith(SIGN_OUT_FAILED) ? 'clearFailed' : 'signOutFailed');
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal acct-dialog" role="dialog" aria-modal="true" aria-labelledby="acct-signout-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="acct-signout-title">{t.title}</h2>
        <p>{t.question}</p>
        <div className="acct-choices">
          <button type="button" className="acct-choice" disabled={busy} onClick={() => run(false)} autoFocus>
            <strong>{t.keep}</strong>
            <span className="muted small">{t.keepDetail}</span>
          </button>
          <button type="button" className="acct-choice danger" disabled={busy} onClick={() => run(true)}>
            <strong>{t.clear}</strong>
            <span className="muted small">{t.clearDetail}</span>
          </button>
        </div>
        {error && (
          <p className="error-text small" role="alert">
            {t.errors[error]}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={onClose} disabled={busy}>
            {t.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}
