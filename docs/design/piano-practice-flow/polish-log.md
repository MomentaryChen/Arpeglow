# Polish log

`polish.py` and `design_lint.py` need a browser for Python Playwright that is not installed here, so shots come from
`shots.mjs` (4 viewports, 68 images a round) and were looked at by eye. `shots.mjs` also flags targets under 44 px,
clipped buttons, sideways scroll and console errors. `flow-check.mjs` walks each direction by touch.

## Round 1
1. All: eighth notes touched the next note. Spacing now gives short notes more room.
2. Direction 1 result named bars 7-8 but drew bars 1-4. Now draws the two weak bars.
3. Direction 2: hint covered the score, target rings missing (class clash), settings ran off the right edge.
4. Direction 3: text lay directly on staff lines; message and button disagreed. Now a solid card with matching copy.

## Round 2
1. Direction 2: settings position was measured mid-animation. Now pinned to the right edge.
2. Direction 2: `#list` hash focused the list and drew an outline. Hash renamed.
3. Direction 1, phone: descriptions squeezed the two big buttons. Hidden at that height.

Round 3: checks clean at all four sizes.
## After the advisor review
1. Back after a finished run landed on a dead stage. The result now replaces the stage in history, and a finished run restarts safely.
2. The microphone looked open before Start. The copy now says it opens on Start.
3. The page mixed numbers from two states. All now describe the state right after pressing 學.

Kept as is: directions 1 and 2 borrow only the flow from Simply Piano and flowkey; layouts and look do not resemble them.
