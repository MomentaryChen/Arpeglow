import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import './songPicker.css';

/** 一首可以換過去的曲子 */
export interface PickerItem {
  id: string;
  title: string;
  /** 第二行：種類、樂器、長度 */
  detail?: string;
  icon: IconName;
  /** 正在練的這一首：點了只關掉選單 */
  current?: boolean;
  /** 載入它。成功時由頁面關掉選單；失敗就留在選單裡，看得到原因、再選別首 */
  onPick: () => unknown;
  pin?: { on: boolean; toggle: () => void };
  onDelete?: () => void;
}

export interface PickerSection {
  id: string;
  title: string;
  items: PickerItem[];
  /** 沒有曲子時的說明；沒給就整段不顯示 */
  empty?: string;
  note?: ReactNode;
}

interface Props {
  open: boolean;
  onClose: () => void;
  now: { title: string; detail?: string } | null;
  sections: PickerSection[];
  /** 清單上面的動作：開檔案、回曲庫 */
  actions?: ReactNode;
  /** 錯誤與提醒，在清單上面 */
  message?: ReactNode;
  /** 清單下面：找譜、轉譜、權利說明 */
  foot?: ReactNode;
  /** 有檔案拖到上面 */
  dropping?: boolean;
}

/** 超過這麼多首才出現「找曲名」 */
const FILTER_FROM = 8;

/**
 * 「換一首」選單：電腦、平板從右邊、手機從下面打開，蓋在練習上面，練習台不動也不卸載。
 * 用原生 dialog 的 showModal：在最上層（全螢幕練習時也看得到），Esc 只關這一層，其他 Esc 的處理看到 dialog[open] 會讓開。
 */
export function SongPicker({ open, onClose, now, sections, actions, message, foot, dropping }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      // 選單開著時頁面不捲、捲軸收起來（songPicker.css）：補上捲軸的寬度，後面的練習台才不會左右跳
      const root = document.documentElement;
      root.style.setProperty('--sp-gutter', `${window.innerWidth - root.getBoundingClientRect().width}px`);
      d.showModal();
    }
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`song-picker${dropping ? ' is-dropping' : ''}`}
      aria-label="換一首"
      data-testid="song-picker"
      // close 事件晚一步才到：頁面自己關掉的（open 已經是 false）不再通知一次
      onClose={(e) => e.target === ref.current && open && onClose()}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {open && <Panel now={now} sections={sections} actions={actions} message={message} foot={foot} onClose={onClose} />}
    </dialog>
  );
}

function Panel({ now, sections, actions, message, foot, onClose }: Omit<Props, 'open' | 'dropping'>) {
  const [query, setQuery] = useState('');
  /** 正在載入的那一首：載好之前不接受別的點擊 */
  const [loading, setLoading] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const filterable = sections.reduce((n, s) => n + s.items.length, 0) > FILTER_FROM;
  const q = filterable ? query.trim().toLowerCase() : '';
  const shown = useMemo(
    () => (q ? sections.map((s) => ({ ...s, items: s.items.filter((i) => i.title.toLowerCase().includes(q)) })).filter((s) => s.items.length) : sections.filter((s) => s.items.length || s.empty || s.note)),
    [sections, q],
  );

  async function pick(key: string, item: PickerItem) {
    if (loading) return;
    if (item.current) return onClose();
    setLoading(key);
    try {
      await item.onPick();
    } finally {
      if (alive.current) setLoading(null);
    }
  }

  return (
    <div className="sp-in">
      <header className="sp-head">
        <h2>換一首</h2>
        <button type="button" className="sp-icon-btn" onClick={onClose} aria-label="關閉">
          <Icon name="close" />
        </button>
      </header>
      <div className="sp-body">
        {now && (
          <div className="sp-now" data-testid="song-picker-now">
            <span>正在練</span>
            <strong>{now.title}</strong>
            {now.detail && <small>{now.detail}</small>}
          </div>
        )}
        {actions && <div className="sp-actions">{actions}</div>}
        {message && (
          <div className="sp-message" role="alert">
            {message}
          </div>
        )}
        {filterable && (
          <label className="sp-filter">
            <Icon name="search" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="找曲名" aria-label="找曲名" />
          </label>
        )}
        {q && shown.length === 0 && (
          <p className="sp-note" role="status">
            沒有曲名包含「{query.trim()}」的曲子。
          </p>
        )}
        {shown.map((s) => (
          <section key={s.id} aria-label={s.title}>
            <h3>{s.title}</h3>
            {s.items.length === 0 && s.empty && <p className="sp-note">{s.empty}</p>}
            <ul>
              {s.items.map((i) => {
                const key = `${s.id}:${i.id}`;
                return (
                  <li key={key} className={i.current ? 'is-current' : undefined}>
                    <button type="button" className="sp-song" onClick={() => void pick(key, i)} aria-current={i.current || undefined} aria-disabled={(loading !== null && loading !== key) || undefined}>
                      <Icon name={i.current ? 'play' : i.icon} />
                      <span className="sp-song-text">
                        <b>{i.title}</b>
                        <small>{loading === key ? '讀取中…' : [i.current && '正在練', i.detail].filter(Boolean).join('・')}</small>
                      </span>
                    </button>
                    {i.pin && (
                      <button type="button" className={`sp-icon-btn${i.pin.on ? ' is-on' : ''}`} onClick={i.pin.toggle} aria-pressed={i.pin.on} aria-label={`釘選「${i.title}」`} title={i.pin.on ? '取消釘選' : '釘選'}>
                        <Icon name="pin" />
                      </button>
                    )}
                    {i.onDelete && (
                      <button type="button" className="sp-icon-btn" onClick={i.onDelete} aria-label={`刪除「${i.title}」`} title="刪除">
                        <Icon name="close" size={16} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {s.note && <div className="sp-note">{s.note}</div>}
          </section>
        ))}
        {foot && <footer className="sp-foot">{foot}</footer>}
      </div>
    </div>
  );
}

/**
 * 選單的開關與焦點：關掉時回到打開它的按鈕；換了曲子時（done）那顆按鈕可能已經不在，改到新曲子的曲名。
 * 焦點自己還，不靠 dialog：和弦跟彈頁會把滑鼠點過的按鈕的焦點拿掉，瀏覽器就找不到要還給誰。
 */
export function useSongPicker(titleOf: () => HTMLElement | null | undefined) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const picked = useRef(false);
  const titleRef = useRef(titleOf);
  titleRef.current = titleOf;

  const show = useCallback((e: MouseEvent<HTMLElement>) => {
    opener.current = e.currentTarget;
    picked.current = false;
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  /** 換好曲子了 */
  const done = useCallback(() => {
    picked.current = true;
    setOpen(false);
  }, []);

  useEffect(() => {
    if (open || !opener.current) return;
    const button = opener.current;
    opener.current = null;
    if (!picked.current && button.isConnected) return button.focus({ preventScroll: true });
    const title = titleRef.current();
    if (!title) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }, [open]);

  return { open, show, close, done };
}
