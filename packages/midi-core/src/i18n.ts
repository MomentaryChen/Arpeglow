/**
 * 介面多國語言的核心：語言清單、目前的語言、文字目錄（catalog）的登記與載入。寫法與規則見 docs/i18n.md。
 *
 * 不碰 DOM：語言從哪裡來、記在哪裡、其他語言的目錄怎麼下載，由網頁（web/src/i18n）或手機 App 決定。
 * 預設語言（zh-TW）的目錄跟程式打包在一起；其他語言用 setCatalogLoader 給的方法另外載入，還沒載入時先用預設語言。
 */

/** 支援的語言。加一種語言：這裡加一行，再加每個目錄的 messages.<id>.ts。name 用那個語言自己的說法 */
export const LOCALES = [
  { id: 'zh-TW', name: '繁體中文' },
  { id: 'en', name: 'English' },
] as const;

export type Locale = (typeof LOCALES)[number]['id'];

/** 文字的來源，跟程式打包在一起 */
export const DEFAULT_LOCALE: Locale = 'zh-TW';
/** 使用者的語言都不支援時用的 */
export const FALLBACK_LOCALE: Locale = 'en';

/**
 * 其他語言的目錄要符合的型別：跟 zh-TW 的目錄同樣的 key，少一個或多一個都過不了型別檢查。
 * 句子是字串，帶參數的是函式（參數相同），可以分組。
 */
export type Catalog<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends (...args: infer A) => string
      ? (...args: A) => string
      : T[K] extends (...args: never[]) => unknown
        ? T[K]
        : Catalog<T[K]>;
};

export interface MessageSet<T> {
  /** 目錄檔的位置：'tuner' 是 web/src/tuner/messages.<語言>.ts（規則見 docs/i18n.md） */
  readonly ns: string;
  readonly source: Catalog<T>;
  readonly loaded: Record<string, Catalog<T> | undefined>;
}

/** 下載一個目錄；檔案不存在或下載失敗就 reject */
export type CatalogLoader = (ns: string, locale: string) => Promise<unknown>;

const sets = new Set<MessageSet<any>>();
const pending = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let loader: CatalogLoader | null = null;
/** 畫面現在用的語言 */
let current: string = DEFAULT_LOCALE;
/** 使用者要的語言：目錄載入完才換成 current */
let wanted: string = DEFAULT_LOCALE;

const notify = () => listeners.forEach((l) => l());

export function subscribeLocale(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** 目前的語言，可以直接給 Intl 與 toLocaleString */
export const getLocale = (): string => current;

export function setCatalogLoader(fn: CatalogLoader) {
  loader = fn;
}

function load(set: MessageSet<any>): Promise<void> | undefined {
  const locale = wanted;
  if (locale === DEFAULT_LOCALE || set.loaded[locale] || !loader) return;
  const key = `${locale} ${set.ns}`;
  let p = pending.get(key);
  if (!p) {
    // 失敗就先用預設語言，下次需要時再試
    p = loader(set.ns, locale)
      .then((c) => void (set.loaded[locale] = c as Catalog<any>), () => {})
      .then(() => {
        pending.delete(key);
        notify();
      });
    pending.set(key, p);
  }
  return p;
}

/** 登記一個目錄。放在 messages.ts，元件用 useMessages 讀 */
export function defineMessages<T>(ns: string, source: T): MessageSet<T> {
  const set: MessageSet<T> = { ns, source: source as Catalog<T>, loaded: {} };
  sets.add(set);
  void load(set);
  return set;
}

/** 目前語言的文字。React 元件用 useMessages（換語言時才會更新）；這個給 canvas 與一般函式，用到時才呼叫，不要存在模組變數 */
export const getMessages = <T>(set: MessageSet<T>): Catalog<T> => set.loaded[current] ?? set.source;

/** 等目前登記的目錄都載入（預設語言不用等）。不會 reject */
export async function loadMessages(): Promise<void> {
  if (wanted !== DEFAULT_LOCALE) await Promise.all([...sets].map(load));
}

/** 換語言：先載入已登記的目錄再一次換過去，畫面不會中英混雜，也不用重新載入頁面 */
export async function setLocale(locale: string): Promise<void> {
  wanted = locale;
  await loadMessages();
  if (wanted !== locale || current === locale) return;
  current = locale;
  notify();
}

const primary = (tag: string) => tag.toLowerCase().split('-')[0];

/** 依使用者的語言順序找支援的語言：先比完整的，再比主要語言（zh-HK → zh-TW、en-GB → en）；都沒有回 null */
export function matchLocale(tags: readonly string[]): Locale | null {
  for (const tag of tags) {
    const hit = LOCALES.find((l) => l.id.toLowerCase() === tag.toLowerCase()) ?? LOCALES.find((l) => primary(l.id) === primary(tag));
    if (hit) return hit.id;
  }
  return null;
}
