# Credits

Downshift's code is original, including the procedural paintable cars, the 12 biomes and the 73 procedural props. These open-source assets ship with it:

| Asset | Files | Author / source | License |
|---|---|---|---|
| Engine, tire skid, crash | `public/sounds/{engine,tire-brake,crash}.mp3` | [pmndrs/racing-game](https://github.com/pmndrs/racing-game) (project is MIT; assets are CC0) | CC0 1.0 |
| UI sounds | `public/sounds/{ui-click,checkpoint,finish,new-pb,invalid,toggle}.mp3` | [Kenney Interface Sounds](https://kenney.nl/assets/interface-sounds) (converted OGG → MP3 with ffmpeg) | CC0 1.0 |
| Chakra Petch font | bundled via `@fontsource/chakra-petch` | Cadson Demak | SIL OFL 1.1 |
| JetBrains Mono font | bundled via `@fontsource/jetbrains-mono` | JetBrains | SIL OFL 1.1 |
| UI icons | `lucide-react` | Lucide contributors | ISC |
| Terrain noise | `simplex-noise` | Jonas Wagner | MIT |

Libraries: three.js (MIT), @react-three/fiber (MIT), React (MIT), Hono (MIT), Tailwind CSS (MIT), Devvit (BSD-3-Clause).

Design references (no assets or code taken): Swervle (control scheme, start-screen legend, paint-on-the-car garage), PolyTrack (run progress bar, checkpoint counter), Trackmania (checkpoint split deltas, PB ghost).
