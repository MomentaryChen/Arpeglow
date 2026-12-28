# UI redesign: shared spec for the three directions

Arpeglow is a browser practice tool for piano, guitar and ukulele. Users: self-taught beginners and
hobbyists in Taiwan, with an instrument in their hands and the screen 0.5-1.5 m away. UI text is
Traditional Chinese (Taiwan). Mood: focused, encouraging, made by people who play.

This file says WHAT to show. How it looks is each direction card's job (`directions.md`).

## Problems in the current UI (measured on develop 89e573d, dark theme, headless Chromium)

- Play button is far down: y = 814 (piano), 1266 (chord play), 1274 (TAB) at 1440x900;
  1316-1437 at 390x844. The stage itself starts at y = 940-1010 for TAB / piano.
- 52-76 % of the characters on practice pages are under 14 px; 9-14 different font sizes a page.
- TAB page: 56 controls, 43 under 44 px high. Piano page: 62 controls besides the 88 keys.
- The three instruments share one skeleton (centred title, two buttons, emoji cards). Guitar and
  ukulele chord play are the same page in amber or pink.
- 3-9 emoji per page used as icons.

## Format (identical for all three)

- One HTML file per direction, `design-demos/dir-N.html`, loading `core.js` (no build step).
- Instrument switcher: piano / guitar / ukulele. Each instrument has its OWN layout.
- Screens via hash `#<instrument>/<screen>[/<song>][@beat]`: `home`, `entry`, `play`, `result`,
  and `prepare` as an overlay on `play`. `@beat` freezes the clock, for screenshots.
- Works at 1440x900 and 375x812, no horizontal page scroll.
- Each direction shows its primary theme only; the second theme follows once one is chosen.

## Locked by v3.10 (do not redesign the flow)

- Nav. Guitar and ukulele: 練習 找譜 調音器 紀錄 介紹. Piano: 練習 找曲子 練習紀錄 音檔轉 MIDI 介紹.
- Guitar entry: chord play and TAB fingerstyle have equal weight. Ukulele entry: chord play is the main
  thing, TAB is small. Piano entry: pick a song, then 學（等待） or 考（節奏） as two big choices,
  hands (雙手 / 右手 / 左手), speed.
- Prepare, shown before the first play, then collapsed to one status line that reopens it:
  - guitar: 木吉他 / 電吉他, explain mic, 開啟麥克風, play string 6, or 只看不判定
  - ukulele: string 4 高音 G / 低音 G first, tuning reminder EVERY session, mic, or 只看不判定
  - piano: MIDI 琴 / 麥克風 / 螢幕與電腦鍵盤 (labelled 試彈，不計分)
- Mic copy: 「我們要聽得到你彈的聲音。聲音只在這台裝置上即時分析，不錄音、不上傳。」
- The mic is never opened without a button press. The prototype never calls getUserMedia; it simulates it.
- Results: 準 / 早 / 晚 counts, what to practise next, 再練一次, 放慢再練. Piano: section mastery.

### Piano flow is being redesigned separately (note added 2026-12-23)

Branch worktree `yt2-midi--design-piano-practice-flow`, `design/piano-practice-flow/`: picking a song moves to a
full-screen practice stage and settings move to a dialog. The user has not picked a flow yet. So the piano lines
above are provisional: these directions decide the LOOK only, and the piano screens get re-laid on the chosen flow.
Guitar and ukulele stay locked. Whatever is chosen here must also hold at 1180x746 and 820x1106 (tablet as a
music stand); the first drafts are not built for those sizes.

## What each play screen must show, first screen, no scrolling, at both widths

- Always: play / pause, tempo, position in the song, input status, exit.
- Piano (Ode to Joy): what to press now in each hand, what comes next, a keyboard.
- Guitar chords (Twinkle): current chord with fingering, next chord and beats until it, strum, beat.
- Guitar TAB (Ode to Joy): six-string lane with fret and finger numbers, hit position.
- Ukulele (Twinkle): lyrics being sung first, big 4-string fingering, strum row. For singing along.

## Side-by-side check (blocking)

Guitar and ukulele screens in one direction must differ in skeleton, not only in colour or labels.

## Rules

Body >= 14 px (16 on phone), labels >= 12 px, targets >= 44 px, contrast >= 4.5:1. No emoji icons, no
trailing arrows on buttons, no small caps label above headings, no "A · B · C" runs, no one-word colour change in
titles, no 01/02/03. No invented users, ratings or statistics; simulated results carry the
line 「原型示意資料」. Respect prefers-reduced-motion. Zero console errors.
