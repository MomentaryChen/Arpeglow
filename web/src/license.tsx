import type { VideoResult } from './types';

/**
 * 授權標記。措辭刻意保守：只說「作者標示」「自動偵測」，絕不說「合法」「已授權」。
 */
export const LICENSE_DISCLAIMER =
  '依影片說明文字或 YouTube 標示自動偵測，僅代表作者的聲明，本站無法確認其正確性；使用前請到原始來源確認授權條款。';

export function licenseBadges(v: VideoResult): { label: string; title: string }[] {
  const out: { label: string; title: string }[] = [];
  if (v.licenseHint === 'public-domain') out.push({ label: '作者標示：公有領域', title: '影片說明提到 public domain / 公有領域' });
  if (v.licenseHint === 'creative-commons') out.push({ label: '作者標示：CC 授權', title: '影片說明提到 Creative Commons / CC BY / CC0' });
  if (v.licenseHint === 'free-use') out.push({ label: '作者標示：可自由使用', title: '影片說明提到 free to use / royalty free / 可自由使用' });
  if (v.youtubeCreativeCommons)
    out.push({ label: 'YouTube 標示 CC BY', title: '這是影片本身在 YouTube 的授權設定，不一定涵蓋說明中的 MIDI 檔' });
  if (v.trustedSource)
    out.push({ label: '自由授權網站連結', title: '說明中的 MIDI 連結指向聲明採自由授權 / 公有領域政策的網站（Mutopia Project、IMSLP）' });
  return out.map((b) => ({ ...b, title: `${b.title}。${LICENSE_DISCLAIMER}` }));
}
