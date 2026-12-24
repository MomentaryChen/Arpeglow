import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { DEFAULT_LOCALE } from '@arpeglow/midi-core/i18n';
import { rethrowPageLoad } from '../chunkError';
import { getLocale, useLocale, withMessages } from './index';

/** 檔案清單（import.meta.glob 的結果，檔名結尾是 .<語言>.tsx）裡，這個語言的檔案；還沒有翻譯就用預設語言的 */
export function pickLocaleFile<T>(files: Record<string, T>, locale: string): T {
  const of = (l: string) => files[Object.keys(files).find((k) => k.endsWith(`.${l}.tsx`)) ?? ''];
  return of(locale) ?? of(DEFAULT_LOCALE);
}

/**
 * 長篇文章（條款、隱私權、介紹）：每種語言一個完整的元件，只下載目前語言的那一份。外層要有 <Suspense>。
 *   const TermsPage = lazyByLocale(import.meta.glob<{ default: ComponentType<Props> }>('./components/legal/Terms.*.tsx'));
 */
export function lazyByLocale<P extends object>(files: Record<string, () => Promise<{ default: ComponentType<P> }>>) {
  const pages = new Map<string, LazyExoticComponent<ComponentType<P>>>();
  const load = (locale: string) => withMessages(pickLocaleFile(files, locale))().catch(rethrowPageLoad);
  function LocalePage(props: P) {
    const locale = useLocale();
    let Page = pages.get(locale);
    if (!Page) pages.set(locale, (Page = lazy(() => load(locale))));
    return <Page {...props} />;
  }
  return Object.assign(LocalePage, { preload: () => void load(getLocale()).catch(() => {}) });
}
