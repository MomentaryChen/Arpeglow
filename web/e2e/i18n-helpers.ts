/**
 * 找出畫面上沒有進文字目錄的字（docs/i18n.md「Finding untranslated text」）。
 *
 * 假語言 pseudo 把目錄裡的每一句包成 ⟦…⟧（由 zh-TW 目錄自動產生，只有開發伺服器有），
 * 所以畫面上、標籤裡沒有記號的字，就是還寫死在程式裡的。跟語言無關：加新語言不用改。
 *
 *   await openPseudo(page);            // 在 page.goto 之前
 *   await page.goto('/tuner');
 *   expect(await unmarkedText(page, { allow: [/^C大調$/], skip: ['.song-title'] })).toEqual([]);
 */
import type { Page } from '@playwright/test';

/** 之後打開的頁面都用假語言；照介面語言格式化的日期與相對時間也加上記號（寫死語言的不會有，就會被找出來） */
export async function openPseudo(page: Page) {
  await page.addInitScript(() => {
    // 跟自己在網址加 ?lang=pseudo 一樣：語言開放前後都能用（src/i18n/rollout.ts）
    const url = new URL(location.href);
    if (url.protocol.startsWith('http') && !url.searchParams.has('lang')) {
      url.searchParams.set('lang', 'pseudo');
      history.replaceState(history.state, '', url);
    }
    const mark = (s: string) => (/\p{L}/u.test(s) ? `⟦${s}⟧` : s);
    for (const [proto, names] of [
      [Date.prototype, ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']],
      [Number.prototype, ['toLocaleString']],
    ] as [Record<string, any>, string[]][]) {
      for (const name of names) {
        const original = proto[name];
        proto[name] = function (locale?: string, options?: object) {
          const s = original.call(this, locale === 'pseudo' ? 'zh-TW' : locale, options);
          return locale === 'pseudo' ? mark(s) : s;
        };
      }
    }
    const format = Intl.RelativeTimeFormat.prototype.format;
    Intl.RelativeTimeFormat = new Proxy(Intl.RelativeTimeFormat, {
      construct(target, [locale, options]) {
        const f = new target(locale === 'pseudo' ? 'zh-TW' : locale, options);
        if (locale === 'pseudo') f.format = (...a) => mark(format.apply(f, a));
        return f;
      },
    });
    // canvas 上的字不在 DOM 裡：畫的時候記下來
    const drawn = ((window as any).__canvasText = new Set<string>());
    for (const C of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
      for (const name of ['fillText', 'strokeText'] as const) {
        const original = C.prototype[name];
        C.prototype[name] = function (this: any, text: string, ...rest: any[]) {
          drawn.add(String(text));
          return (original as any).call(this, text, ...rest);
        } as any;
      }
    }
  });
}

export interface UnmarkedOptions {
  /** 只看這個元素裡面；預設整頁（包含對話框與分頁標題） */
  root?: string;
  /** 不用翻譯的內容：曲名、歌詞、使用者寫的譜…。這些元素裡的字與標籤都不看 */
  skip?: string[];
  /** 整段文字符合就算沒問題：和弦名稱、專有名詞 */
  allow?: RegExp[];
}

/** 每一頁都不用翻譯的：品牌、語言選單（用自己的說法）、標了 data-i18n-skip 的（開發用說明） */
const SKIP = ['.brand-name', '.locale-select select', '[data-i18n-skip]', 'script', 'style', 'noscript'];
/** 音名與頻率 */
const ALLOW = [/^[A-G][#b♯♭]?-?\d?$/, /^[\d.,]+ Hz$/];

/** 沒有記號的文字，格式是「在哪裡: 文字」；全部都進了目錄就是空的。沒有字母的（數字、標點）不算 */
export async function unmarkedText(page: Page, { root, skip = [], allow = [] }: UnmarkedOptions = {}): Promise<string[]> {
  const found = await page.evaluate(
    ({ root, skip }) => {
      const out: [where: string, text: string][] = [];
      const skipped = (el: Element) => el.closest(skip) !== null;
      const name = (el: Element) => el.tagName.toLowerCase() + (el.getAttribute('class') ? `.${el.getAttribute('class')!.trim().split(/\s+/)[0]}` : '');
      const top = root ? document.querySelector(root) : document.body;
      if (!top) return [['root', `not found: ${root}`] as [string, string]];
      const visible = (el: Element) => el.tagName === 'OPTION' || el.checkVisibility();

      const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const el = walker.currentNode.parentElement!;
        if (!skipped(el) && visible(el)) out.push([name(el), walker.currentNode.nodeValue ?? '']);
      }
      const ATTRS = ['aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'title', 'placeholder', 'alt', 'label'];
      for (const el of [top, ...top.querySelectorAll('*')]) {
        if (skipped(el) || !visible(el)) continue;
        for (const a of ATTRS) if (el.hasAttribute(a)) out.push([`${name(el)}[${a}]`, el.getAttribute(a)!]);
      }
      if (!root) {
        out.push(['document.title', document.title]);
        for (const s of (window as any).__canvasText ?? []) out.push(['canvas', s]);
      }
      return out;
    },
    { root, skip: [...SKIP, ...skip].join(',') },
  );

  const allowed = [...ALLOW, ...allow];
  const bad = found.flatMap(([where, text]) => {
    let rest = text;
    // 句子的參數可能本身就是翻譯好的字（樂器名稱）：從最裡面的記號開始拿掉
    for (let prev = ''; prev !== rest; ) [prev, rest] = [rest, rest.replace(/⟦[^⟦⟧]*⟧/g, '')];
    rest = rest.trim();
    return /\p{L}/u.test(rest) && !allowed.some((re) => re.test(rest)) ? [`${where}: ${rest}`] : [];
  });
  return [...new Set(bad)];
}
