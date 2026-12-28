import { createElement, Fragment, useSyncExternalStore, type ReactNode } from 'react';
import {
  DEFAULT_LOCALE,
  getLocale,
  getMessages,
  loadMessages,
  matchLocale,
  setCatalogLoader,
  setLocale,
  subscribeLocale,
  type Catalog,
  type MessageSet,
} from '@arpeglow/midi-core/i18n';
import { LOCALE_ROLLOUT, startLocale } from './rollout';

/**
 * 網頁的多國語言：決定用哪一種語言、下載目錄、給 React 用的 hook。核心在 midi-core 的 i18n.ts，寫法見 docs/i18n.md。
 * 模組載入時不碰 window / localStorage，Node 測試可以直接 import。
 */
export { getLocale, getMessages };

export const LOCALE_KEY = 'yt2midi.locale';

const download = async (ns: string, locale: string): Promise<unknown> => {
  // 測試用的假語言由 zh-TW 目錄產生；正式 build 沒有這一段
  if (import.meta.env.DEV && locale === 'pseudo') return (await import('./pseudoCatalogs')).loadPseudo(ns);
  return (await import('./catalogs')).loadCatalog(ns, locale);
};
setCatalogLoader(download);

const known = (tag: string | null): string | null =>
  tag === null ? null : import.meta.env.DEV && tag === 'pseudo' ? tag : matchLocale([tag]);

/** 選的語言記在哪裡：開放之前只記在這個分頁（見 rollout.ts） */
const store = () => (LOCALE_ROLLOUT ? localStorage : sessionStorage);

function stored(): string | null {
  try {
    return store().getItem(LOCALE_KEY);
  } catch {
    return null;
  }
}

function apply(locale: string): Promise<void> {
  return setLocale(locale).then(() => void (document.documentElement.lang = getLocale()));
}

/** 使用者選的語言（頁尾的選單、?lang=）：記下來，目錄載入完就換，不重新載入頁面 */
export function chooseLocale(locale: string): Promise<void> {
  try {
    store().setItem(LOCALE_KEY, locale);
  } catch {}
  return apply(locale);
}

/**
 * 第一次畫面之前呼叫一次。?lang= 優先（記下來並從網址拿掉），再來是以前選的，都沒有就是中文（打開 LOCALE_DETECT 才照瀏覽器的語言，見 rollout.ts）。
 * 等到目錄載入才 resolve；用預設語言時不下載任何東西。
 */
export function initLocale(): Promise<void> {
  // 別的分頁換了語言，這個分頁也跟著換
  if (LOCALE_ROLLOUT) addEventListener('storage', (e) => e.key === LOCALE_KEY && void apply(known(e.newValue) ?? getLocale()));
  const url = new URL(location.href);
  const asked = url.searchParams.get('lang');
  if (asked !== null) {
    url.searchParams.delete('lang');
    history.replaceState(history.state, '', url);
  }
  const choice = known(asked);
  return choice ? chooseLocale(choice) : apply(startLocale(known(stored()), navigator.languages));
}

export const useLocale = (): string => useSyncExternalStore(subscribeLocale, getLocale);

/** 目前語言的文字，換語言時重新 render。`const t = useMessages(tunerMessages)` → `t.title`、`t.count(3)` */
export const useMessages = <T>(set: MessageSet<T>): Catalog<T> => useSyncExternalStore(subscribeLocale, () => getMessages(set));

/**
 * 包住另外打包的頁面或元件的 import()：程式與它的目錄都到了才算載入完，不會先閃一下中文。
 * ns 有給時跟程式同時開始下載；沒給、或還用到別的目錄，程式到了之後會自動補齊。
 */
export const withMessages =
  <M>(load: () => Promise<M>, ns?: string) =>
  async (): Promise<M> => {
    if (ns && getLocale() !== DEFAULT_LOCALE) void download(ns, getLocale()).catch(() => {});
    const m = await load();
    await loadMessages();
    return m;
  };

/** 句子裡夾著連結或粗體：目錄的函式回傳陣列，這裡接成一段（見 docs/i18n.md「Elements inside a sentence」） */
export const rich = (parts: readonly ReactNode[]): ReactNode => createElement(Fragment, null, ...parts);
