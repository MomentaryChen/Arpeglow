# Direction approved (2026-12-23)

- Shown: three complete drafts, `design-demos/dir-1.html`, `dir-2.html`, `dir-3.html` (shots in `design-demos/shots/`),
  plus three alternates described in words.
- The user's words: 「用譜就是頁面的結構，練習畫面加大字效果」 (use the structure of "the score is the page", and add the giant type to the practice screen)
- Meaning: structure and look of direction 2; the play screen takes direction 3's mechanism (one giant glyph readable
  from a metre away, and the next one pushing in with the beat).

Later the same day, on colour and header (this replaces the earlier single-palette assumption):
- 「我還是希望每一種樂器應該要有不同的顏色區分…每一種樂器都有白黑兩種主題 試試…要有部分顏色可以區分不同樂器」
  (each instrument should have its own colour, each with a light and a dark theme; part of the colour should tell them apart)
  So: each instrument has its own colour, in a light and a dark theme (six looks). Partial colour, not a full repaint.
- The instrument switcher stays at the top right.

Working version: `prototype/`. The piano flow comes from the separate piano-practice-flow work once the user picks one.

Go-ahead to build (2026-12-23): 「ok 繼續開始」 (ok, go on and start), after the prototype was delivered. Split: `implementation-contract.md`.

Piano practice view (2026-12-23): 「預設五線譜，切換紐放在設定頁面中即可」 (staff by default, the switch can live in settings). Staff by default; staff / waterfall / both is chosen
in the settings dialog only, not on the practice screen.

Intro page (2026-12-23): 「那依照你的建議重新設計處理」 (then redesign it as you suggest), after I suggested redesigning only the introduction page with the new
practice screens, fixing the small leftovers (emoji, rounded legend), and leaving search, find-sheets and legal layouts as they are.

Piano song search (2026-12-23): 「為何找曲子跟練習綁在一起了」 (why is finding songs tied to practice?), then 「好 依照你方式 開agent修正」 (good, fix it your way) to my proposal: give 找曲子 its own page; home keeps the grand staff, 開始練習 and one entry to it; the practice library button links to the new page; old /?q= links redirect.

Transcription page (2026-12-24): 「音檔轉 MIDI 這個，與現在的UI不符合 轉檔案後的情境應該也要分頁處理  不要整個塞在同一個畫面上」
  (audio to MIDI does not match the current UI; what follows a conversion should be on separate pages, not all on one screen).
Steps inside /transcribe: choose audio → result → fix. Practice leaves this page and starts after saving (/midi or /tab).
