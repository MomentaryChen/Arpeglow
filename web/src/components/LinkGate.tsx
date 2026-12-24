import { useEffect, useState } from 'react';
import { ApiError, checkLink } from '../api';
import { rich, useMessages } from '../i18n';
import type { ExtractedLink, LinkCheck } from '../types';
import { Icon } from './Icon';
import { linkGateMessages, warningText } from './linkGate.messages';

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
  const t = useMessages(linkGateMessages);
  const [check, setCheck] = useState<LinkCheck | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    checkLink(link.url, ctrl.signal)
      .then(setCheck)
      .catch((e) => {
        if (e.name === 'AbortError') return;
        setError(e);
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
      <div className="modal gate" role="dialog" aria-modal="true" aria-label={t.title} onClick={(e) => e.stopPropagation()}>
        <h2>{t.title}</h2>
        <p className="muted small">{link.label || t.fromDescription}</p>

        {!check && !error && (
          <p className="gate-loading">
            <span className="spinner" aria-hidden /> {t.checking}
          </p>
        )}

        {check && (
          <>
            {check.expanded && (
              <p className="small muted">{rich(t.expanded((text) => <strong>{text}</strong>, check.host))}</p>
            )}
            <div className="gate-dest">{check.finalHost || t.unknownHost}</div>
            <code className="gate-url">{check.finalUrl}</code>

            {check.blocked ? (
              <div className="gate-box danger">{t.blocked}</div>
            ) : warnings.length > 0 ? (
              <ul className="gate-warnings">
                {warnings.map((w) => (
                  <li key={w.code} className={w.level}>
                    <Icon name="warn" size={18} />{' '}
                    {warningText(w)}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="gate-box ok"><Icon name="check" size={18} /> {t.ok}</div>
            )}
            {infos.length > 0 && (
              <ul className="gate-infos">
                {infos.map((w) => (
                  <li key={w.code}><Icon name="info" size={16} /> {warningText(w)}</li>
                ))}
              </ul>
            )}
          </>
        )}

        {!!error && !check && (
          <>
            <code className="gate-url">{link.url}</code>
            <div className="gate-box danger">{t.checkFailed(error instanceof ApiError ? error.message : t.offline)}</div>
          </>
        )}

        <p className="muted small">{t.limits}</p>

        <div className="actions">
          <button type="button" onClick={onClose}>
            {t.cancel}
          </button>
          {canGo && target && (
            <a
              className={`go ${danger ? 'danger' : 'primary'}`}
              href={target}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={onGo}
            >
              {danger ? t.goAnyway : t.go}
            </a>
          )}
        </div>
        <button type="button" className="link-btn gate-report" onClick={onReport}>
          <Icon name="flag" size={14} /> {t.report}
        </button>
      </div>
    </div>
  );
}
