import { DEFAULT_LOCALE, getLocale, type Locale } from './i18n';

/** 請 AI 用使用者的介面語言寫理由。prompt 是英文，所以這裡是語言的英文名稱；加一種語言時少一筆過不了型別檢查 */
const NAMES: Readonly<Record<Locale, string>> = { 'zh-TW': 'Traditional Chinese', en: 'British English' };

export const promptLanguage = (locale: string = getLocale()): string => NAMES[locale as Locale] ?? NAMES[DEFAULT_LOCALE];
