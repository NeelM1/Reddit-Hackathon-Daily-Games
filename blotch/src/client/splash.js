// Inline feed card: this Blotch's squiggles (or your entry) and a button into the full game.
import { requestExpandedMode } from "@devvit/web/client";
import { squigglesFor, startPlacements } from "../shared/game";
import { render, sizeCanvas, PAPER } from "./board.js";
import "@fontsource/gaegu/latin-400.css";
import "@fontsource/gaegu/latin-700.css";
import "./styles.css";

const canvas = document.querySelector("canvas");
const meta = document.getElementById("meta");
const go = document.getElementById("go");
const dayNum = document.getElementById("day-num");

let state = null;
const paint = () => {
  sizeCanvas(canvas);
  const ctx = canvas.getContext("2d");
  if (!state?.num) {
    // Blank paper until we know which Blotch this post is.
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const drawing = state.open ? state.entry : null;
  render(ctx, {
    squiggles: squigglesFor(state.num),
    placements: drawing?.placements ?? startPlacements(state.num),
    strokes: drawing?.strokes ?? [],
  });
};
new ResizeObserver(paint).observe(canvas);
// Reddit can show the feed card before its frame has a size; repaint once it does.
addEventListener("resize", paint);
addEventListener("load", paint);
document.addEventListener("visibilitychange", paint);
paint();

go.addEventListener("click", (e) => {
  try { requestExpandedMode(e, "game"); } catch { location.href = "game.html"; }
});

fetch("/api/state").then(async (r) => {
  const s = await r.json();
  if (!r.ok) {
    meta.textContent = s.error ?? "This post isn't a Blotch any more.";
    go.hidden = true;
    return;
  }
  state = s;
  dayNum.textContent = `#${s.num}`;
  const count = s.players ?? 0;
  const crowd = count ? `${count} picture${count === 1 ? "" : "s"} so far` : "Be the first to draw this one";
  if (!s.open) {
    meta.textContent = `Blotch #${s.num} is over. See how it ranked.`;
    go.textContent = "See the results";
  } else if (s.entry) {
    meta.textContent = `You made "${s.entry.title || "Untitled"}" · ${s.votes} vote${s.votes === 1 ? "" : "s"} cast · ${crowd}`;
    go.textContent = "Vote on pictures";
  } else {
    meta.textContent = `${crowd} · limited ink, no undo`;
    go.textContent = "Draw this Blotch";
  }
  paint();
}).catch(() => {});
