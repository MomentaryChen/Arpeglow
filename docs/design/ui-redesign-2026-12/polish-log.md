# Polish log: first drafts (2026-12-23)

Each direction was built and polished by its own agent. The main session reviewed the main screens as contact sheets.

| Direction | Round | Worst problems | Change |
|---|---|---|---|
| 1 | 1 | Phone piano notes fell through controls; ukulele chord block hit the strum row and lyrics were cut; empty lower third on guitar | Clipped notes, re-stacked block, larger and lower board |
| 1 | 2 | Strum stroke and beat row disagreed; phone TAB showed under two coming notes; small finger numbers | Pick-down sign, almost four beats ahead, larger numbers |
| 1 | 3 | Error without a hash; wrong string lit when listening; lyrics at 3.57:1 | Fixed |
| 2 | 1 | Ukulele chord names ran into lyrics; upside-down flags and jammed 4/4; dead band on guitar | New line grid, corrected engraving, bigger grids |
| 2 | 2 | "Stopped here" used the colour for "next"; TAB 4/4; grids clipped on phone | Bookmark stroke, re-spaced, taller strip |
| 2 | 3 | Red loops missed their target; message covered the keyboard; pale text | Re-centred, moved, darkened. Then one bar per system on phone |
| 3 | 1 | Collapsed entry titles; TAB digits covered two strings; finger dots shrank to 36 px | Fixed class clash, digits break one string, narrower border range |
| 3 | 2 | Hit line ran through text; TAB art bled; drill label had no place | Shortened, clipped, placed |
| 3 | 3 | Phone left hand alone showed no letters; labels collided at 1024 px; far notes covered near ones | Fixed |

## Checks by the main session, after fixing two bugs in core.js

(Negative first beat; the piano hand setting muted guitar and ukulele TAB.)

- Start, play and reach the result, 5 songs x 3 directions: 15/15 at 1440x900; 12/15 at 820x1106.
  The three failures are direction 3 on a portrait tablet: overflow on piano and ukulele, negative SVG sizes on guitar.
- design_lint: no reds. One yellow each, the linked logo file, left on purpose.
- compare: the three are apart (layout correlation 0.32, -0.08, 0.14).
- Look ledger: direction 2's palette is close to an earlier, unrelated project (distance 0.028).
- Direction 2 against Soundslice: palette 0.026 (both mostly white), layout correlation 0.03. Same mechanism, not the same page.

# Prototype (`prototype/`), 2026-12-23

| Round | Worst problems | Change |
|---|---|---|
| 1 | Active strum mark out of place; piano names touched the staff; ukulele verdict on the wash edge | Removed scaling, wider name column, moved the verdict |
| 2 | Home and result broke at 1180 / 820 / 844; phone bar took three rows; next chord grid tiny | New layout from available space, two rows, grid closer |
| 3 | TAB verdict covered "next"; 漏掉 count hidden; 練這裡 on the wrong bar | Moved, wrapped, corrected |
| 4 | Two clefs at the start; up-stroke mark too large; zoom showed two pages | Removed, evened, shorter crossfade |
| 5 | Ukulele syllable 42 % at 820; verdicts on the instrument tint; guitar / ukulele desks close for tritan | 53 %, paper plate, lightness step |

Reported by the builder: page audit 260/260, interaction 33/33, play to result 58/58, lint no reds. The main session reviewed
the shots of play, home, prepare and result, not every file. Headless Chromium only.

Open: dark guitar colour is close to 晚; phone landscape scrolls outside play; tints need CSS relative colour.
