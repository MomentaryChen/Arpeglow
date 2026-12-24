import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';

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
