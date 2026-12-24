# Design archive

Design documents and clickable prototypes behind the December 2026 redesign, released in v4.0.0. They record why
the interface looks and flows the way it does. They are history, not a specification: where they differ from the code,
the code is right.

| Folder | What it covers | Start with |
|---|---|---|
| [`ui-redesign-2026-12/`](ui-redesign-2026-12/) | Look of the whole site for piano, guitar and ukulele | `spec.md`, `directions.md`, `direction-approved.md`, then `prototype/index.html` |
| [`piano-practice-flow/`](piano-practice-flow/) | Piano practice as one job per screen | `spec.md`, `directions.md`, `direction-approved.md`, then `design-demos/index.html` |

## Opening the prototypes

Clone the repository and open the HTML files in a browser. There is no build step. GitHub shows only their source.

- `ui-redesign-2026-12/prototype/index.html`: the approved direction. Add `?theme=light` or `?theme=dark`, and a hash such
  as `#guitar/play` or `#ukulele/play`. `colors.html` shows the instrument colours side by side.
- `design-demos/index.html` in each folder: the three directions that were compared.

The site redesign prototypes load web fonts from Google Fonts; the product itself does not. Input and results are simulated,
and no microphone is opened. Interface text is in Traditional Chinese, like the product.

## What is not here

The documents mention screenshots (`before/`, `shots/`, `polish/`) and reference images of other products (`refs/`).
Those were left out: the screenshots for size, the reference images because they belong to their owners. The `.mjs` and
`.py` files are the original measuring scripts, kept for reference; their paths assume the old folder layout.

Music glyph outlines are from Bravura (SIL Open Font License 1.1). The demo songs are in the public domain.
