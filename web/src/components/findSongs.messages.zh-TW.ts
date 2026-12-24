export default {
  pageTitle: (query: string, site: string) => `${query ? `「${query}」的搜尋結果 — ` : ''}找曲子 — ${site}`,
  title: '找曲子',
  lead: '用歌名找 MIDI：搜尋 Synthesia、鋼琴教學等影片，標出附有 MIDI 下載連結的。',
  resultsTitle: (query: string) => `「${query}」的搜尋結果`,
  /** found：相關的影片；offTopic：可能不相關的；catalog：結果來自本站收錄的影片 */
  resultsMeta: <T>(b: (text: string) => T, found: number, midi: number, offTopic: number, catalog: boolean) => [
    `找到 ${found} 部相關影片，其中 `,
    b(`${midi} 部附 MIDI 連結`),
    `${offTopic > 0 ? `（另有 ${offTopic} 部可能不相關）` : ''} · 搜尋結果來自 YouTube${catalog ? '（本站近 30 天收錄的影片）' : ''}`,
  ],

  sort: '排序',
  sorts: {
    recommended: '推薦（相關 → 授權明確 → 有 MIDI → 讚數）',
    likes: '讚數最多',
    views: '觀看數最多',
    newest: '最新上傳',
  },
  filter: '篩選',
  filters: { all: '全部', midi: '有 MIDI 連結', links: '有任何下載連結', license: '授權明確' },
  noneMatch: (filter: string) => `目前載入的影片沒有符合「${filter}」的`,
  noneMatchText: '可以看看全部結果，或載入更多影片再篩選。',
  noMidi:
    '目前載入的相關影片都沒有附 MIDI 連結。可以載入更多影片，或打開影片直接錄下它的聲音轉成 MIDI （桌機版 Chrome、Edge 錄分頁聲音，其他瀏覽器改用麥克風錄喇叭播出的聲音）。',
  moreFromYouTube: '到 YouTube 搜尋更多影片',
};
