---
name: Reddactle
description: A dark subreddit deduction game built around reading a redacted thread.
colors:
  graphite-canvas: "#121213"
  graphite-panel: "#1a1a1b"
  raised-control: "#232326"
  inset-field: "#161618"
  divider: "#323237"
  text: "#f3f1f5"
  muted-text: "#acabb4"
  redaction: "#a7adb7"
  redaction-ink: "#24252c"
  probe-purple: "#7c3aed"
  lavender: "#cfb8ff"
  match-lavender: "#c9a7ff"
  solve-orange: "#f97316"
  warm-orange: "#ffad72"
  win-green: "#8bdeb3"
  active-yellow: "#fbd681"
typography:
  display:
    fontFamily: '"Archivo Variable", system-ui, sans-serif'
    fontSize: "clamp(28px, 4.4vw, 48px)"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-.04em"
  headline:
    fontFamily: '"Archivo Variable", system-ui, sans-serif'
    fontSize: "clamp(20px, 2.4vw, 31px)"
    fontWeight: 650
    lineHeight: 1.45
    letterSpacing: "-.025em"
  title:
    fontFamily: '"Archivo Variable", system-ui, sans-serif'
    fontSize: "15px"
    fontWeight: 650
    lineHeight: 1.2
  body:
    fontFamily: '"IBM Plex Mono", ui-monospace, monospace'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.93
  label:
    fontFamily: '"Instrument Sans Variable", system-ui, sans-serif'
    fontSize: "11px"
    lineHeight: 1.5
rounded:
  mask: "3px"
  chip: "4px"
  control: "7px"
  group: "8px"
  panel: "14px"
spacing:
  inline-gap: "8px"
  tight-stack: "12px"
  control-inset: "19px"
  board-gutter: "24px"
components:
  button-probe:
    backgroundColor: "{colors.probe-purple}"
    textColor: "white"
    rounded: "{rounded.control}"
    padding: "7px 10px"
  button-solve:
    backgroundColor: "{colors.solve-orange}"
    textColor: "#1c0c01"
    rounded: "{rounded.control}"
    padding: "7px 10px"
  button-utility:
    backgroundColor: "{colors.raised-control}"
    textColor: "#dedbe4"
    rounded: "{rounded.control}"
    padding: "7px 10px"
  field-probe:
    backgroundColor: "{colors.inset-field}"
    rounded: "7px 0 0 7px"
    padding: "9px 10px"
  archive-control:
    backgroundColor: "#1c1c20"
    textColor: "{colors.text}"
    rounded: "{rounded.group}"
  thread-card:
    backgroundColor: "{colors.graphite-panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.panel}"
  hint-count:
    backgroundColor: "#383043"
    textColor: "{colors.lavender}"
    rounded: "{rounded.chip}"
    size: "16px"
  numbered-mask:
    backgroundColor: "{colors.redaction}"
    textColor: "{colors.redaction-ink}"
    rounded: "{rounded.mask}"
    padding: "0 .35em"
---

# Design System for Reddactle

## Overview

**Creative North Star**

Read the redacted thread. The post stays in focus, with compact metadata and numbered masks that preserve the shape of each sentence. The adjacent control panel groups actions and progress so players can read and test clues in the same view.

- Dark graphite panels with thin dividers.
- Numbered gray masks that widen with the hidden word.
- Separate colors for probing, solving, and reading probe results.

## Colors

- Purple marks the Probe action. Lavender connects probe labels, history, navigation icons, and matching words.
- Orange marks Solve and the `r/` prefix. Green identifies a successful solve.
- Neutral graphite separates the canvas, panels, utility controls, and inset fields. Gray masks carry dark numbers. A yellow highlight singles out the active occurrence among lavender matches.

## Typography

Archivo gives the identity clue, title, and control headings a clear hierarchy. Instrument Sans keeps utility text and metadata compact. IBM Plex Mono carries thread copy, mask numbers, probe history, and running totals. Thread copy runs up to 83 characters wide and uses 12px text on narrow screens.

## Layout

The centered board caps at 1336px. On desktop, the thread takes the flexible column and scrolls independently beside a 322–368px controls column. At 1050px, the controls column holds at 322px and the gutter tightens. At 770px, the thread becomes a single document scroll and the controls move to a fixed, collapsible bottom drawer. The mobile top bar puts stats on a second row, and archive controls tighten further at 365px.

## Elevation & Depth

Tonal surfaces and one-pixel borders define the layers. The match bar sticks to the top of the thread while browsing hits. Menus and the mobile drawer stack above the reading area, and dialogs use a dark translucent backdrop.

## Shapes

Panels have broad rounded corners. Fields and buttons share tighter corners and join flush in a single row. Masks sit on the text baseline and preserve punctuation and spacing. Smaller masks fit into the author metadata, while the title and identity clue use larger masks.

## Components

- **Probe and Solve** share a compact icon-and-label treatment and sit flush with their fields. The two actions keep distinct backgrounds in active and disabled states.
- **Archive navigation** combines previous and next controls with a centered puzzle picker in a single group. The desktop bar places the group between the wordmark and stats.
- **Probe history** aligns the count and hits in narrow columns and uses a tinted row for the selected probe. A sticky match bar shows the active occurrence and total.
- **Keyboard focus** uses a 2px lavender outline. Fields inset the outline to retain the joined shape. Color transitions run for 130ms and honor reduced-motion preferences.
