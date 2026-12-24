# Directions

The look is fixed by the approved v4.0.0 language, so the six candidates are six ways to organise two rows of cards
inside it. Colour and type are the product's; the difference is in the skeleton and in what a card shows.

No reference below was captured as a screenshot (the Python Playwright the capture script needs is not installed).
Where a real product is named, only a mechanism known from use is borrowed, and the card says "not looked at".

## 1. Best designer: Sugiura Kōhei (杉浦康平), dense index on the book's edge

- **Borrowed:** a thumb index. Everything is on one long strip in group order; tabs on the edge jump to a group
  instead of hiding the others.
- **Not borrowed, grown here:** his cosmology diagrams and colour. Tabs are paper index tabs in the instrument colour.
- **Hero:** large serif titles and the index tabs. No notation on the cards.
- **Skeleton:** top row is one large sheet with the queue peeking behind it. Bottom row is one strip with dividers
  (還沒練 | 練習中 | 熟了); index tabs above it scroll the strip. A second set of tabs switches what the strip is
  divided by (how well known / source / kind).
- **Boldness:** nothing is ever filtered away.
- **Form from content:** a learner's library is a folder of loose sheets with dividers.

## 2. Best designer: Irma Boom, the book as an object

- **Borrowed:** the edge of the block carries the information. Songs stand upright as spines; the one in focus opens.
- **Hero:** vertical titles on spines.
- **Skeleton:** two shelves of spines; focus opens a spine into a sheet.
- **Boldness:** vertical Chinese titles.
- **Why not chosen:** spines are narrow targets for someone holding a guitar, and it turns the page into a prop.

## 3. Reference: a reading app's "reading now" shelf (not looked at)

- **Borrowed:** the first item is larger and carries progress; the rest are the same size and peek in.
- **Used in:** direction A's top row.

## 4. Reference: a thematic catalogue / sheet-music library (not looked at)

- **Borrowed:** the incipit. A piece is recognised by its opening bars, the way catalogues of works list them.
- **Not borrowed:** any app's chrome. Engraving follows the product's own staff, TAB and chord-sheet drawing.
- **Hero:** the opening bars drawn from the song's own notes: grand staff for piano, TAB or a line of bars with chords
  for guitar, the first lyric line with chords above it for ukulele.
- **Skeleton:** two plain rows of sheets. Top row large sheets, the first one largest with "carry on from bar 17".
  Bottom row smaller sheets. Group controls are chips that filter the bottom row.
- **Boldness:** the card is mostly music, the title is small.
- **Form from content:** 「譜就是頁面」 taken literally: every card is the first line of that song's sheet.

## 5. Roulette, web no. 8: cinematic sound visualisation

- **Borrowed:** one data strip running the full width is the picture. Here: section mastery, one block per section.
- **Not borrowed:** black background, gradients, waveforms.
- **Hero:** each song's mastery strip (sections from never played to known), with the weakest section marked in red
  pencil, the one meaning red has in this product.
- **Skeleton:** top row are wide tickets: title, strip, and a button that opens the weakest section. Bottom row are
  compact cards ordered from least to best known, with a three-part control (還沒練 / 練習中 / 熟了) and a second
  one for source.
- **Boldness:** songs are ordered by what needs work, not by date.
- **Form from content:** the product already measures mastery per section; this shows it where the choice is made.

## 6. Roulette, East Asian no. 4: Shanghai Moderne calendar poster

- **Borrowed:** the poster carries a calendar. A card would carry the last seven days of practice as dots.
- **Why not chosen:** practice days belong to the daily-goal feature being built on `/practice`; kept as an option
  for the top row of whichever direction is chosen.

## Chosen for full demos

| File | From | One line |
|---|---|---|
| `dir-1.html` | 4 + 3 | 「譜頭」: every card is the opening bars of the song |
| `dir-2.html` | 1 | 「索引」: one strip with dividers and index tabs, big titles, nothing hidden |
| `dir-3.html` | 5 | 「熟練度」: cards show section mastery and open at the weak spot |

Spare: 2 (spines), 6 (seven-day dots).
