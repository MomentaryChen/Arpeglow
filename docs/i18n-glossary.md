# Glossary: 繁體中文 → English

Product terms for the interface. The rules for writing messages are in [i18n.md](i18n.md). **(?)** marks a term that someone should confirm. The owner has not reviewed the English yet; open questions and terms that are translated in more than one way are listed under [To confirm with the owner](#to-confirm-with-the-owner).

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
| 音檔轉譜 | Audio to TAB | `/transcribe` for guitar and ukulele |
| 和弦跟彈 | Chord play-along | `/chords/play` |
| 跟彈 | Play along | |
| 首頁 | Home | |
| 原始碼公開 | Source code (link), source available (prose) | The licence is FSL-1.1-ALv2, so do not write “open source” |
| 服務條款 / 隱私權政策 | Terms of service / Privacy policy | |
| 帳號 / 登入 / 登出 | Account / Sign in / Sign out | Not “log in” |
| 語言 | Language | |
| 管理後台 | Admin | |
| 第 n 課 / 下一課 | Lesson n / Next lesson | |
| 完成 (a lesson) | Done | |
| 刷和弦 / TAB 旋律 | Strumming chords / TAB melodies | Parts of the starter course |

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
| 每拍一下 / 民謠 / 八分上下 | Once a beat / Folk / Down-up eighths | Strumming patterns (?) |
| 華爾滋 / 兩大拍 / 六八拍 | Waltz / Two to the bar / 6/8 pattern | Strumming patterns (?) |
| 民謠刷法 / 島嶼刷法 / 切音 | Folk strum / Island strum / Chuck | |
| 品 / 格 | Fret | “String 6, fret 3” |
| 把位 / 開放把位 | Position / Open position | “Move to position 5” |
| 封閉和弦、封閉 / 根音 | Barre chord, barre / Root | |
| 食指 / 中指 / 無名指 / 小指 | Index / Middle / Ring / Little finger | |
| 改指法 | Change fingering | |
| 檢查結果 | Playability check | In the fingering editor |
| 不好按 | Hard to play, hard to reach; “hard spot” for a place in the song | |
| 程式推算 / 照檔案 | Worked out automatically, suggested / From the file | Where a fingering comes from |
| 接上的琴 | Connected piano | |
| 接琴與錄音 | Connect a piano or record | |
| 螢幕鍵盤 / 電腦鍵盤 | Screen keyboard / Computer keyboard | |
| 延音踏板 | Sustain pedal | |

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
| 接著練 | Carry on | The row with the song practised last |
| 組 | Step | The note or chord to play at one moment: “Step 3 / 40”, “12 steps”. In an instruction write “the next notes” |
| 等你彈 | Play: … | Followed by the notes. “Your turn” when there are none |
| 還差 | Still to play | |
| 練法 | Part | Column and label. Both hands / Right hand / Left hand / Melody / Chords / As written |
| 照原譜 | As written | |
| 判定 | Timing | Label of Relaxed / Standard / Strict |
| 原速 | ×1 | |
| 自動加速 | Auto speed-up | |
| 沒錯的一輪 | Clean pass | One pass through the loop |
| 段落熟練度 | Section mastery | |
| 練習人 | Player | |
| 練這裡 | Work on this | |
| 彈到最後 | To the end | (?) |
| 還是 C / 再 2 拍 | Stay on C / In 2 beats | On the chord play-along stage |
| 按 G 調 (with a capo) | G shapes | |
| 簡化和弦 | Simplify chords | |
| 和弦聲 | Chord sound | |
| 連擊 | Combo | |
| 練習設定 | Practice settings | |
| 專注練習、專注版面 | Focus mode | |
| 簡潔特效 | Simple effects | |
| 觸鍵音色 / 殘響 / 力度回饋 | Touch-sensitive tone / Reverb / Dynamics feedback | |
| 換輸入 | Change input | |
| 示範彈奏 | Demo player | Mobile: the virtual piano plays the expected notes |
| 虛擬鋼琴 / 鋼琴聲 | Virtual piano / Piano sound | Mobile |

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
| 平均度 | Evenness | “Right-hand evenness” |
| 多彈、多拍 | Extra | |
| 沒對上 | Off the beat | |
| 完整彈完 | Full run | From start to finish |
| 片段 | Partial | A run that does not cover the whole song |
| 一次就彈對 | Right first time | |
| 平均偏差 / 平均差距 | Average offset / Average error | Signed / absolute |
| 試玩最佳 | Trial best | |
| 校準延遲 | Calibrate latency | |

## Mini drills and course

| 繁體中文 | English | Notes |
|---|---|---|
| 認音 / 打拍子 | Note reading / Rhythm tapping | |
| 刷弦拍子、刷法拍子 | Strumming rhythm | |
| 指板找音 / 四根弦找音 | Fretboard notes / Notes on four strings | |
| 高音譜 / 低音譜 | Treble clef / Bass clef | |
| 加線 | Ledger lines | |
| 升降記號、升降音 | Sharps and flats | |
| 四分 / 八分 / 十六分音符 | Quarter / Eighth / Sixteenth note | (?) British players say crotchet, quaver and semiquaver |
| 切分 / 附點 / 休止符 | Syncopation / Dotted / Rest | |
| 三拍子 | Three-four time | |
| 蹦、恰、恰 | “oom-pah-pah” | |
| Do、Re、Mi | C, D, E | Note names |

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
| 看不懂的和弦 | Unrecognised chord | |
| 調（C 調）/ 調不確定 | Key of C / Key unclear | |
| 拍號 / 調號 / 音域 | Time signature / Key / Range | |
| 升半音 / 降半音 | Up a semitone / Down a semitone | |
| 未命名和弦譜 | Untitled chord sheet | Saved forms are recognised by `sheetName()` |
| 套用 / 全部不要 | Apply / Discard all | AI suggestions |
| 小星星 / 歡樂頌 | Twinkle, Twinkle, Little Star / Ode to Joy | Demo songs |
| 還沒練 / 練習中 / 熟了 | New / Learning / Known | Groups in the song row |
| 熟悉度 / 來源 / 種類 | Progress / Source / Type | Ways to divide the song row |
| 釘選 / 取消釘選 | Pin / Unpin | |
| 音軌 | Track | |
| 全譜 | Full score | |
| TAB 捲軸 | TAB lane | |
| 回曲庫 | Back to library | |
| 最近開過的檔案 | Recent files | |
| 匯出 / 匯入備份 | Export / Import backup | |

## Finding music

| 繁體中文 | English | Notes |
|---|---|---|
| 最近看過 | Recently viewed | |
| 精選 | Featured | |
| 作者標示 | Creator states | Never “licensed” or “legal” |
| 授權明確 | Licence stated | (?) |
| 自由授權網站連結 | Link to a free-licence site | |
| 免費和弦譜 | Free chord sheet | |
| 存起來，先編輯 | Save and edit | |
| 短網址 | Short link | |
| 檢舉 | Report | |

## Transcription and AI correction

| 繁體中文 | English | Notes |
|---|---|---|
| 修正 (step) / 改音符 | Fix / Edit notes | |
| 轉譜設定 | Settings | |
| 音符起始門檻 / 音符持續門檻 | Note onset threshold / Note sustain threshold | |
| 泛音 | Overtone | |
| 量化 | Quantise | |
| 原音 / 轉譜結果 | Original / Transcription | |
| 原型 | Prototype | |

## Account and sync

| 繁體中文 | English | Notes |
|---|---|---|
| 登入方式 | Sign-in method | |
| 連結 / 取消連結 | Link / Unlink | |
| 帳號代號 | Account ID | |
| 雲端空間 | Cloud storage | |
| 衝突副本 | Conflict copy | Saved into the title; `conflictTitle.ts` recognises both languages |
| 稍後再說 | Decide later | |

## Introduction and legal pages

| 繁體中文 | English | Notes |
|---|---|---|
| 示意 | Example | Label on made-up results |
| 功能總覽 | All features | |
| 常見問題 | Questions and answers | |
| 使用紀錄 | Usage records | |
| 匿名訪客 ID | Anonymous visitor ID | |
| 檢舉與下架 | Reports and takedown | |
| 不託管、不轉載 | Does not host or redistribute | |

## Admin console

| 繁體中文 | English | Notes |
|---|---|---|
| 管理員、管理者 | Admin | A person |
| 駁回 | Dismiss | A report |
| 封鎖 / 解除封鎖 / 封鎖清單 | Block / Unblock / Blocklist | |
| 精選影片 | Featured videos | |
| 下架 | Takedown | |
| 移除項目 | Items removed (notice), Remove items (action) | |
| 解除移除 | Takedown lifted (notice), Lift takedown (action) | |
| 停用帳號 | Account closed (notice), Close account (action) | A user’s account; it cannot be reopened |
| 停用管理員 | Disable admin | Can be enabled again |
| 權利人 | Rights holder | |
| 稽核紀錄 | Audit log | |
| 兩步驟驗證 / 驗證碼 | Two-step verification / Code | |
| 信任裝置 / 撤銷 | Trusted device / Revoke | |
| 初始化金鑰 | Setup key | |
| 快取 / 命中 / 配額 | Cache / Hit / Quota | |
| 搜尋查詢範本 | Search query templates | |
| 補上的字 / 比對時忽略的字 / 別名 | Words to add / Ignored words / Alias | |

## Common

| 繁體中文 | English | Notes |
|---|---|---|
| 搜尋 / 清除 | Search / Clear | |
| 儲存 / 刪除 / 取消 / 關閉 | Save / Delete / Cancel / Close | |
| 還原 | Undo | |
| 再試一次 / 重新載入 | Try again / Reload | |
| 載入中… / 讀取中… | Loading… | |
| 先不用 | Not now | |
| 收起 | Hide | “Show less” at the end of a list |
| 選用 | Optional | |
| 設定 | Settings | |
| 這台裝置 | This device | |
| 同步 | Sync | |
| 離線 | Offline | |
| 剛剛 | Just now | |
| 請稍後再試 | Please try again later | |

## To confirm with the owner

The tables above hold the usage that is most common in the shipped text, or the clearest one where there is no majority. The places below differ from it and were **not** changed. Paths are under `web/src/` unless they start with `mobile/`; `x.messages` means `x.messages.en.ts`.

### One Chinese term, more than one English

| 繁體中文 | In use | Where |
|---|---|---|
| 組 | “Step 3 / 40” (position), “12 steps” (count), “the next notes” (instructions) | `transcribe/practicePanel.messages` `stepOf`, `steps`; `components/practiceLogPage.messages` `cleanSteps`; `transcribe/pianoSongPage.messages` `learnHint` |
| 練法 | “Part”; “What to practise” in the mobile player; “Practice” as a settings tab | `transcribe/practicePanel.messages` `method`; `components/practiceLogPage.messages` `colMethod`; `mobile/src/screens/player.messages` `method`; `transcribe/pianoSettings.messages` `tabs.method` |
| 還原 | “Undo” (one change); “Undo all” (every edit in the piano roll) | `chords/sheetCheck.messages` `undo`; `transcribe/pianoRoll.messages` `undo` |
| 解除移除 | “Takedown lifted” for admins; “Removal lifted” for the user | `admin/messages.en.ts` `noticeKinds`, `liftDone`; `account/messages.en.ts` `noticeTitles.takedown_lifted` |
| 等你彈 | “Play: C E G”; “Your turn” | `transcribe/practicePanel.messages` `toPlay`; `mobile/src/screens/player.messages` `progress` |
| 改指法 | “Change fingering”; “Edit fingering” | `tab/placeEditor.messages` `title`; `transcribe/midiPreview.messages` `editPlaces` |
| 接琴與錄音 | “Connect a piano or record”; “Piano and recording”; “Connect and record” | `transcribe/midiPreviewPage.messages`, `transcribe/pianoLibrary.messages`, `transcribe/pianoSettings.messages`, all `devices` |
| 開始練習 | “Start practising”; “Start” on the chord play-along bar, where the longer one does not fit a phone | `prepare/messages.en.ts` `start`; `chords/chordPlay.messages` `startPractising` |
| 繼續練習 | “Resume”; “Resume practice”; “Continue” on a song card | `transcribe/practicePanel.messages` `resume`; `transcribe/midiPreview.messages` `resumePractice`; `components/songShelf/messages.en.ts` `go.learning` |
| 重新開始 | “Start over”; “Start again” | `transcribe/practicePanel.messages`, `transcribe/midiPreview.messages`, both `restart` |
| C 調 | “Key of C”; “Key: C” in the chord sheet editor | `chords/chordPlay.messages`, `chords/chordEditor.messages`, both `keyOf` |
| 升半音 / 降半音 | “Up / Down a semitone”; “Semitone + / −” in the editor, where the longer one wraps at 360 px | `chords/chordPlay.messages`, `chords/chordEditor.messages`, `semitoneUp`, `semitoneDown` |
| 畫面 | “View” in chord play-along; “Display” in the piano settings | `chords/chordPlay.messages` `viewGroup`; `transcribe/pianoSettings.messages` `tabs.view` |
| 放大 / 縮小 | “Larger / Smaller”; “Zoom in / Zoom out” | `transcribe/midiPreview.messages`, `transcribe/pianoSettings.messages`; `transcribe/pianoRoll.messages`, `transcribe/staffView.messages` |
| 原音 | “Original”; “Original audio” | `transcribe/listenPlayer.messages` `mixOriginal`; `transcribe/midiPreview.messages` `contentOriginal` |
| 螢幕鍵盤 | “Screen keyboard”; “on-screen keyboard” | `transcribe/pianoInputSetup.messages`; `components/practiceLogPage.messages`, `drills/noteDrill.messages` |
| 聽得到 / 麥克風關著 | “We can hear you” / “Microphone is off”; “Hearing you” / “Mic off” on the narrow bar | `prepare/messages.en.ts`; `chords/chordPlay.messages` `micStates` |
| 片段 | “Partial”; “Partial run” | `components/practiceLogPage.messages` `partialRate`, `pointPartial` |
| 恢復預設 | “Restore default” in admin; “Reset to defaults” | `admin/messages.en.ts` `settingReset`; `transcribe/transcribePage.messages` `reset` |

Whole sentences that say the same thing in two wordings:

- The AI correction panels, about ten messages each (“Apply 7 selected” / “Apply 7 ticked”, “Changes suggested by AI” / “… by the AI”): `chords/chordAiPanel.messages` and `transcribe/aiCorrection.messages`.
- The note after a trial run: `trialNote` in `transcribe/pianoSongPage.messages` and `transcribe/practicePanel.messages`.
- “Song not found …”, “Kept in this browser only …”, and the two “Could not pin / delete” messages: `tab/messages.en.ts`, `transcribe/midiPreviewPage.messages`, `transcribe/mySongs.messages`, `chords/chordHub.messages`.
- Loading and failure of the piano sound, the staff and the score: `transcribe/listenPlayer.messages` and `transcribe/midiPreview.messages`.

### Wording to check

- Note values: quarter / eighth / sixteenth, or crotchet / quaver / semiquaver, with the British spelling used elsewhere.
- “Find sheets” (找譜), “Test (rhythm mode)” (考（節奏）), “Worth checking / Tips” (要確認的地方 / 小提醒).
- “Down-up eighths”, “Two to the bar”, “To the end”.
- “Licence stated” (授權明確), and “Sit down and play along” (打開琴，跟著彈) on the home page.
- “Listen to me” (聽我彈) in the terms and the privacy policy: no button has this name, in either language.
