import { DEFAULT_LOCALE, FALLBACK_LOCALE, matchLocale } from '@arpeglow/midi-core/i18n';

/**
 * 其他語言開放了沒（docs/i18n.md「Rollout」）。手機 App 有自己的開關（mobile/src/i18n/rollout.ts），兩邊的規則要一致。
 *
 * true：頁尾有語言選單，選的（或網址的 ?lang=）會記下來，下次打開還是那個語言。
 * false：大家看到的都是中文。不顯示語言選單、不理以前記下的選擇；
 * 只有網址加 ?lang= 才換語言，而且只到這個分頁關掉為止，給開發、測試與預覽用。
 */
export const LOCALE_ROLLOUT: boolean = true;

/**
 * 第一次來（還沒選過語言）要不要照瀏覽器的語言。LOCALE_ROLLOUT 是 true 才有作用。
 *
 * false：不管瀏覽器是什麼語言都先顯示中文，要英文自己從選單選。
 * true：照瀏覽器的語言，都不支援就用英文。
 */
export const LOCALE_DETECT: boolean = false;

/** 打開網站時的語言。choice：?lang= 或記下來的選擇（沒有是 null）；languages：瀏覽器的語言，照順序 */
export const startLocale = (choice: string | null, languages: readonly string[], detect = LOCALE_ROLLOUT && LOCALE_DETECT): string =>
  choice ?? (detect ? (matchLocale(languages) ?? FALLBACK_LOCALE) : DEFAULT_LOCALE);
