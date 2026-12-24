import { useEffect, useState } from 'react';
import { ApiError, checkLink } from '../api';
import type { ExtractedLink, LinkCheck } from '../types';
import { Icon } from './Icon';

const isWebUrl = (u: string) => /^https?:\/\//i.test(u);

/**
 * 離開本站確認：點連結時先由後端檢查（靜態規則 + 展開短網址 + 封鎖清單），
 * 顯示真正的目的地與警告，使用者確認後才前往「檢查過的最終網址」。
 */
export function LinkGate({
  link,
  onGo,
  onReport,
  onClose,
}: {
  link: ExtractedLink;
  onGo: () => void;
  onReport: () => void;
  onClose: () => void;
}) {
  const [check, setCheck] = useState<LinkCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    checkLink(link.url, ctrl.signal)
      .then(setCheck)
      .catch((e) => {
        if (e.name === 'AbortError') return;
        setError(e instanceof ApiError ? e.message : '無法連線到伺服器');
      });
    return () => ctrl.abort();
  }, [link.url]);

  // ESC 只關閉這個視窗，不連帶關閉後面的影片面板
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // 前往「檢查過的最終網址」，避免短網址在檢查後被改掉；檢查失敗時才用原始網址
  const target = check ? check.finalUrl : error ? link.url : null;
  const canGo = !!target && isWebUrl(target) && !check?.blocked;
  const danger = check?.verdict === 'danger' || (!!error && !check);
  const warnings = check?.warnings.filter((w) => w.level !== 'info') ?? [];
  const infos = check?.warnings.filter((w) => w.level === 'info') ?? [];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal gate" role="dialog" aria-modal="true" aria-label="即將離開本站" onClick={(e) => e.stopPropagation()}>
        <h2>即將離開本站</h2>
        <p className="muted small">{link.label || '影片說明中的連結'}</p>

        {!check && !error && (
          <p className="gate-loading">
            <span className="spinner" aria-hidden /> 正在檢查連結…
          </p>
        )}

        {check && (
          <>
            {check.expanded && (
              <p className="small muted">
                短網址 <strong>{check.host}</strong> 實際會前往：
              </p>
            )}
            <div className="gate-dest">{check.finalHost || '（無法辨識的網址）'}</div>
            <code className="gate-url">{check.finalUrl}</code>

            {check.blocked ? (
              <div className="gate-box danger">此連結已被本站封鎖，無法前往。</div>
            ) : warnings.length > 0 ? (
              <ul className="gate-warnings">
                {warnings.map((w) => (
                  <li key={w.code} className={w.level}>
                    <Icon name="warn" size={18} />{' '}
                    {w.message}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="gate-box ok"><Icon name="check" size={18} /> 基本檢查未發現異常</div>
            )}
            {infos.length > 0 && (
              <ul className="gate-infos">
                {infos.map((w) => (
                  <li key={w.code}><Icon name="info" size={16} /> {w.message}</li>
                ))}
              </ul>
            )}
          </>
        )}

        {error && !check && (
          <>
            <code className="gate-url">{link.url}</code>
            <div className="gate-box danger">無法完成安全檢查（{error}），請自行判斷是否前往。</div>
          </>
        )}

        <p className="muted small">
          本站只做基本檢查（網址格式、短網址目的地、本站封鎖清單），無法保證網站或檔案安全；下載的檔案請先以防毒軟體掃描。
        </p>

        <div className="actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          {canGo && target && (
            <a
              className={`go ${danger ? 'danger' : 'primary'}`}
              href={target}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={onGo}
            >
              {danger ? '仍要前往' : '前往'}
            </a>
          )}
        </div>
        <button type="button" className="link-btn gate-report" onClick={onReport}>
          <Icon name="flag" size={14} /> 檢舉這個連結
        </button>
      </div>
    </div>
  );
}
