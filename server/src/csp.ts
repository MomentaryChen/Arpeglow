/**
 * Content-Security-Policy：頁面只能執行自己的 script、只能連到這裡列出的網站。
 * 萬一有惡意 script 混進頁面，也不能執行、不能把資料（例如使用者填的 API key）用 fetch 等方式送去別的地方。
 *
 * 前端要用新的外部網站時改這裡。正式環境由 index.ts 加在前端檔案的回應上；
 * 開發伺服器（web/vite.config.ts）用同一份來源清單，所以忘了改時 e2e 就會失敗，不會等到上線。
 */
import { createHash } from 'node:crypto';

const DIRECTIVES: Record<string, readonly string[]> = {
  'default-src': ["'self'"],
  // YouTube IFrame API：iframe_api 會再載入 /s/player/… 的程式。只放行這兩個路徑，不放行整個網域
  'script-src': ["'self'", 'https://www.youtube.com/iframe_api', 'https://www.youtube.com/s/player/'],
  // 樣式允許行內：React 的 style、VexFlow 與 alphaTab 都會產生
  'style-src': ["'self'", "'unsafe-inline'"],
  // ytimg：影片縮圖；GitHub：介紹頁示範影片的封面（web/src/demoMedia.ts）
  'img-src': ["'self'", 'data:', 'blob:', 'https://*.ytimg.com', 'https://raw.githubusercontent.com'],
  'font-src': ["'self'", 'data:'],
  'media-src': ["'self'", 'blob:'],
  'connect-src': [
    "'self'",
    // 介紹頁的示範影片
    'https://raw.githubusercontent.com',
    // AI 校正：使用者用自己的 API key 直接呼叫（web/src/transcribe/aiProviders.ts）
    'https://api.anthropic.com',
    'https://api.openai.com',
    'https://generativelanguage.googleapis.com',
    'https://api.grok.com',
    'https://openrouter.ai',
    'https://dashscope.aliyuncs.com',
    'https://api.deepseek.com',
  ],
  // 轉譜 worker 與 service worker（web/sw/sw.ts）
  'worker-src': ["'self'"],
  'manifest-src': ["'self'"],
  'frame-src': ['https://www.youtube.com', 'https://www.youtube-nocookie.com'],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
  // 不讓別的網站把這個網站放進 iframe（點擊劫持）
  'frame-ancestors': ["'none'"],
};

function build(extraScriptSrc: readonly string[]): string {
  return Object.entries(DIRECTIVES)
    .map(([name, sources]) => [name, ...sources, ...(name === 'script-src' ? extraScriptSrc : [])].join(' '))
    .join('; ');
}

/** index.html 裡行內 script 的 hash（主題、樂器顏色要在畫面出現前套用，所以寫在行內） */
export function inlineScriptHashes(html: string): string[] {
  // 瀏覽器解析 HTML 時會把 CRLF 換成 LF 再算 hash
  const scripts = html.replace(/\r\n?/g, '\n').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi);
  return [...scripts].map((m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
}

/** 正式環境：行內 script 只放行 index.html 裡原本就有的那幾段 */
export const productionCsp = (indexHtml: string): string => build(inlineScriptHashes(indexHtml));

/** 開發伺服器：Vite 會插入自己的行內 script，所以 script 放寬，其餘與正式環境相同 */
export const developmentCsp = (): string => build(["'unsafe-inline'"]);
