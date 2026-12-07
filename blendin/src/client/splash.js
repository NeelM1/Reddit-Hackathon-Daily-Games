// Inline feed card: today's photo and a button into the full game.
import { requestExpandedMode } from "@devvit/web/client";
import "@fontsource/permanent-marker/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./styles.css";

const art = document.getElementById("art");
const meta = document.getElementById("meta");
const title = document.getElementById("title");
const go = document.getElementById("go");

go.addEventListener("click", (e) => {
  try { requestExpandedMode(e, "game"); } catch { location.href = "game.html"; }
});

const left = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};

fetch("/api/state").then(async (r) => {
  const s = await r.json();
  if (!r.ok) {
    meta.textContent = s.error ?? "This post isn't a Blend In scene.";
    go.hidden = true;
    return;
  }
  document.getElementById("scene-num").textContent = `No. ${s.num}`;
  art.style.backgroundImage = `url("scenes/${s.scene.file}")`;
  title.textContent = s.scene.title;
  const crowd = s.players ? `${s.players} ${s.players === 1 ? "Redditor is" : "Redditors are"} hiding in it` : "Nobody is hiding in it yet";
  if (!s.open) {
    meta.textContent = `This scene has closed. See who was found the least.`;
    go.textContent = "See the results";
  } else if (s.entry) {
    const st = s.entry.stats;
    meta.textContent = `You're hidden. ${st.attempts ? `${st.attempts - st.found} of ${st.attempts} couldn't find you.` : "Nobody has looked for you yet."} ${left(s.closes - Date.now())} left.`;
    go.textContent = "Find the others";
    go.className = "btn big hunter";
  } else {
    meta.textContent = `${crowd}. ${left(s.closes - Date.now())} left to join.`;
    go.textContent = "Hide in this photo";
  }
}).catch(() => {});
