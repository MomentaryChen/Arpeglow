import { useEffect } from 'react';

/** 分頁標題：網站的標題（App.tsx）＋目前這一頁自己的標題。換語言時兩個都會更新，離開頁面就回到網站的標題 */
let site = '';
let page: string | null = null;
const show = () => void (document.title = page ?? site);

export function setSiteTitle(title: string) {
  site = title;
  show();
}

export function usePageTitle(title: string) {
  useEffect(() => {
    page = title;
    show();
    return () => {
      page = null;
      show();
    };
  }, [title]);
}
