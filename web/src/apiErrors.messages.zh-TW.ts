import type { Params } from './codeText';

/**
 * 伺服器的錯誤說明，出錯時才下載（api.ts）。key 是 { error, detail } 的 detail 或 error。
 * 一個代碼只有一種意思才能放進來；NOT_FOUND、INVALID_REQUEST、QUOTA_EXCEEDED 有好幾種，要有 detail 才翻得出來（見 docs/i18n.md）
 */
export default {
  INTERNAL: '伺服器發生錯誤',
  RATE_LIMITED: '請求太頻繁，請稍後再試',
  RATE_LIMITED_SEARCH: '搜尋太頻繁，請稍等一下再試',
  RATE_LIMITED_LINK_CHECK: '檢查太頻繁，請稍後再試',
  RATE_LIMITED_REPORT: '檢舉次數太多，請稍後再試',
  RATE_LIMITED_NEW_SEARCH: '你查詢的次數太多了，請稍後再試',
  RATE_LIMITED_NEW_SONG: '你搜尋新歌的次數太多了，請稍後再試；已經有人搜過的歌曲不受限制',
  DAILY_BUDGET_EXHAUSTED: '今天的搜尋額度已用完，已經有人搜過的歌曲仍可搜尋，或先看看「找曲子」頁的熱門影片，明天再來試試新歌',
  MODERATION_UNAVAILABLE: '服務暫時無法搜尋，請稍後再試',
  QUERY_REQUIRED: '請輸入歌名或關鍵字',
  QUERY_TOO_LONG: '關鍵字太長（上限 100 字）',
  BAD_INSTRUMENT: '不支援的樂器',
  INVALID_VIDEO: '影片 ID 不正確',
  VIDEO_NOT_FOUND: '找不到這部影片',
  NO_CHORDS: '這部影片的說明裡沒有可以匯入的和弦',
  INVALID_URL: '連結格式不正確',
  INVALID_REASON: '請選擇檢舉原因',
  YOUTUBE_API_KEY_MISSING: '後端尚未設定 YOUTUBE_API_KEY，請在 server/.env 填入後重新啟動',
  API_KEY_INVALID: 'YouTube API key 無效，請檢查 server/.env',
  YOUTUBE_UNREACHABLE: '暫時連不到 YouTube，請稍後再試',
  YOUTUBE_QUOTA_EXCEEDED: '今日 YouTube API 配額已用完，請明天再試',
  /** reason：YouTube 回的原文（英文） */
  YOUTUBE_ERROR: (p: Params) => `YouTube API 錯誤：${p.reason}`,
  DATABASE_UNAVAILABLE: '資料庫未設定或無法連線',
  DATABASE_DISABLED: '資料庫未設定或無法連線',
  INVALID_PRACTICE: '資料格式不正確',
  PLAYER_NOT_FOUND: '找不到這個練習人',
  TOO_MANY_PLAYERS: (p: Params) => `最多 ${p.max} 個練習人`,
};
