import { DEFAULT_LOCALE, FALLBACK_LOCALE, matchLocale } from '@arpeglow/midi-core/i18n';

/**
 * 其他語言開放了沒。全部頁面都翻完（docs/i18n.md「Rollout」）才改成 true。
 *
 * false：大家看到的都是中文。不看瀏覽器的語言、不顯示語言選單、不理以前記下的選擇；
 * 只有網址加 ?lang= 才換語言，而且只到這個分頁關掉為止，給開發、測試與預覽用。
 */
export const LOCALE_ROLLOUT: boolean = false;

/** 打開網站時的語言。choice：?lang= 或記下來的選擇（沒有是 null）；languages：瀏覽器的語言，照順序 */
export const startLocale = (choice: string | null, languages: readonly string[], rollout = LOCALE_ROLLOUT): string =>
  choice ?? (rollout ? (matchLocale(languages) ?? FALLBACK_LOCALE) : DEFAULT_LOCALE);
