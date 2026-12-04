import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi } from '../api';
import type { AuditEntry } from '../types';
import { ErrorBox, errorText, fmtTime } from '../ui';

const ACTIONS: [string, string][] = [
  ['admin.setup', '初始化第一個管理者'],
  ['auth.login', '登入'],
  ['auth.totp_setup', '設定兩步驟驗證'],
  ['auth.logout', '登出'],
  ['auth.password_change', '修改密碼'],
  ['auth.device_revoke', '撤銷信任裝置'],
  ['admin.create', '新增管理員'],
  ['admin.disable', '停用管理員'],
  ['admin.enable', '啟用管理員'],
  ['admin.reset_totp', '重設兩步驟驗證'],
  ['admin.reset_password', '重設密碼'],
  ['admin.unlock', '解除鎖定'],
  ['setting.update', '修改設定'],
  ['setting.reset', '恢復預設設定'],
  ['featured.add', '新增精選'],
  ['featured.remove', '移除精選'],
  ['report.resolve', '處理檢舉'],
  ['blocklist.add', '新增封鎖'],
  ['blocklist.remove', '解除封鎖'],
  ['cache.purge', '清除快取'],
];
const ACTION_TEXT = Object.fromEntries(ACTIONS);
const REASON_TEXT: Record<string, string> = {
  bad_password: '密碼錯誤',
  locked: '帳號鎖定中',
  disabled: '帳號已停用',
  bad_totp: '驗證碼錯誤',
  trusted_device: '信任裝置',
};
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
  const [actorInput, setActorInput] = useState('');
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  // 帳號欄位輸入停 400ms 才查詢
  useEffect(() => {
    const t = setTimeout(() => setActor(actorInput.trim()), 400);
    return () => clearTimeout(t);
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
        if (my === seq.current) setError(errorText(e));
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
      <div className="adm-toolbar">
        <h2>稽核紀錄</h2>
        <div className="adm-row">
          <input
            className="adm-input"
            value={actorInput}
            onChange={(e) => setActorInput(e.target.value)}
            placeholder="操作者（帳號 / token / cli）"
            aria-label="依操作者篩選"
          />
          <select className="adm-input" value={action} onChange={(e) => setAction(e.target.value)} aria-label="依動作篩選">
            <option value="">全部動作</option>
            {ACTIONS.map(([k, t]) => (
              <option key={k} value={k}>
                {t}（{k}）
              </option>
            ))}
          </select>
          <button className="adm-btn" onClick={() => void load(null)} disabled={loading}>
            重新整理
          </button>
        </div>
      </div>
      <p className="adm-muted adm-small adm-tight">
        失敗的登入以紅色標示；未登入者的失敗登入不記錄 IP，操作者顯示為「?嘗試的帳號」。
      </p>
      <ErrorBox>{error}</ErrorBox>
      {!loading && !error && items.length === 0 && <div className="adm-empty">沒有紀錄</div>}
      {items.length > 0 && (
        <div className="adm-table-wrap">
          <table className="adm-table adm-audit">
            <thead>
              <tr>
                <th>時間</th>
                <th>操作者</th>
                <th>動作</th>
                <th>對象</th>
                <th>結果</th>
                <th>IP</th>
                <th>內容</th>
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
                      {ACTION_TEXT[a.action] ?? a.action}
                      <div className="adm-muted adm-small">{a.action}</div>
                    </td>
                    <td className="adm-break">{a.target ?? ''}</td>
                    <td className="adm-nowrap">
                      {a.ok ? '成功' : '失敗'}
                      {typeof reason === 'string' && <div className="adm-small">{REASON_TEXT[reason] ?? reason}</div>}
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
      {loading && <div className="adm-muted">載入中…</div>}
      {!loading && nextBefore != null && (
        <button className="adm-btn adm-more" onClick={() => void load(nextBefore)}>
          載入更多
        </button>
      )}
    </div>
  );
}
