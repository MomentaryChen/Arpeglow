import { useCallback, useEffect, useRef, useState } from 'react';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi } from '../api';
import type { AuditEntry } from '../types';
import { PageHeader, ErrorBox, fmtTime, textOf } from '../ui';

const PAGE = 50;

function detailText(d: unknown): string {
  if (d == null) return '';
  try {
    return typeof d === 'string' ? d : JSON.stringify(d, null, 2);
  } catch {
    return String(d);
  }
}

export function Audit() {
  const t = useMessages(adminMessages);
  const [actorInput, setActorInput] = useState('');
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0);

  // 帳號欄位輸入停 400ms 才查詢
  useEffect(() => {
    const timer = setTimeout(() => setActor(actorInput.trim()), 400);
    return () => clearTimeout(timer);
  }, [actorInput]);

  const load = useCallback(
    async (before: number | null) => {
      const my = ++seq.current;
      setLoading(true);
      setError(null);
      try {
        const r = await adminApi.audit({ limit: PAGE, before, actor, action });
        if (my !== seq.current) return;
        setItems((prev) => (before ? [...prev, ...r.items] : r.items));
        setNextBefore(r.nextBefore);
      } catch (e) {
        if (my === seq.current) setError(e);
      } finally {
        if (my === seq.current) setLoading(false);
      }
    },
    [actor, action],
  );

  // 篩選條件改變：從頭重新載入
  useEffect(() => {
    setItems([]);
    setNextBefore(null);
    void load(null);
  }, [load]);

  return (
    <div className="adm-stack">
      <PageHeader tab="audit">
        <div className="adm-row">
          <input
            className="adm-input"
            value={actorInput}
            onChange={(e) => setActorInput(e.target.value)}
            placeholder={t.auditActor}
            aria-label={t.auditActorFilter}
          />
          <select className="adm-input" value={action} onChange={(e) => setAction(e.target.value)} aria-label={t.auditActionFilter}>
            <option value="">{t.auditAllActions}</option>
            {Object.entries(t.auditActions).map(([k, label]) => (
              <option key={k} value={k}>
                {t.auditActionOption(label, k)}
              </option>
            ))}
          </select>
          <button className="adm-btn" onClick={() => void load(null)} disabled={loading}>
            {t.refresh}
          </button>
        </div>
      </PageHeader>
      <p className="adm-muted adm-small adm-tight">{t.auditHelp}</p>
      <ErrorBox error={error} />
      {!loading && !error && items.length === 0 && <div className="adm-empty">{t.auditEmpty}</div>}
      {items.length > 0 && (
        <div className="adm-table-wrap">
          <table className="adm-table adm-audit">
            <thead>
              <tr>
                <th>{t.auditTime}</th>
                <th>{t.auditWho}</th>
                <th>{t.auditAction}</th>
                <th>{t.auditTarget}</th>
                <th>{t.auditResult}</th>
                <th>IP</th>
                <th>{t.auditDetail}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => {
                const failedLogin = !a.ok && a.action === 'auth.login';
                const reason = (a.detail as { reason?: unknown } | null)?.reason;
                const text = detailText(a.detail);
                return (
                  <tr key={a.id} className={failedLogin ? 'adm-row-bad' : !a.ok ? 'adm-row-warn' : ''}>
                    <td className="adm-nowrap">{fmtTime(a.createdAt)}</td>
                    <td className="adm-break">{a.actor}</td>
                    <td>
                      {textOf(t.auditActions, a.action)}
                      <div className="adm-muted adm-small">{a.action}</div>
                    </td>
                    <td className="adm-break">{a.target ?? ''}</td>
                    <td className="adm-nowrap">
                      {a.ok ? t.succeeded : t.failed}
                      {typeof reason === 'string' && <div className="adm-small">{textOf(t.auditReasons, reason)}</div>}
                    </td>
                    <td className="adm-nowrap">{a.ip ?? ''}</td>
                    <td className="adm-detail">
                      {text &&
                        (text.length > 60 ? (
                          <details>
                            <summary>{text.replace(/\s+/g, ' ').slice(0, 60)}…</summary>
                            <pre>{text}</pre>
                          </details>
                        ) : (
                          <code>{text.replace(/\s+/g, ' ')}</code>
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {loading && <div className="adm-muted">{t.loading}</div>}
      {!loading && nextBefore != null && (
        <button className="adm-btn adm-more" onClick={() => void load(nextBefore)}>
          {t.auditMore}
        </button>
      )}
    </div>
  );
}
