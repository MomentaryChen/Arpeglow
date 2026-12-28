import { useEffect, useState } from 'react';
import { useMessages } from '../i18n';
import { accountDate, noticeRefText, noticeTitle } from './accountText';
import { accountMessages } from './messages';
import { setUnreadNotices } from './noticeBadge';

/**
 * 帳號頁的「通知」與「帳號代號」（docs/account-sync-design.md §10.1）。
 * - 帳號沒有 e-mail：營運者依權利人通知移除雲端上的項目時，只能用站內通知告訴使用者是哪一個、為什麼
 * - 帳號代號給使用者聯絡客服用（例如對移除提出異議）；管理者只能用完整的代號查一個帳號
 */

export interface Notice {
  id: number;
  kind: string;
  body: string;
  refs: Array<{ collection: string; id: string; title: string | null }>;
  createdAt: string;
  readAt: string | null;
}

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ok'; items: Notice[] };

export function AccountNotices({ accountId }: { accountId: string }) {
  const t = useMessages(accountMessages);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/account/notices', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const body = (await r.json()) as { items: Notice[]; unread: number };
        if (!alive) return;
        setUnreadNotices(body.unread);
        setLoad({ state: 'ok', items: body.items });
      })
      .catch(() => alive && setLoad({ state: 'error' }));
    return () => {
      alive = false;
    };
  }, [accountId]);

  async function markRead(n: Notice) {
    const r = await fetch(`/api/account/notices/${n.id}/read`, { method: 'POST', credentials: 'same-origin' }).catch(() => null);
    if (!r?.ok || load.state !== 'ok') return;
    const items = load.items.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x));
    setLoad({ state: 'ok', items });
    setUnreadNotices(items.filter((x) => !x.readAt).length);
  }

  async function copyId() {
    try {
      await navigator.clipboard.writeText(accountId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 不能用剪貼簿：使用者可以自己選取文字
    }
  }

  return (
    <>
      <h2 id="notices">{t.notices}</h2>
      {load.state === 'loading' && <p className="muted">{t.loading}</p>}
      {load.state === 'error' && <p className="error">{t.noticesFailed}</p>}
      {load.state === 'ok' && load.items.length === 0 && <p className="muted">{t.noNotices}</p>}
      {load.state === 'ok' && load.items.length > 0 && (
        <ul className="acct-notices" data-testid="acct-notices">
          {load.items.map((n) => (
            <li key={n.id} className={n.readAt ? 'read' : 'unread'}>
              <strong>{noticeTitle(n.kind)}</strong>
              <span className="muted small">　{accountDate(n.createdAt)}</span>
              {n.refs.length > 0 && (
                <ul>
                  {n.refs.map((r) => (
                    <li key={`${r.collection}/${r.id}`}>{noticeRefText(r)}</li>
                  ))}
                </ul>
              )}
              <p className="acct-notice-body">{t.noticeReason(n.body)}</p>
              {n.kind === 'takedown' && (
                <p className="muted small">
                  {t.takedownHelp}
                </p>
              )}
              {!n.readAt && (
                <button type="button" className="btn small" onClick={() => void markRead(n)}>
                  {t.noticeRead}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <h2>{t.accountId}</h2>
      <p>
        <code className="acct-id" data-testid="acct-id">
          {accountId}
        </code>{' '}
        <button type="button" className="btn small" onClick={() => void copyId()}>
          {copied ? t.copied : t.copy}
        </button>
      </p>
      <p className="muted small">{t.accountIdHelp}</p>
    </>
  );
}
