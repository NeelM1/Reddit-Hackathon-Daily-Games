# Blend In: mechanics spec

Reference: MECCHA CHAMELEON (Steam app 4704690, lemorion_1224, June 2026), a real-time 3D online hide-and-seek
game where hiders paint a plain white body to match the stage. There was no local build to reverse engineer,
so this spec comes from the Steam page and press/guide coverage (allthings.how x2, notebookcheck, Kotaku,
PC Gamer). Blend In copies the mechanics only. Its name, look, photos and code are its own.

| Reference mechanic (source) | Blend In |
|---|---|
| Hiders spawn as a plain white humanoid (Steam, all guides) | Everyone hides as a ray-traced 3D Snoo (Reddit's base avatar, src/shared/snoo.ts): 5 poses, turn to face any way, lit and toon-outlined. Your own Snoovatar is an option once Reddit approves the image domain |
| Preparation phase, hunters locked out; hunt starts on a whistle (allthings) | 4:00 prep clock (PREP_MS). Auto lock-in at 0, then a whistle card |
| Hide by place + pose + paint (allthings) | Move / Pose / Paint / Finish tabs |
| Pose wheel: starfish, upright, curl, sit, lean (allthings) | Same five poses (`POSES` in src/shared/figure.ts) |
| Eyedropper (Space) samples surface colours (allthings, Steam) | Dropper button, or hold Space. Samples the scene composite (5x5 average) |
| HSV sliders (allthings) | Hue / Saturation / Value sliders |
| Metallic + Roughness values (allthings) | Finish tab: Metallic (spec highlight) and Roughness (grain) |
| Brush size via right-drag; one brush, no fine detail (allthings) | Brush slider 2-48 scene px, `[` `]` keys. Body texture is 320 px |
| Save palette as a "Theme" per map (allthings) | 10-slot theme per scene, saved in the browser |
| Zoom (Alt+right-drag), camera look (allthings) | Pinch / wheel zoom up to 6x, drag to pan |
| Seekers use a shotgun, left click (allthings) | Tap to fire: 9-pellet spread (15 px), 650 ms pump |
| Separate seeker team (Steam) | No seeker role (user's call, 2026-11-27): after hiding you're dealt 3 other hides, Blotch-style, 60 s and one go each, then "three more" |
| Movement after the whistle gives you away (allthings) | A locked-in hide can't move |
| v1.2 ranking-based scoring (allthings) | Top 3 of the day = hides found least (escape share, ties to slower finds) |

Not in the reference, added for Reddit's async, daily format: one shared photo per day (64 CC0 Poly Haven
scenes), one hide per Redditor per scene, ballots dealt from the least-seen hides, a top-3 board, reports, and a "find me" comment.


Unknown in every source, so chosen here: prep and hunt durations, pellet spread, pump time, round size.

## Scoring
- Hiddenness = (attempts - finds + 1) / (attempts + 2) + 0.001 x average share of the minute a find took.
- The server re-checks every pellet against the same body geometry the client draws (`shotHits`).
