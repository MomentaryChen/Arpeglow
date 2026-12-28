import { useSyncExternalStore } from 'react';
import { getLocale, getMessages, matchLocale, setLocale, subscribeLocale, type Catalog, type MessageSet } from '@arpeglow/midi-core/i18n';
import type { KV } from '../storage/jsonKV';
import { LOCALE_DETECT, LOCALE_ROLLOUT, startLocale } from './rollout';

/**
 * 手機 App 的多國語言：決定用哪一種語言、記住選擇、給 React 用的 hook。核心在 midi-core 的 i18n.ts，寫法見 docs/i18n.md。
 * 這個檔不 import 原生模組，Node 測試可以直接用；裝置的語言與目錄的載入在 native.ts。
 */
export { getLocale, getMessages };

export const LOCALE_KEY = 'arpeglow.locale';

let store: KV | null = null;

const known = (tag: string | null): string | null => (tag === null ? null : matchLocale([tag]));

/**
 * 設定檔讀好之後、第一個畫面之前呼叫一次。以前選的優先；沒選過是中文（打開 LOCALE_DETECT 才照裝置的語言，見 rollout.ts）。
 * 目錄載入完才 resolve，畫面不會先閃一下中文。
 */
export function initLocale(kv: KV, languages: readonly string[], rollout = LOCALE_ROLLOUT, detect = LOCALE_DETECT): Promise<void> {
  store = kv;
  return setLocale(startLocale(rollout ? known(kv.getItem(LOCALE_KEY)) : null, languages, rollout && detect));
}

/** 使用者選的語言：馬上換，不用重開 App。開放之前不記下來，關掉 App 就回到中文 */
export function chooseLocale(locale: string, rollout = LOCALE_ROLLOUT): Promise<void> {
  if (rollout) store?.setItem(LOCALE_KEY, locale);
  return setLocale(locale);
}

export const useLocale = (): string => useSyncExternalStore(subscribeLocale, getLocale);

/** 目前語言的文字，換語言時重新 render。`const t = useMessages(playerMessages)` → `t.play`、`t.cents(3)` */
export const useMessages = <T>(set: MessageSet<T>): Catalog<T> => useSyncExternalStore(subscribeLocale, () => getMessages(set));
