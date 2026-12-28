# Piano practice flow: shared spec

User request (2026-12-23): the whole piano practice flow sits on one page. It is unfriendly on tablets in the browser;
picking a song should move to a full practice screen, as in Simply Piano; settings should open in a dialog instead of
living on the page; practice cannot be done in one go.
User answers: support both iPad and Android tablets; the tablet is a music stand, the user plays a real piano.

## Measured on develop 89e573d (before/, measure*.mjs)

- iPad landscape (1180x746): the page is 1709 px tall, 2.3 screens. 71 controls, 67 of them under 44 px high.
- After pressing 學 the page does not move. The stage starts at y = 926, below the 746 px viewport: nothing to play is visible.
- A focus layout already exists, but only 滿版 or 專注練習 opens it. 學／考 never do (`focus = focusReady && full && focusPref`).
- When a run finishes, `focusReady` turns false and the player drops out of the focus layout into the full control panel;
  the result card is cut off at the bottom.
- The settings drawer holds the page's 35 controls, moved over unsorted.

## Format

One HTML file per direction. Primary viewports 1180x746 and 820x1106; must also hold at 844x340 and 1440x900.
Same songs, same stage drawing (`core.js`), same light theme. Directions differ in flow skeleton only.

## Every direction must

- Fit each screen in one viewport while practising: no page scroll from start to result.
- Show what to press now, what comes next, position, pause and exit. Keyboard is a thin guide strip (music stand).
- Keep targets >= 44 px, body >= 14 px, labels >= 12 px.
- Say honestly what the device can do: iPad = microphone, 學 only; Android = MIDI, 學 and 考.
- Never leave practice because a run ended.
- Back button returns to the previous step, not off the site.

## Where each control goes (same table for all directions)

| Control today | New place |
|---|---|
| 手, 速度, 學／考 | Before start; also reachable while paused |
| 播放／暫停, 進度 | Always on the stage |
| 循環 A／B | On the score or in the pause menu |
| 節拍器, 預備拍, 音量, 伴奏 | Settings: 聲音 |
| 五線譜／瀑布, 音名, 指法, 瀑布速度, 簡潔特效, 畫面大小 | Settings: 畫面 |
| 自動加速, 移調, 判定寬嚴 | Settings: 練法 |
| 輸入, 延遲校準 | Settings: 琴與麥克風, plus a one-line status before start |
| 全譜, 卷簾 | Outside practice, on the song |
| 開 MIDI 檔, 錄音, 匯出／匯入備份, 釘選, 刪除 | Library only |
| Introductory text, privacy pill, credits | Out of the flow; one line in the library |

## Code limits

- The switch into practice happens inside the tap (audio unlock, microphone). `MidiPreviewPage` stays mounted:
  practice is a state plus a history entry, not a new route. `/midi` keeps its URL.
- The demo song and a file just opened have no `songKey`, so the URL alone cannot restore practice.
- Specs to update: `piano-practice-focus`, `piano-mobile`, `layout-overflow`. A new storage key means updating `Legal.tsx`.
