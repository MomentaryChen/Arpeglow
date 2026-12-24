/** 練習畫面裡的設定、麥克風面板。用原生 <dialog>：練習畫面是整層固定的，一般的彈窗會被它蓋住 */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useMessages } from '../i18n';
import { chordPlayMessages } from './chordPlay.messages';
import { Icon } from './marks';

export function PlayDialog({ title, testId, onClose, children }: { title: string; testId: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const t = useMessages(chordPlayMessages);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="cp-dialog"
      aria-labelledby={id}
      data-testid={testId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="cp-dialog-in">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="cp-x" onClick={onClose} aria-label={t.close}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
