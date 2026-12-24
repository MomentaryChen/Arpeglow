# Design archive

Design documents and clickable prototypes behind the December 2026 redesign, released in v4.0.0. They record why
the interface looks and flows the way it does. They are history, not a specification: where they differ from the code,
the code is right.

| Folder | What it covers | Read | Open in a browser |
|---|---|---|---|
| [`ui-redesign-2026-12/`](ui-redesign-2026-12/) | Look of the whole site for piano, guitar and ukulele | [`spec.md`](ui-redesign-2026-12/spec.md), [`directions.md`](ui-redesign-2026-12/directions.md), [`direction-approved.md`](ui-redesign-2026-12/direction-approved.md), [`prototype-spec.md`](ui-redesign-2026-12/prototype-spec.md) | `prototype/index.html`, `prototype/colors.html` |
| [`piano-practice-flow/`](piano-practice-flow/) | Piano practice as one job per screen | [`spec.md`](piano-practice-flow/spec.md), [`directions.md`](piano-practice-flow/directions.md), [`direction-approved.md`](piano-practice-flow/direction-approved.md) | `design-demos/dir-1.html` |

## Opening the prototypes

Clone the repository and open the HTML files in a browser. There is no build step. GitHub shows only their source.

For the site redesign, add `?theme=light` or `?theme=dark`, and a hash such as `#guitar/play` or `#ukulele/play`.
That prototype loads web fonts from Google Fonts; the product itself does not. Input and results are simulated, and no
microphone is opened. Interface text is in Traditional Chinese, like the product.

## What is not here

Only the approved directions are kept. The documents still mention the directions that were not chosen (`dir-2`, `dir-3`,
and all of the site redesign's `design-demos/`), `implementation-contract.md`, measuring scripts (`*.mjs`), screenshots
(`before/`, `shots/`, `polish/`) and reference images of other products (`refs/`); these are not in the repository.

Music glyph outlines are from Bravura (SIL Open Font License 1.1). The demo songs are in the public domain.
