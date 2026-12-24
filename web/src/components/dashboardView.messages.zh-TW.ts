export default {
  sections: {
    featured: { title: '精選', hint: '站長推薦' },
    trending: { title: '近 7 天熱門', hint: '最常被點開、點下載' },
    recent: { title: '大家剛剛在看', hint: '最近被點開' },
    searchedMidi: { title: '大家搜過的 MIDI', hint: '附 MIDI 連結，依讚數排序' },
  },
  failed: '推薦影片暫時無法載入，直接在上方搜尋歌名即可。',
  loading: '載入中…',
  empty: '輸入歌名後，會搜尋 YouTube 上的 MIDI / 鋼琴教學影片，並從影片說明中找出作者附上的 MIDI 下載連結。',
  opened: (n: number) => `${n} 次點開`,
  updated: (time: string) => `資料更新時間：${time}`,
  prev: '往左',
  next: '往右',
};
