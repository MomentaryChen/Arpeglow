import { useState, type FormEvent } from 'react';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi } from '../api';
import { rich } from '../../i18n';
import { formatList } from '../../format';
import type { AdminAccountView, TakedownCollection } from '../types';
import { ErrorBox, PageHeader, Section, fmtTime, localError, textOf, useConfirm } from '../ui';

/**
 * 使用者下架（docs/account-sync-design.md §10.1）：
 * - 只能用完整的帳號代號查一個帳號（使用者在帳號頁可以看到並複製，或隨權利人通知 / 法院文件提供）；
 *   刻意沒有依標題或內容搜尋所有帳號的功能
 * - 只列出和弦譜、曲子、TAB 檔的 metadata（標題、大小、時間），看不到內容；瀏覽紀錄、練習紀錄不列出
 * - 移除要填原因，原因會原樣出現在使用者的站內通知裡
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyOf = (c: string, id: string) => `${c}/${id}`;

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** 上一個完成的操作 */
type Done = { kind: 'takedown'; removed: number; notice: number } | { kind: 'lift' } | { kind: 'close'; removed: number };

export function Accounts() {
  const t = useMessages(adminMessages);
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<AdminAccountView | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<Done | null>(null);

  async function load(id: string) {
    setBusy(true);
    setError(null);
    try {
      setView(await adminApi.account(id));
      setSelected(new Set());
    } catch (err) {
      setView(null);
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function lookup(e: FormEvent) {
    e.preventDefault();
    setDone(null);
    const id = query.trim();
    if (!UUID_RE.test(id)) return setError(localError('ACCOUNT_ID_FORMAT'));
    void load(id);
  }

  function toggle(k: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  }

  async function takedown() {
    if (!view || selected.size === 0 || !reason.trim()) return;
    const items = view.items.filter((i) => selected.has(keyOf(i.collection, i.id)));
    const ok = await confirm({
      title: t.takedownTitle,
      message: (
        <>
          {t.takedownConfirm(items.length)}
          <blockquote className="adm-break">{reason.trim()}</blockquote>
        </>
      ),
      confirmLabel: t.takedownConfirmButton,
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.takedown(
        view.account.id,
        items.map((i) => ({ collection: i.collection as TakedownCollection, id: i.id })),
        reason.trim(),
      );
      setReason('');
      setDone({ kind: 'takedown', removed: r.removed, notice: r.noticeId });
      await load(view.account.id);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function lift(item: AdminAccountView['takedowns'][number]) {
    if (!view) return;
    const why = window.prompt(t.liftReason);
    if (!why?.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.liftTakedown(view.account.id, item.collection, item.id, why.trim());
      setDone({ kind: 'lift' });
      await load(view.account.id);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function close() {
    if (!view || !reason.trim()) return setError(localError('CLOSE_REASON_REQUIRED'));
    const ok = await confirm({
      title: t.closeTitle,
      message: (
        <>
          {rich(t.closeConfirm((text) => <b>{text}</b>))}
          <blockquote className="adm-break">{reason.trim()}</blockquote>
        </>
      ),
      confirmLabel: t.closeConfirmButton,
      danger: true,
      typeToConfirm: 'CLOSE',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.closeAccount(view.account.id, reason.trim());
      setReason('');
      setDone({ kind: 'close', removed: r.removedItems });
      await load(view.account.id);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const a = view?.account;
  const f = filter.trim().toLowerCase();
  const items = (view?.items ?? []).filter((i) => !f || (i.title ?? '').toLowerCase().includes(f) || i.id.toLowerCase().includes(f));

  return (
    <div className="adm-stack">
      <PageHeader tab="accounts" />
      <form className="adm-panel adm-inline-form" onSubmit={lookup}>
        <label className="adm-field grow">
          <span>{t.accountId}</span>
          <input
            className="adm-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.accountIdExample}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <button className="adm-btn primary" disabled={busy || !query.trim()}>
          {t.accountLookup}
        </button>
      </form>
      <p className="adm-muted adm-small">{t.accountLookupHelp}</p>
      <ErrorBox error={error} />
      {done && (
        <div className="adm-panel adm-small">
          {done.kind === 'takedown' ? t.takedownDone(done.removed, done.notice) : done.kind === 'lift' ? t.liftDone : t.closeDone(done.removed)}
        </div>
      )}

      {view && a && (
        <>
          <Section title={t.accountSection} hint={a.id}>
            <div className="adm-small">
              {t.accountSummary(
                fmtTime(a.createdAt),
                fmtTime(a.lastSeenAt),
                formatList(a.identities.map((i) => i.provider)) || '—',
                fmtBytes(a.usageBytes),
              )}
            </div>
            {a.closedAt && (
              <div className="adm-small">
                <span className="adm-tag bad">{t.accountClosedTag}</span> {t.accountClosedDetail(fmtTime(a.closedAt), a.closedReason ?? '')}
              </div>
            )}
          </Section>

          {!a.closedAt && (
            <Section title={t.syncedItems} hint={t.syncedItemsHint} count={view.items.length}>
              <div className="adm-row">
                <input className="adm-input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t.itemFilter} aria-label={t.filter} />
              </div>
              {items.length === 0 ? (
                <div className="adm-empty">{t.itemsEmpty}</div>
              ) : (
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th />
                        <th>{t.category}</th>
                        <th>{t.titleOrFile}</th>
                        <th>id</th>
                        <th>{t.size}</th>
                        <th>{t.updatedAt}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((i) => {
                        const k = keyOf(i.collection, i.id);
                        return (
                          <tr key={k}>
                            <td>
                              <input type="checkbox" checked={selected.has(k)} onChange={() => toggle(k)} aria-label={t.selectItem(i.title ?? i.id)} />
                            </td>
                            <td>
                              <span className="adm-tag">{textOf(t.collections, i.collection)}</span>
                            </td>
                            <td className="adm-break">{i.title ?? <span className="adm-muted">{t.untitled}</span>}</td>
                            <td className="adm-break adm-small">
                              <code>{i.id}</code>
                            </td>
                            <td className="adm-nowrap">{fmtBytes(i.size)}</td>
                            <td className="adm-nowrap">{fmtTime(i.updatedAt)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="adm-inline-form">
                <label className="adm-field grow">
                  <span>{t.takedownReason}</span>
                  <textarea
                    className="adm-input"
                    rows={3}
                    maxLength={1000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={t.takedownReasonExample}
                  />
                </label>
              </div>
              <div className="adm-row">
                <button className="adm-btn danger" disabled={busy || selected.size === 0 || !reason.trim()} onClick={() => void takedown()}>
                  {t.takedownButton(selected.size)}
                </button>
                <button className="adm-btn" disabled={busy || !reason.trim()} onClick={() => void close()}>
                  {t.closeButton}
                </button>
              </div>
            </Section>
          )}

          <Section title={t.removedItems} count={view.takedowns.length}>
            {view.takedowns.length === 0 ? (
              <div className="adm-empty">{t.none}</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>{t.category}</th>
                      <th>{t.titleOrFile}</th>
                      <th>{t.removedAt}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {view.takedowns.map((x) => (
                      <tr key={keyOf(x.collection, x.id)}>
                        <td>
                          <span className="adm-tag">{textOf(t.collections, x.collection)}</span>
                        </td>
                        <td className="adm-break">{x.title ?? x.id}</td>
                        <td className="adm-nowrap">{fmtTime(x.createdAt)}</td>
                        <td>
                          {!a.closedAt && (
                            <button className="adm-btn small" disabled={busy} onClick={() => void lift(x)}>
                              {t.lift}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section title={t.noticeLog} count={view.notices.length}>
            {view.notices.length === 0 ? (
              <div className="adm-empty">{t.none}</div>
            ) : (
              <ul className="adm-small">
                {view.notices.map((n) => (
                  <li key={n.id}>
                    #{n.id} {fmtTime(n.createdAt)} <span className="adm-tag">{n.kind}</span> {n.readAt ? t.noticeRead(fmtTime(n.readAt)) : t.noticeUnread}
                    <span className="adm-break">{n.body}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
