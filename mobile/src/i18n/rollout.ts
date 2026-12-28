import { DEFAULT_LOCALE, FALLBACK_LOCALE, matchLocale } from '@arpeglow/midi-core/i18n';

/**
 * 其他語言在 App 裡開放了沒（docs/i18n.md「Mobile app」）。跟網頁的開關（web/src/i18n/rollout.ts）是分開的兩個，兩邊的規則要一致。
 *
 * true：兩個首頁的最下面有語言選單，選的會記下來，下次打開還是那個語言。
 * false：大家看到的都是中文。不顯示語言選單、不理以前記下的選擇。
 * 只有開發版（__DEV__）看得到語言選單，選了不會記下來，關掉 App 就回到中文。
 */
export const LOCALE_ROLLOUT: boolean = true;

/**
 * 第一次打開（還沒選過語言）要不要照裝置的語言。LOCALE_ROLLOUT 是 true 才有作用。
 *
 * false：不管裝置是什麼語言都先顯示中文，要英文自己從選單選。
 * true：照裝置的語言，都不支援就用英文。
 */
export const LOCALE_DETECT: boolean = false;

/** 打開 App 時的語言。choice：以前選的（沒有是 null）；languages：裝置的語言，照順序 */
export const startLocale = (choice: string | null, languages: readonly string[], detect = LOCALE_ROLLOUT && LOCALE_DETECT): string =>
  choice ?? (detect ? (matchLocale(languages) ?? FALLBACK_LOCALE) : DEFAULT_LOCALE);

/** 要不要顯示語言選單 */
export const showLocalePicker = (dev: boolean, rollout = LOCALE_ROLLOUT): boolean => rollout || dev;

/** 系統給的語言代碼換成 BCP 47：Android 是 Java 的寫法（zh_TW、zh_TW_#Hant），iOS 本來就是（zh-Hant-TW） */
export const languageTag = (id: string): string => id.replace(/_#?/g, '-');
