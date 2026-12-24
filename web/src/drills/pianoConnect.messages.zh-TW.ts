export default {
  monitor: '用電腦發出琴聲',
  connect: '連接鋼琴',
  waiting: '等待瀏覽器授權…',
  which: '用哪一台琴',
  choose: '請選擇',
  /** fallback：沒接琴時可以用什麼（完整的一句） */
  notFound: (fallback: string) => `沒有偵測到琴，接上後會自動出現。${fallback}`,
  unsupported: (fallback: string) => `這個瀏覽器不能連接 MIDI 琴（Safari、iPhone、iPad 都不支援）。${fallback}`,
};
