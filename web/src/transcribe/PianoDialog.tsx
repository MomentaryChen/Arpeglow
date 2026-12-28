import { useEffect, useRef, type ReactNode } from 'react';
import { PianoIcon } from './PianoIcons';
import { useMessages } from '../i18n';
import { practicePanelMessages } from './practicePanel.messages';

/**
 * 鋼琴練習頁的彈窗：原生 dialog 的 showModal（在最上層，焦點留在裡面、Esc 關掉後回到原來的按鈕）。
 * keepMounted：關著時內容也掛著，接琴、錄音不會被拆掉
 */
export function PianoDialog({ open, onClose, title, className = '', keepMounted = false, children }: { open: boolean; onClose: () => void; title: string; className?: string; keepMounted?: boolean; children: ReactNode }) {
  const t = useMessages(practicePanelMessages);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`pf-dialog ${className}`}
      aria-label={title}
      onClose={(e) => e.target === ref.current && onClose()}
      // 點到彈窗外面（背景）也關掉
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {(open || keepMounted) && (
        <div className="pf-dialog-in">
          <header className="pf-dialog-head">
            <h2>{title}</h2>
            <button type="button" className="pf-square" onClick={onClose} aria-label={t.close}>
              <PianoIcon name="close" />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
