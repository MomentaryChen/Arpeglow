# 介紹頁示範短片

`/intro` 的三支操作短片放在這個資料夾，不打進網站映像檔。介紹頁用 `web/src/demoMedia.ts` 組成 GitHub raw 網址來讀，檔案跟 `develop` 分支走。

| 檔案 | 內容 |
|---|---|
| `practice.mp4` | 練習：歡樂頌瀑布、鍵盤亮鍵、五線譜 |
| `search.mp4` | yt2MIDI：搜尋、篩「有 MIDI 連結」、整理下載連結 |
| `transcribe.mp4` | 音檔轉 MIDI：拖入音檔、轉譜、試聽 |

同名 `.jpg` 是還沒播之前的海報畫面。更新短片時覆寫這些檔案並合併進 `develop` 即可，不必重新部署網站。GitHub raw 把 mp4 回成 `application/octet-stream`，頁面會整份抓下來改成 `video/mp4` 再播。
