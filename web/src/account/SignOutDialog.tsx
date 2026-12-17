import { useEffect, useState } from 'react';
import { signOut } from './session';

/**
 * 登出對話框（docs/account-sync-design.md §7.5）：兩個選擇
 *   - 登出，保留這台裝置上的資料（資料變回匿名，下次登入時再收進帳號）
 *   - 登出並清除這台裝置上的資料（共用電腦用）
 */
export default function SignOutDialog({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError(
        clearDevice && !/^登出失敗/.test(msg)
          ? '已經登出，但這台裝置上的部分資料沒有清除成功。請再按一次「登出並清除」，或到瀏覽器設定清除網站資料。'
          : '登出失敗，請確認網路連線後再試一次。',
      );
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal acct-dialog" role="dialog" aria-modal="true" aria-labelledby="acct-signout-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="acct-signout-title">登出</h2>
        <p>這台裝置上的練習紀錄、和弦譜和曲子要怎麼處理？</p>
        <div className="acct-choices">
          <button type="button" className="acct-choice" disabled={busy} onClick={() => run(false)} autoFocus>
            <strong>登出，保留這台裝置上的資料</strong>
            <span className="muted small">資料留在這台裝置上，不屬於任何帳號；下次登入時會再收進帳號。</span>
          </button>
          <button type="button" className="acct-choice danger" disabled={busy} onClick={() => run(true)}>
            <strong>登出並清除這台裝置上的資料</strong>
            <span className="muted small">適合共用電腦。雲端上的資料不受影響，登入後會再同步回來。</span>
          </button>
        </div>
        {error && (
          <p className="error-text small" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={onClose} disabled={busy}>
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
