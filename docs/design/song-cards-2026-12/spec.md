# Song cards: choosing a song by swiping two rows of cards

Shared input for the three directions. It says what the screen must do, not what it looks like.

## What it is

The place where a learner picks what to practise: the piano library (`/midi`, first screen) and the guitar / ukulele
practice page (`/chords`). Today these are a "continue" banner plus a vertical grid (piano) or a "recently practised"
list plus "my chord sheets" (guitar, ukulele). The owner wants **two rows of cards that are swiped left and right**.

Decisions already made by the owner (2026-12-24):

- Two rows of cards, each scrolled sideways on its own.
- Songs are sorted into groups **automatically**. The learner never files or tags anything. The existing pin stays.
- All three instruments are designed together, but each gets its own content; guitar and ukulele are not the piano
  layout with another label.
- While practising, changing songs keeps the existing pop-up menu (`SongPicker`). That menu is out of scope.

## Who and where

One learner with a small library (about 5 to 30 songs; the hard cap is 200). Piano: usually a laptop or tablet on the
music stand of a digital piano, mouse or touch, hands often on the keys. Guitar and ukulele: a phone or tablet propped
up, instrument in hand, so one hand at most and large targets.

## What the screen must do

1. **Top row, 「接著練」 (carry on):** the song practised last, other recent ones, and the next lesson of the starter
   course. The first card is the obvious thing to press; pressing a card opens that song.
2. **Bottom row, 「全部」 (everything):** every song, pinned ones first.
3. **Automatic groups**, shown as controls above or inside the bottom row:
   - source: 檔案 (file), 錄音 (recording), 轉譜 (transcription), 課程 (lesson)
   - how well it is known: 還沒練 (not yet), 練習中 (learning), 熟了 (known)
   - guitar and ukulele also: 和弦 (chords), TAB
4. **Each card says** the title, what kind of thing it is, how well it is known, and when it was last practised. A card
   in the top row also says where to carry on (bar, section, or "next lesson").
5. **Per card:** pin / unpin. Delete exists today and must stay reachable, but not as the loudest thing on the card.
6. **Page actions stay:** piano 開 MIDI 檔, 接琴與錄音, 找曲子; guitar and ukulele 貼上和弦譜, 開 TAB 檔, 找譜.
7. **Mouse and keyboard:** a row can be moved without a touch screen: previous / next buttons, arrow keys when a
   card has focus, and Tab reaches every card. Rows snap to cards. A row that fits needs no buttons.
8. **Small and empty libraries:** with 0 songs the page offers the demo and the first lesson instead of two empty
   rows; with 1 to 3 songs the rows must not look broken.
9. **Phone, portrait (375 wide):** both rows still swipe; the next card peeks in so it is clear there is more.

## Per instrument

- **Piano:** songs are MIDI: files, the learner's recordings, transcriptions, course lessons.
- **Guitar:** chord sheets and TAB are equals.
- **Ukulele:** chord sheets for singing come first (lyrics with chords above them); TAB is the smaller part. String 4
  may be high or low G.

## Look

The approved language of v4.0.0, 「譜就是頁面」: sheets of paper on a desk in the instrument's colour, square corners,
serif titles, ink and two pencils (blue = next, red = practise here). Colours come only from
`design-demos/shared/tokens.css` (the product's own tokens). Verdict colours always come with a word. Light and dark
themes. Body text at least 14 px (16 px on a phone), targets at least 44 px.

## Format (the same for all three, so they can be compared)

- One HTML file per direction, `design-demos/dir-N.html`, loading `shared/tokens.css` and `shared/data.js`.
- A small switcher for instrument (鋼琴 / 吉他 / 烏克麗麗) and theme (light / dark), also settable with
  `?inst=guitar&theme=dark`, and `?empty=1` for the empty library.
- Works at 1440 × 900 and 375 × 812. Rows really scroll, buttons and arrow keys work, group controls work, pin toggles.
- Content is `shared/data.js`, the same in all three. Interface text in Traditional Chinese.

## Not in scope

The pop-up menu during practice, the song page, practice itself, the starter course's own page, manual tags, profiles
for several players.
