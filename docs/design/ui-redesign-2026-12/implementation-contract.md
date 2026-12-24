# Implementation contract (round 1, 2026-12-23)

Three groups work at the same time, one worktree, branch and PR to `develop` each. All start from the same commit on
`feat/score-theme`, which adds `web/src/scoreTokens.css` (`--sc-*` tokens, six palettes).

| Group | Branch | Owns (only this group edits these) |
|---|---|---|
| A Theme and shell | `feat/score-theme` | `scoreTokens.css`, `styles.css`, `App.tsx`, `main.tsx`, `theme.ts`, `index.html`, `instrumentPalette.ts` and test, `accentTokens.test.ts`, `components/*` (except as listed below), `chords/ChordHubPage.tsx`, `chords/chordLibrary.css`, `prepare/*`, `tuner/*` |
| B Chord play | `feat/score-chord-stage` | `chords/ChordPlayPage.tsx`, `chords/chordPlay.css`, `chords/ListenPanel.tsx`, `chords/PracticeHistory.tsx`, `chords/practiceListen.ts`, new files in `chords/`, `components/ChordDiagram.tsx`, `components/chordDiagram.css`, `components/Legal.tsx` |
| C TAB practice | `feat/score-tab-stage` | `tab/*`, `transcribe/TabLane.tsx`, `transcribe/tabLaneGame.ts` |

Nobody in these groups edits anything else under `web/src/transcribe/`: the piano practice flow is being rebuilt in
`feat/piano-practice-stage` by another session (`MidiPreview`, `PracticePanel`, `StaffView`, `MidiPreviewPage`...).
If a group needs a change in a file it does not own, it does not make it; it reports the exact change it wants.

## Look

Reference (read only), in this folder:
`direction-approved.md` (the user's words), `prototype-spec.md`, `prototype/` (open `index.html` from file://, screens
`#guitar/play`, `#ukulele/play`, `#guitar/play/ode`, `?theme=light|dark`), `prototype/shots/{light,dark}/`.

- Use only `--sc-*` tokens. No hex values, no `oklch(from ...)`, no `color-mix` without a plain fallback.
- Sheets of paper on an instrument-coloured desk; square corners, soft shadow; the control bar and main button carry the
  instrument colour. Paper, notes, letters and lyrics stay ink.
- Verdicts 準 / 早 / 晚 / 漏掉 always have word and shape, and never sit on an instrument-coloured field without a paper plate.
  Red pencil only means 「練這裡」. Blue only means next or a bookmark.
- Body text >= 14 px, labels >= 12 px, targets >= 44 px, contrast >= 4.5:1, `prefers-reduced-motion` respected.
- Fonts: no Google Fonts and no other third-party request. Serif stack for titles and lyrics:
  `'STIX Two Text', 'Noto Serif TC', 'Source Han Serif TC', 'Songti TC', Georgia, 'Microsoft JhengHei', serif`;
  everything else keeps the site's system stack. No new font files this round.
- No emoji as icons in the screens you touch; inline SVG.
- UI text in Traditional Chinese.

## Prototype parts that have no real data: do not fake them

- Lyrics are timed per chord, not per character. The ukulele stage shows the current chord's lyric piece as the giant glyph.
  No per-character highlight. A chord without lyrics shows a giant chord name in the ukulele layout.
- No resume point is stored, so no 「上次彈到這裡」.
- Stored practice records have no per-bar verdicts. Verdicts of the run that just ended may be kept in memory for the result.

## Behaviour that must not change

URLs; practice logic, audio and mic timing; the mic opens only after the user presses a button; the prepare card rules;
practice records and sync; the admin pages' fixed dark look; existing `data-testid`s and accessible names where possible.
A new localStorage setting must be added to the privacy policy (`Legal.tsx`, owned by B; C reports its text to add).

## Agreed with the piano session (2026-12-23)

- Practice screens are a fixed layer: `inset: 0`, `z-index: 200`, background `--sc-paper`, page scroll locked and restored.
  Header and its menus stay at `z-index` 10 or lower. Dialogs inside the layer use native `<dialog>` `showModal()`.
- Loop ranges: `--sc-hl` with an `--sc-inst` edge. Token names are frozen; only additions.
- `MidiPreview` keeps class names, DOM and test ids when `stringStage` is set. Changes group C wants there come after piano's PR.
- No shared dialog or result component this round; align the style, merge later. New privacy text goes through group B.
- Proposed order: `feat/score-theme` first, then piano merges develop and opens its PR. The user decides every merge.
