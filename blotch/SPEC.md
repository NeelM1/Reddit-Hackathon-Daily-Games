# Blotch: mechanic spec

Taken from squigdle.com's shipped bundle (read 2026-11-26). Runs as a Reddit Devvit Web app; all state is in the app's Redis.
Blotch copies the mechanics and numbers. The name, logo, colours, font, copy and squiggle
generators are Blotch's own.

## Board and day
| Thing | Squigdle (observed) | Blotch |
|---|---|---|
| Board | 1000 × 1000 units, canvas scaled to its CSS width × min(dpr, 2) | same |
| Day rollover | 04:00 UTC, day #1 = launch date | same rollover, #1 = 2026-11-26 |
| Squiggles per day | 3, the same for everyone, seeded by day number | same |
| Squiggle size | Normalised so the longest side is 190–290 units | same |
| Generators | Smoothed random walk (Catmull-Rom, 14 steps per span), cycloid coil, sharp zigzag, shuffled per day | Blotch's own three: drift wave, spring coil, lightning zigzag |
| Start positions | Three fixed spots, random tilt ±0.4 rad | same idea, own spots |

## Arrange
- Drag a squiggle to move it, kept 12 units inside the edge.
- A selected squiggle gets a dashed ring at radius + 16 and a rotate knob (radius 24) at radius + 48 above its centre.
- Rotation snaps to 15° notches (π/12).
- Shuffle scatters them to random non-overlapping spots.

## Draw
- Ink: 6100 units. A stroke costs its length, minimum 10 (a dot).
- Stroke width 12, squiggle width 10; ink is drawn under the squiggles.
- Strokes are smoothed with quadratic curves through midpoints.
- No undo. Start over wipes the ink, refunds it and goes back to Arrange.
- A stroke that hits empty ink is cut at the exact point the ink runs out.

## Name, vote, rank
- Title up to 40 characters ("Untitled" if blank). One entry per day; redraws after that go to a local sketchbook.
- After submitting: 3 rounds of "Tap your favourite" from three random drawings of today (not yours, not seen before). Voting can carry on after that.
- Drawings with 3+ reports drop out of voting.
- Ranking: picks ÷ times shown on a ballot, smoothed `(wins + 1) / (shown + 3)`; points = round(score × 1000).
- Results for a day appear on your next visit after rollover; Yesterday's Top 10 is shown.
- Cards replay the drawing as a timelapse over 3.5 s.
