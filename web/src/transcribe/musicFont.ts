/**
 * 譜的音樂字型（Bravura）。VexFlow 5 把符頭、譜號這些圖形畫成 <text>，排版也用瀏覽器量字寬，
 * 所以字型要先載好才能畫：沒載好就畫會是方塊，而且量到的是別的字型的寬度，之後不會自己重排。
 *
 * 字型是單獨的 woff2（約 247 kB），要畫譜時才下載；service worker 用到才存（/assets/，見 pwa/routes.ts），不預先下載。
 */
import bravuraUrl from '@vexflow-fonts/bravura/bravura.woff2?url';

let loading: Promise<void> | null = null;

function loadMusicFont(): Promise<void> {
  loading ??= new FontFace('Bravura', `url(${bravuraUrl})`).load().then(
    (face) => void document.fonts.add(face),
    (cause: unknown) => {
      loading = null;
      // 和載不到這個元件的 chunk 是同一件事（離線、部署了新版）：用同樣的訊息，ErrorBoundary 才會顯示同樣的說明（chunkError.ts）
      throw new TypeError(`Failed to fetch dynamically imported module: ${bravuraUrl}`, { cause });
    },
  );
  return loading;
}

/** 包住會畫譜的元件的 import()：字型同時開始下載，兩個都到了才算載入完，這段時間顯示 Suspense 的 fallback */
export const withMusicFont =
  <M>(load: () => Promise<M>) =>
  async (): Promise<M> =>
    (await Promise.all([load(), loadMusicFont()]))[0];
