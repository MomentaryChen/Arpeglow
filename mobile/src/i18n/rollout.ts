import { DEFAULT_LOCALE, FALLBACK_LOCALE, matchLocale } from '@arpeglow/midi-core/i18n';

/**
 * 其他語言在 App 裡開放了沒。跟網頁的開關（web/src/i18n/rollout.ts）是分開的兩個，由專案擁有者決定何時改成 true。
 *
 * false：大家看到的都是中文。不看裝置的語言、不顯示語言選單、不理以前記下的選擇。
 * 只有開發版（__DEV__）的首頁最下面有語言選單可以預覽，選了不會記下來，關掉 App 就回到中文。
 */
export const LOCALE_ROLLOUT: boolean = false;

/** 打開 App 時的語言。choice：以前選的（沒有是 null）；languages：裝置的語言，照順序 */
export const startLocale = (choice: string | null, languages: readonly string[], rollout = LOCALE_ROLLOUT): string =>
  choice ?? (rollout ? (matchLocale(languages) ?? FALLBACK_LOCALE) : DEFAULT_LOCALE);

/** 要不要顯示語言選單 */
export const showLocalePicker = (dev: boolean, rollout = LOCALE_ROLLOUT): boolean => rollout || dev;

/** 系統給的語言代碼換成 BCP 47：Android 是 Java 的寫法（zh_TW、zh_TW_#Hant），iOS 本來就是（zh-Hant-TW） */
export const languageTag = (id: string): string => id.replace(/_#?/g, '-');
