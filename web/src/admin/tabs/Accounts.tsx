import { useState, type FormEvent } from 'react';
import { adminApi } from '../api';
import type { AdminAccountView, TakedownCollection } from '../types';
import { ErrorBox, PageHeader, Section, errorText, fmtTime, useConfirm } from '../ui';

/**
 * 使用者下架（docs/account-sync-design.md §10.1）：
 * - 只能用完整的帳號代號查一個帳號（使用者在帳號頁可以看到並複製，或隨權利人通知 / 法院文件提供）；
 *   刻意沒有依標題或內容搜尋所有帳號的功能
 * - 只列出和弦譜、曲子、TAB 檔的 metadata（標題、大小、時間），看不到內容；瀏覽紀錄、練習紀錄不列出
 * - 移除要填原因，原因會原樣出現在使用者的站內通知裡
 */

const COLLECTION_TEXT: Record<string, string> = { chordSheet: '和弦譜', song: '曲子', tabFile: 'TAB 檔' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyOf = (c: string, id: string) => `${c}/${id}`;

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function Accounts() {
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<AdminAccountView | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function load(id: string) {
    setBusy(true);
    setError(null);
    try {
      setView(await adminApi.account(id));
      setSelected(new Set());
    } catch (err) {
      setView(null);
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function lookup(e: FormEvent) {
    e.preventDefault();
    setDone(null);
    const id = query.trim();
    if (!UUID_RE.test(id)) return setError('帳號代號格式不正確（應為 UUID，例如使用者在「帳號」頁看到的代號）');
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
      title: '移除項目',
      message: (
        <>
          要從這個帳號的雲端移除 {items.length} 個項目嗎？使用者的其他裝置同步後也會刪掉，之後也不能再上傳同一個項目。使用者會在帳號頁收到通知，內容是你填的原因：
          <blockquote className="adm-break">{reason.trim()}</blockquote>
        </>
      ),
      confirmLabel: '移除並通知',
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
      setDone(`已移除 ${r.removed} 個項目並通知使用者（通知 #${r.noticeId}）`);
      await load(view.account.id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function lift(t: AdminAccountView['takedowns'][number]) {
    if (!view) return;
    const why = window.prompt('解除移除的原因（會通知使用者，例如：已收到反通知，權利人未起訴）');
    if (!why?.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.liftTakedown(view.account.id, t.collection, t.id, why.trim());
      setDone('已解除移除；使用者的裝置下次載入頁面時會重新上傳');
      await load(view.account.id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function close() {
    if (!view || !reason.trim()) return setError('停用帳號也要填原因（寫進稽核紀錄；使用者再登入時會看到帳號已停用）');
    const ok = await confirm({
      title: '停用帳號（重複侵權）',
      message: (
        <>
          會刪除這個帳號在雲端上的<b>所有</b>資料與練習紀錄、登出所有裝置，同一個登入身分之後也不能再登入。這個操作無法從介面復原。
          <blockquote className="adm-break">{reason.trim()}</blockquote>
        </>
      ),
      confirmLabel: '停用帳號',
      danger: true,
      typeToConfirm: 'CLOSE',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.closeAccount(view.account.id, reason.trim());
      setReason('');
      setDone(`帳號已停用，刪除了 ${r.removedItems} 筆同步資料`);
      await load(view.account.id);
    } catch (err) {
      setError(errorText(err));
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
          <span>帳號代號</span>
          <input
            className="adm-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="例如 3f0c…（使用者帳號頁上的代號）"
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <button className="adm-btn primary" disabled={busy || !query.trim()}>
          查詢
        </button>
      </form>
      <p className="adm-muted adm-small">
        只能用完整的帳號代號查詢一個帳號（由使用者或權利人通知提供），沒有搜尋所有帳號內容的功能。這裡只看得到標題、大小與時間，看不到內容；每次查詢都會寫進稽核紀錄。
      </p>
      <ErrorBox>{error}</ErrorBox>
      {done && <div className="adm-panel adm-small">{done}</div>}

      {view && a && (
        <>
          <Section title="帳號" hint={a.id}>
            <div className="adm-small">
              建立於 {fmtTime(a.createdAt)}，最後使用 {fmtTime(a.lastSeenAt)}；登入方式：{a.identities.map((i) => i.provider).join('、') || '—'}；雲端用量{' '}
              {fmtBytes(a.usageBytes)}
            </div>
            {a.closedAt && (
              <div className="adm-small">
                <span className="adm-tag bad">已停用</span> {fmtTime(a.closedAt)}：{a.closedReason}
              </div>
            )}
          </Section>

          {!a.closedAt && (
            <Section title="同步的內容" hint="和弦譜、曲子、TAB 檔（只有 metadata）" count={view.items.length}>
              <div className="adm-row">
                <input className="adm-input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="篩選標題或 id" aria-label="篩選" />
              </div>
              {items.length === 0 ? (
                <div className="adm-empty">沒有項目</div>
              ) : (
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th />
                        <th>類別</th>
                        <th>標題 / 檔名</th>
                        <th>id</th>
                        <th>大小</th>
                        <th>更新時間</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((i) => {
                        const k = keyOf(i.collection, i.id);
                        return (
                          <tr key={k}>
                            <td>
                              <input type="checkbox" checked={selected.has(k)} onChange={() => toggle(k)} aria-label={`選取 ${i.title ?? i.id}`} />
                            </td>
                            <td>
                              <span className="adm-tag">{COLLECTION_TEXT[i.collection] ?? i.collection}</span>
                            </td>
                            <td className="adm-break">{i.title ?? <span className="adm-muted">（無標題）</span>}</td>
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
                  <span>原因（會顯示在使用者的通知裡）</span>
                  <textarea
                    className="adm-input"
                    rows={3}
                    maxLength={1000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="例如：依 ○○ 公司 2026/12/16 來信（著作權法第 90 條之 7 通知），移除這些未經授權的樂譜。"
                  />
                </label>
              </div>
              <div className="adm-row">
                <button className="adm-btn danger" disabled={busy || selected.size === 0 || !reason.trim()} onClick={() => void takedown()}>
                  移除選取的 {selected.size} 個項目並通知
                </button>
                <button className="adm-btn" disabled={busy || !reason.trim()} onClick={() => void close()}>
                  停用帳號（重複侵權）…
                </button>
              </div>
            </Section>
          )}

          <Section title="已移除的項目" count={view.takedowns.length}>
            {view.takedowns.length === 0 ? (
              <div className="adm-empty">沒有</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>類別</th>
                      <th>標題 / 檔名</th>
                      <th>移除時間</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {view.takedowns.map((t) => (
                      <tr key={keyOf(t.collection, t.id)}>
                        <td>
                          <span className="adm-tag">{COLLECTION_TEXT[t.collection] ?? t.collection}</span>
                        </td>
                        <td className="adm-break">{t.title ?? t.id}</td>
                        <td className="adm-nowrap">{fmtTime(t.createdAt)}</td>
                        <td>
                          {!a.closedAt && (
                            <button className="adm-btn small" disabled={busy} onClick={() => void lift(t)}>
                              解除…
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

          <Section title="通知紀錄" count={view.notices.length}>
            {view.notices.length === 0 ? (
              <div className="adm-empty">沒有</div>
            ) : (
              <ul className="adm-small">
                {view.notices.map((n) => (
                  <li key={n.id}>
                    #{n.id} {fmtTime(n.createdAt)} <span className="adm-tag">{n.kind}</span> {n.readAt ? `（${fmtTime(n.readAt)} 已讀）` : '（未讀）'}：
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
