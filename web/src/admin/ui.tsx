import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AdminApiError } from './api';
import { tabMeta, type Tab } from './nav';

export function errorText(e: unknown): string {
  if (e instanceof AdminApiError) return e.message;
  return (e as Error)?.message || '發生未知錯誤';
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** 複製到剪貼簿；非安全環境（http + 非 localhost）時改用 execCommand */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 用下面的備援 */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

export function CopyButton({ text, label = '複製' }: { text: string; label?: string }) {
  const [done, setDone] = useState<'' | 'ok' | 'fail'>('');
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(''), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button type="button" className="adm-btn" onClick={async () => setDone((await copyText(text)) ? 'ok' : 'fail')}>
      {done === 'ok' ? '已複製' : done === 'fail' ? '請手動複製' : label}
    </button>
  );
}

/** 載入資料：回傳 data / error / loading / reload；元件卸載或重新載入時忽略舊的回應 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const d = await fn();
      if (my === seq.current) setData(d);
    } catch (e) {
      if (my === seq.current) setError(errorText(e));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, deps);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload]);
  return { data, setData, error, loading, reload };
}

/** 每個分頁最上方的標題列：圖示 + 標題 + 說明，右邊放操作按鈕 */
export function PageHeader({ tab, children }: { tab: Tab; children?: ReactNode }) {
  const t = tabMeta(tab);
  return (
    <header className="adm-page-head">
      <div className="adm-page-title">
        <span className="adm-page-icon" aria-hidden>
          {t.icon}
        </span>
        <div>
          <h2>{t.label}</h2>
          <p>{t.hint}</p>
        </div>
      </div>
      {children && <div className="adm-row">{children}</div>}
    </header>
  );
}

/** 和首頁 dashboard 一樣的區塊：標題 + 說明 + 數量 */
export function Section({
  title,
  hint,
  count,
  actions,
  panel = true,
  className = '',
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  count?: number;
  actions?: ReactNode;
  /** false = 不加外框（內容自己是卡片，例如影片格狀清單） */
  panel?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`adm-section ${panel ? 'adm-panel' : ''} ${className}`}>
      <header className="adm-section-head">
        <h3>{title}</h3>
        {hint && <span className="adm-section-hint">{hint}</span>}
        {count !== undefined && <span className="adm-count">{count.toLocaleString()}</span>}
        {actions && <div className="adm-section-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

/** YouTube API 回來的標題有 HTML entity（&amp; 之類），顯示前先還原 */
export function decodeHtml(s: string) {
  const el = document.createElement('textarea');
  el.innerHTML = s;
  return el.value;
}

export const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

export function ErrorBox({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="adm-error" role="alert">
      {children}
    </div>
  );
}

// ---------- 對話框 ----------

export function Modal({
  title,
  children,
  onClose,
  actions,
}: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
  actions: ReactNode;
}) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="adm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="adm-modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        <div className="adm-modal-body">{children}</div>
        <div className="adm-modal-actions">{actions}</div>
      </div>
    </div>
  );
}

interface ConfirmOpts {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  /** 要求輸入這段文字才能確認（例如清除全部快取） */
  typeToConfirm?: string;
}

type ConfirmFn = (o: ConfirmOpts) => Promise<boolean>;
const ConfirmCtx = createContext<ConfirmFn>(async () => window.confirm('確定嗎？'));
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const confirm = useCallback<ConfirmFn>(
    (o) =>
      new Promise<boolean>((resolve) => {
        setTyped('');
        setState({ ...o, resolve });
      }),
    [],
  );
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const blocked = !!state?.typeToConfirm && typed.trim() !== state.typeToConfirm;
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {state && (
        <Modal
          title={state.title}
          onClose={() => close(false)}
          actions={
            <>
              <button type="button" className="adm-btn" onClick={() => close(false)}>
                取消
              </button>
              <button
                type="button"
                className={state.danger ? 'adm-btn danger' : 'adm-btn primary'}
                disabled={blocked}
                autoFocus={!state.typeToConfirm}
                onClick={() => close(true)}
              >
                {state.confirmLabel ?? '確定'}
              </button>
            </>
          }
        >
          <div>{state.message}</div>
          {state.typeToConfirm && (
            <label className="adm-field">
              <span>
                請輸入「<b>{state.typeToConfirm}</b>」確認
              </span>
              <input
                className="adm-input"
                value={typed}
                autoFocus
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !blocked && close(true)}
              />
            </label>
          )}
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}

/** 一次性顯示的密碼（新增管理者、重設密碼）。關閉後就從 state 清掉，不會再出現 */
export function OneTimeSecret({ title, username, secret, onClose }: { title: string; username: string; secret: string; onClose: () => void }) {
  return (
    <Modal
      title={title}
      actions={
        <button type="button" className="adm-btn primary" onClick={onClose}>
          我已經記下來了
        </button>
      }
    >
      <p>
        帳號 <b>{username}</b> 的初始密碼如下。<b>只會顯示這一次</b>，關閉後無法再查看；請用安全的方式交給對方，並請對方登入後立即修改密碼。
      </p>
      <div className="adm-secret">
        <code>{secret}</code>
        <CopyButton text={secret} />
      </div>
      <p className="adm-muted adm-small">對方第一次登入時需要用驗證器 App 掃描 QR code 設定兩步驟驗證。</p>
    </Modal>
  );
}
