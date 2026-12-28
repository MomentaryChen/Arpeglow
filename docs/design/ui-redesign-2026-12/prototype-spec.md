# Prototype spec: the score is the page, with a big play screen

Base: direction 2 (copied into `prototype/`). Home, entry, prepare and result keep its structure. Everything in
`spec.md` still holds.

## Play screen: the page zooms into the bar you are on

Two parts, no page scroll: the BIG STAGE (about 60-70 % of the height above the control bar) and, under it, the SCORE LINE,
the current system of the real score with playhead and pencil marks, so the player always knows where in the page they are.
A 大字 / 整頁譜 switch in the control bar goes to direction 2's full score and back at the same beat; remembered per
instrument. 大字 is the default.

Now and next, in this look's own language (do NOT import direction 3's green, yellow or typefaces):
- Now sits on paper. Next sits on a pale blue wash, because blue pencil already means "next". The edge between them is a
  blue pencil line. As the beats pass the wash grows, so time is area; at the change it completes, the new glyph takes the page
  and the wash starts again. Calm: no full-screen flash between light and dark. Reduced motion: the edge steps on each beat.
- Guitar chords: now | next side by side, edge moves left. Giant chord letter with a large six-string grid, strum and beat
  marks big, beats until the change big.
- Ukulele: the sung syllables are the giant glyph (songbook serif), four-string grid and chord name docked at the side, wash
  rises from the bottom with the next syllables. For singing. A different skeleton from guitar.
- Piano: grand staff of the current bar greatly enlarged IS the big stage, notes to press now filled heavy, with giant note
  names for left and right hand beside or over their staff and finger numbers; next bar on the wash. Slim keyboard kept.
- TAB (guitar 6, ukulele 4 lines): the lines run edge to edge, giant fret numbers move to the hit line, finger number
  beside each, wash marks the next bar.
- Glyph height: at least 50 % of the stage's viewport height on desktop and tablet for letters and syllables, 40 % on phone.

Live verdict (simulated, labelled 原型示意資料 once): the word 準 / 早 / 晚 / 漏掉 large near the glyph for about 0.8 s, with
the site's verdict colours (on time green, early blue, late amber, missed red) and a shape. Same words and colours on the
result page. In pencil, a red LOOP only ever means 「練這裡」; blue only ever means next or a bookmark, so 早 needs a clearly
different blue or a shape that cannot be mistaken for "next".

## Instrument colour (user request, 2026-12-23)

Every instrument has its own colour, in light and in dark: six looks, one family. The hues continue the ones users know:

| | Hue | Light: starting point | Dark: starting point |
|---|---|---|---|
| Piano | violet-indigo | #4B36A8 | #A99BFF |
| Guitar | saddle amber-brown | #8A4B12 | #E9A95C |
| Ukulele | hibiscus magenta | #9C2A78 | #F2A0D2 |

Tune the values by eye; keep them clearly three different colours, also side by side and for colour-blind viewers
(the label and layout always differ too).

- Colour goes on: the desk around the paper (tinted, clearly visible in the first second), the control bar, the main button, the
  selected item in the instrument switcher, the current-bar marker and playhead.
- Colour does NOT go on: paper, notes, letters, lyrics (they stay ink / light ink), pencils, verdicts, the "next" wash and
  edge (blue in all three). Meaning colours are the same for every instrument.
- Amber-brown must not read as the verdict 晚, magenta not as 漏掉: verdicts always carry word and shape, and never sit
  directly on an instrument-coloured field without a paper plate.
- One set of CSS variables per instrument x theme, so adding an instrument means adding one hue.
- The switcher shows each instrument's own colour as a small swatch or fill, so colour is learned there.
- Also make `prototype/colors.html`: the same play screen and home for 3 instruments x light / dark in one view
  (real pages in iframes or shots), for the user to compare.

## Themes and sizes

- Light and dark, switch in the header and following the system. Dark is the same score at night: deep ink-blue
  paper, light ink, pencils lightened; not black with glow. Contrast >= 4.5:1 in both, SVG score text included.
- 1440x900, 1180x746 (tablet as a music stand), 820x1106, 375x812. Also must not break at 844x390.
- Targets >= 44 px in every size.

## Changes on develop since the drafts (89e573d to c15c43a, checked 2026-12-23)

Only piano is affected; guitar and ukulele screens did not change.

- Prepare, MIDI piano: ask 「這台琴自己會出聲嗎？」 next to the key press that confirms the piano. Two answers: 會（數位鋼琴），電腦不發聲 /
  不會，用電腦的鋼琴音色發聲. Answering is optional; default is computer sound on. A 「電腦發聲」 switch is also in the play
  screen's settings.
- The gap between treble and bass staves is 20 staff units (two spaces) wider, leaving room for finger digits.
- Hands follow the file's tracks; colours and note names per hand must follow the hand, never middle C.
- Ode to Joy is C major: no key signature, no accidentals. The prototype must match.
- Wait mode now eases into and out of a stop: the wash edge and playhead should slow down and wait, not freeze and jump.
