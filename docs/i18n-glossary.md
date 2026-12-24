# Glossary: 繁體中文 → English

Product terms for the interface. The rules for writing messages are in [i18n.md](i18n.md). **(?)** marks a term that someone should confirm before it spreads.

## English style

- British spelling, as in the README: practise (verb), practice (noun), analyse, synthesise.
- Sentence case for headings, buttons and menus: “Find songs”, not “Find Songs”.
- Buttons start with a verb. Error text says what to do next.
- Speak to the player as “you”; no exclamation marks.
- Curly quotes (“ ”, ’) and `…`. No full-width punctuation. A button named in a sentence goes in quotes: press “Auto”.
- Write what a musician would say: “flat” and “sharp”, not “low” and “high”; “string 6”, not “6th string”.

## Pages and navigation

| 繁體中文 | English | Notes |
|---|---|---|
| 練習 | Practice | Menu item for `/midi` and `/chords` |
| 找曲子 | Find songs | Piano, `/find` |
| 找譜 | Find sheets | Guitar and ukulele, `/chords/find` (?) “Find chords and TAB” says more but is long for the menu |
| 換樂器再找 | Search for another instrument | |
| 調音器 | Tuner | |
| 練習紀錄 | Practice history | `/practice`. The README says “practice records”; history is what players look for |
| 紀錄 | History | Short form in the menu |
| 音檔轉 MIDI | Audio to MIDI | `/transcribe` |
| 轉譜 | Transcribe, transcription | |
| 介紹、功能介紹 | Features | `/intro` |
| 關於本站 | About | |
| 小練習 | Mini drills | `/drills` |
| 入門課程 | Starter course | |
| 我的曲子 | My songs | |
| 我的和弦譜 | My chord sheets | |
| 曲庫 | Library | |
| TAB 指彈 | TAB fingerstyle | `/tab` |
| 和弦跟彈 | Chord play-along | `/chords/play` |
| 跟彈 | Play along | |
| 首頁 | Home | |
| 原始碼公開 | Source code (link), source available (prose) | The licence is FSL-1.1-ALv2, so do not write “open source” |
| 服務條款 / 隱私權政策 | Terms of service / Privacy policy | |
| 帳號 / 登入 / 登出 | Account / Sign in / Sign out | Not “log in” |
| 語言 | Language | |

## Instruments

| 繁體中文 | English | Notes |
|---|---|---|
| 樂器 | Instrument | |
| 鋼琴 / 吉他 / 烏克麗麗 | Piano / Guitar / Ukulele | From `instrumentName(id)` |
| 木吉他 / 電吉他 | Acoustic guitar / Electric guitar | |
| 鍵盤 / 撥弦 / 旋律樂器 / 打擊 | Keyboard / Plucked strings / Melody instruments / Percussion | Groups in the instrument menu |
| 6 弦 | String 6 | String 1 is the highest-sounding one |
| 高音 G / 低音 G | High G / Low G | Ukulele string 4 |
| 空弦 | Open string | |
| 指板 | Fretboard | |
| 移調夾 | Capo | |
| 移調 | Transpose | |
| 左手 / 右手 / 兩手 | Left hand / Right hand / Both hands | |
| 指法 | Fingering | |
| 刷弦 / 刷法 | Strum / Strumming pattern | |

## Practice

| 繁體中文 | English | Notes |
|---|---|---|
| 學（等待） | Learn (wait mode) | The song waits for the right note |
| 考（節奏） | Test (rhythm mode) | (?) “Perform” sounds less like school |
| 等待 / 節奏 | Wait / Rhythm | Names of the modes, in `core/music` |
| 只看不判定 | Watch only | Follow along without being judged |
| 試聽 | Listen | |
| 試玩 | Trial | Screen or computer keys; not scored |
| 開始練習 | Start practising | |
| 開始前準備 | Get ready | |
| 再練一次 | Practise again | |
| 放慢再練 | Practise slower | |
| 結束練習 | End practice | |
| 循環 / 循環練 | Loop | |
| 換一首 | Change song | |
| 從頭 | From the top | |
| 暫停 / 繼續 | Pause / Resume | |
| 速度 | Tempo (BPM), speed (percent) | |
| 節拍器 / 預備拍 | Metronome / Count-in | |
| 伴奏 | Backing | |
| 光軌 | Light trail | |
| 瀑布 / 五線譜 / 卷簾 | Waterfall / Staff / Piano roll | |
| 大字 / 整頁譜 | Big letters / Whole sheet | |
| 段落 / 小節 / 拍 | Section / Bar / Beat | Bar, not measure |
| 每日目標 / 達標 | Daily goal / Goal met | |
| 連續 n 天 | n-day streak | |
| 今天練什麼 | What to practise today | |
| 進步曲線 | Progress curve | |
| 熟練度 | Mastery | |
| 一輪 | Run | |

## Judging and results

| 繁體中文 | English | Notes |
|---|---|---|
| 準 (rhythm) | On time | |
| 早 / 晚 | Early / Late | |
| 漏掉、漏彈 | Missed | |
| 錯音 | Wrong note | |
| 準時率 / 正確率 | On-time rate / Accuracy | |
| 寬鬆 / 標準 / 嚴格 | Relaxed / Standard / Strict | How strictly timing is judged |
| 最佳 / 最近一次 | Best / Latest | |
| 力度 | Dynamics | |
| 校準延遲 | Calibrate latency | |

## Tuner and microphone

| 繁體中文 | English | Notes |
|---|---|---|
| 準 (pitch) | In tune | Not the same as 準 in rhythm |
| 偏低 / 偏高 | Flat / Sharp | |
| 音分 | Cent | 1 cent, 12 cents |
| 音準 | Tuning | Label of the meter |
| 定弦 | Tuning | |
| 半音階 / 半音 | Chromatic / Semitone | |
| 參考音 | Reference note | |
| 自動 / 鎖定 | Auto / Lock | |
| 把弦轉緊 / 放鬆 | Tighten / Loosen the string | |
| 撥一根弦 | Pluck a string | |
| 音孔 | Sound hole | |
| 開啟 / 關閉麥克風 | Turn on / Turn off microphone | |
| 沒有聲音 | No sound | |
| 在聽… | Listening… | |

## Sheets and songs

| 繁體中文 | English | Notes |
|---|---|---|
| 和弦譜 | Chord sheet | |
| 和弦 / 和弦圖 | Chord / Chord diagram | |
| 主歌 / 副歌 / 前奏 | Verse / Chorus / Intro | |
| 調 | Key | |
| 示範曲 | Demo song | |
| 檢查 / 重新檢查 | Check / Check again | |
| AI 校正 | AI correction | |
| 要確認的地方 / 小提醒 | Worth checking / Tips | (?) |
| 匯入練習 | Import and practise | |

## Common

| 繁體中文 | English | Notes |
|---|---|---|
| 搜尋 / 清除 | Search / Clear | |
| 儲存 / 刪除 / 取消 / 關閉 | Save / Delete / Cancel / Close | |
| 還原 | Undo | |
| 再試一次 / 重新載入 | Try again / Reload | |
| 載入中… / 讀取中… | Loading… | |
| 先不用 | Not now | |
| 選用 | Optional | |
| 設定 | Settings | |
| 這台裝置 | This device | |
| 同步 | Sync | |
| 離線 | Offline | |
| 剛剛 | Just now | |
| 請稍後再試 | Please try again later | |
