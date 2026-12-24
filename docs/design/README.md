# Design archive

Design documents and clickable prototypes behind the December 2026 redesign, released in v4.0.0, and the song
chooser that followed it. They record why
the interface looks and flows the way it does. They are history, not a specification: where they differ from the code,
the code is right.

| Folder | What it covers | Read | Open in a browser |
|---|---|---|---|
| [`ui-redesign-2026-12/`](ui-redesign-2026-12/) | Look of the whole site for piano, guitar and ukulele | [`spec.md`](ui-redesign-2026-12/spec.md), [`directions.md`](ui-redesign-2026-12/directions.md), [`direction-approved.md`](ui-redesign-2026-12/direction-approved.md), [`prototype-spec.md`](ui-redesign-2026-12/prototype-spec.md) | `prototype/index.html`, `prototype/colors.html` |
| [`piano-practice-flow/`](piano-practice-flow/) | Piano practice as one job per screen | [`spec.md`](piano-practice-flow/spec.md), [`directions.md`](piano-practice-flow/directions.md), [`direction-approved.md`](piano-practice-flow/direction-approved.md) | `design-demos/dir-1.html` |
| [`song-cards-2026-12/`](song-cards-2026-12/) | Choosing a song: 「接著練」 (carry on) and 「全部」 (all) on `/midi` and `/chords` | [`spec.md`](song-cards-2026-12/spec.md), [`directions.md`](song-cards-2026-12/directions.md), [`direction-approved.md`](song-cards-2026-12/direction-approved.md) | `design-demos/dir-2.html` (add `?inst=piano`, `guitar` or `ukulele`, `&theme=dark`, `&empty=1`, `&n=2`) |

## Opening the prototypes

Clone the repository and open the HTML files in a browser. There is no build step. GitHub shows only their source.

For the site redesign, add `?theme=light` or `?theme=dark`, and a hash such as `#guitar/play` or `#ukulele/play`.
That prototype loads web fonts from Google Fonts; the product itself does not. Input and results are simulated, and no
microphone is opened. Interface text is in Traditional Chinese, like the product.

## What is not here

Only the approved directions are kept. The documents still mention the directions that were not chosen (`dir-2` and `dir-3` of piano
practice, `dir-1` and `dir-3` of the song cards, and all of the site redesign's `design-demos/`), `implementation-contract.md`, measuring scripts (`*.mjs`), screenshots
(`before/`, `shots/`, `polish/`) and reference images of other products (`refs/`); these are not in the repository.

Music glyph outlines are from Bravura (SIL Open Font License 1.1). The demo songs are in the public domain.
