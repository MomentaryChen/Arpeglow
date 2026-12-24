import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useMessages } from '../i18n';
import { adminMessages } from './messages';
import { DEFAULT_LOCALE } from '@arpeglow/midi-core/i18n';
import { getLocale, getMessages, rich } from '../i18n';
import { formatNumber } from '../format';
import { AdminApiError } from './api';
import { tabMeta, type Tab } from './nav';

/** 用代碼查文字；目錄裡沒有的代碼原樣顯示 */
export const textOf = (texts: Record<string, string>, code: string): string => texts[code] ?? code;

/** 前端自己發現的錯誤：state 只存代碼，顯示時才查文字 */
export const localError = (code: 'SETUP_COMPLETED' | 'TOO_MANY_CODES' | 'ACCOUNT_ID_FORMAT' | 'CLOSE_REASON_REQUIRED') => new AdminApiError(0, code, '');

/** 伺服器的說明比目錄詳細、每次不同的代碼（例如「必須介於 1 到 30」）：有說明就用伺服器的，即使是中文 */
const SERVER_TEXT_FIRST = new Set(['INVALID_VALUE', 'NOT_FOUND']);

/**
 * 錯誤 → 目前語言的說明。
 * 中文優先用伺服器的 message；其他語言優先用目錄，沒有這個代碼才顯示伺服器的（中文）。
 */
export function errorText(e: unknown): string {
  const t = getMessages(adminMessages);
  if (!(e instanceof AdminApiError)) return (e as Error)?.message || t.unknownError;
  const known = (t.errors as Record<string, string | undefined>)[e.code];
  const serverFirst = getLocale() === DEFAULT_LOCALE || SERVER_TEXT_FIRST.has(e.code);
  // INTERNAL 的 message 只說「伺服器發生錯誤」，換成有狀態碼的那一句
  const fromServer = !serverFirst && e.code === 'INTERNAL' ? '' : e.message;
  const text = (serverFirst ? fromServer || known : known || fromServer) || t.requestFailed(e.status);
  return e.status === 429 && e.retryAfterSec ? t.retryAfter(text, Math.ceil(e.retryAfterSec / 60)) : text;
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return getMessages(adminMessages).time(d);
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

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const t = useMessages(adminMessages);
  const [done, setDone] = useState<'' | 'ok' | 'fail'>('');
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(''), 1500);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <button type="button" className="adm-btn" onClick={async () => setDone((await copyText(text)) ? 'ok' : 'fail')}>
      {done === 'ok' ? t.copied : done === 'fail' ? t.copyManually : (label ?? t.copy)}
    </button>
  );
}

/** 載入資料：回傳 data / error / loading / reload；元件卸載或重新載入時忽略舊的回應 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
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
      if (my === seq.current) setError(e);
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
  const { label, hint } = useMessages(adminMessages).tabs[tab];
  return (
    <header className="adm-page-head">
      <div className="adm-page-title">
        <span className="adm-page-icon" aria-hidden>
          {tabMeta(tab).icon}
        </span>
        <div>
          <h2>{label}</h2>
          <p>{hint}</p>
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
        {count !== undefined && <span className="adm-count">{formatNumber(count)}</span>}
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

/** error 是 catch 到的錯誤（空的就不顯示）；wrap 在前面加上是哪一項的錯誤 */
export function ErrorBox({ error, wrap }: { error: unknown; wrap?: (message: string) => string }) {
  useMessages(adminMessages); // 換語言時重新查文字
  if (!error) return null;
  const text = errorText(error);
  return (
    <div className="adm-error" role="alert">
      {wrap ? wrap(text) : text}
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
const ConfirmCtx = createContext<ConfirmFn>(async () => window.confirm(getMessages(adminMessages).confirmFallback));
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const t = useMessages(adminMessages);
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
                {t.cancel}
              </button>
              <button
                type="button"
                className={state.danger ? 'adm-btn danger' : 'adm-btn primary'}
                disabled={blocked}
                autoFocus={!state.typeToConfirm}
                onClick={() => close(true)}
              >
                {state.confirmLabel ?? t.ok}
              </button>
            </>
          }
        >
          <div>{state.message}</div>
          {state.typeToConfirm && (
            <label className="adm-field">
              <span>{rich(t.typeToConfirm(<b>{state.typeToConfirm}</b>))}</span>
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
  const t = useMessages(adminMessages);
  return (
    <Modal
      title={title}
      actions={
        <button type="button" className="adm-btn primary" onClick={onClose}>
          {t.secretNoted}
        </button>
      }
    >
      <p>{rich(t.secretLead(username, (text) => <b>{text}</b>))}</p>
      <div className="adm-secret">
        <code>{secret}</code>
        <CopyButton text={secret} />
      </div>
      <p className="adm-muted adm-small">{t.secretTotp}</p>
    </Modal>
  );
}
