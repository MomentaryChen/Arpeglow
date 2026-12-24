/**
 * 授權標記。措辭刻意保守：只說「作者標示」「自動偵測」（英文 creator states），絕不說「合法」「已授權」（legal、licensed）。
 */
const DISCLAIMER = '依影片說明文字或 YouTube 標示自動偵測，僅代表作者的聲明，本站無法確認其正確性；使用前請到原始來源確認授權條款。';

export default {
  badges: {
    'public-domain': { label: '作者標示：公有領域', why: '影片說明提到 public domain / 公有領域' },
    'creative-commons': { label: '作者標示：CC 授權', why: '影片說明提到 Creative Commons / CC BY / CC0' },
    'free-use': { label: '作者標示：可自由使用', why: '影片說明提到 free to use / royalty free / 可自由使用' },
    youtube: { label: 'YouTube 標示 CC BY', why: '這是影片本身在 YouTube 的授權設定，不一定涵蓋說明中的 MIDI 檔' },
    trusted: { label: '自由授權網站連結', why: '說明中的 MIDI 連結指向聲明採自由授權 / 公有領域政策的網站（Mutopia Project、IMSLP）' },
  },
  disclaimer: DISCLAIMER,
  /** 標記的提示：為什麼有這個標記，再加上面的聲明 */
  explain: (why: string) => `${why}。${DISCLAIMER}`,
};
