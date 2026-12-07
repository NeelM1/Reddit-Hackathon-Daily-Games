import {
  INK_LIMIT, TITLE_MAX, squigglesFor, startPlacements,
} from "../shared/game";
import { navigateTo } from "@devvit/web/client";
import { Board, render, mountReplay, scatter, INK } from "./board.js";
import "@fontsource/gaegu/latin-400.css";
import "@fontsource/gaegu/latin-700.css";
import "./styles.css";

const VOTE_ROUNDS = 3;
const app = document.getElementById("app");
const modalRoot = document.getElementById("modal-root");
// The Blotch number of this post. Set from the server in boot().
let num = 1;
let squiggles = squigglesFor(num);
const sqFor = (d) => squigglesFor(d.num ?? num);

// ---------- storage ----------
const store = {
  get(k, fallback = null) {
    try { const v = localStorage.getItem(`blotch:${k}`); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(k, v) { try { localStorage.setItem(`blotch:${k}`, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(`blotch:${k}`); } catch {} },
};

// Server state for this Redditor: login, today's entry, unseen results. Filled in boot().
let S = { loggedIn: false, username: null, entry: null, votes: 0, shared: false, result: null, players: 0, num: 1, open: true, closes: null, openBlotches: [], lastClosed: null, latestUrl: null };

const api = async (path, body) => {
  const res = await fetch(`/api/${path}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "Something went wrong. Try again?");
  return out;
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };

// ---------- modal ----------
function modal(html, { onClose, wide = false } = {}) {
  const el = h(`<div class="modal-back"><div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div></div>`);
  const close = () => { el.remove(); onClose?.(); };
  el.addEventListener("click", (e) => { if (e.target === el || e.target.closest("[data-close]")) close(); });
  const key = (e) => { if (e.key === "Escape") { close(); removeEventListener("keydown", key); } };
  addEventListener("keydown", key);
  modalRoot.append(el);
  return { el, close };
}

function toast(msg) {
  const el = h(`<div class="toast" role="status">${esc(msg)}</div>`);
  document.body.append(el);
  setTimeout(() => el.classList.add("out"), 2200);
  setTimeout(() => el.remove(), 2600);
}

// ---------- countdown ----------
function fmtCountdown(ms) {
  const s = Math.ceil(ms / 1000);
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}
let countdownTimer = 0;
function startCountdowns() {
  clearInterval(countdownTimer);
  const tick = () => {
    const ms = (S.closes ?? 0) - Date.now();
    document.querySelectorAll("[data-countdown]").forEach((el) => {
      el.textContent = ms <= 0 ? "now (refresh for results)" : fmtCountdown(ms);
    });
    document.querySelectorAll("[data-new-ready]").forEach((el) => { el.hidden = !(S.openBlotches ?? []).some((b) => b.num > num && !b.entered); });
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}

// ---------- card with timelapse ----------
function card(drawing, { timelapse = true, delay = 0, title = true, cls = "" } = {}) {
  const el = h(`<figure class="art ${cls}"><div class="art-frame"><canvas></canvas><button class="replay" aria-label="Replay" title="Replay">↻</button></div>${title ? `<figcaption>${esc(drawing.title || "Untitled")}</figcaption>` : ""}</figure>`);
  const r = mountReplay(el.querySelector("canvas"), sqFor(drawing), drawing, { timelapse, delay });
  el.querySelector(".replay").addEventListener("click", (e) => { e.stopPropagation(); r.replay(); });
  if (!timelapse) el.querySelector(".replay").remove();
  return el;
}

// ---------- share image ----------
async function pictureBlob(drawing) {
  const W = 1080, PAD = 60, TITLE_H = 150;
  const c = document.createElement("canvas");
  c.width = W; c.height = W + TITLE_H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#eef0f6";
  ctx.fillRect(0, 0, c.width, c.height);
  const board = document.createElement("canvas");
  board.width = board.height = W - PAD * 2;
  render(board.getContext("2d"), { squiggles: sqFor(drawing), placements: drawing.placements, strokes: drawing.strokes });
  ctx.save();
  ctx.shadowColor = "rgba(31,34,51,.18)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
  ctx.drawImage(board, PAD, PAD);
  ctx.restore();
  await document.fonts.ready;
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.font = "700 56px Gaegu, sans-serif";
  ctx.fillText(drawing.title || "Untitled", PAD, W + 50, W - PAD * 2 - 260);
  ctx.textAlign = "right";
  ctx.font = "400 40px Gaegu, sans-serif";
  ctx.fillStyle = "#5c6178";
  ctx.fillText(`blotch #${drawing.num ?? num}`, W - PAD, W + 50);
  return new Promise((res) => c.toBlob(res, "image/png"));
}

const blobToDataUrl = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });

async function sharePicture(drawing, { sketch = false } = {}) {
  const blob = await pictureBlob(drawing);
  const url = URL.createObjectURL(blob);
  const canPost = !sketch && S.loggedIn && S.entry && !S.shared;
  const { el } = modal(`
    <h2>${sketch ? "Your sketch" : "Share it"}</h2>
    <img class="share-img" src="${url}" alt="Your picture" />
    <p class="fine" data-msg>${sketch ? "Sketches stay in your sketchbook. Press and hold to save it." : S.shared ? "It's already in the comments." : "Post it in the comments so everyone can see what you made."}</p>
    <div class="actions">
      ${canPost ? `<button class="btn big" data-post>Post to comments</button>` : ""}
      <a class="btn ghost" href="${url}" download="blotch-${drawing.num ?? num}.png">Download</a>
    </div>`, { onClose: () => URL.revokeObjectURL(url) });
  el.querySelector("[data-post]")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = "Posting…";
    try {
      const out = await api("share", { image: await blobToDataUrl(blob) });
      S.shared = true;
      el.querySelector("[data-msg]").textContent = out.message;
      btn.remove();
      toast(out.message);
    } catch (ex) {
      btn.disabled = false; btn.textContent = "Post to comments";
      el.querySelector("[data-msg]").textContent = ex.message;
    }
  });
}

// ---------- welcome ----------
function welcome(onDone) {
  const demo = { num, placements: startPlacements(num), strokes: [] };
  const { el, close } = modal(`
    <h2>Welcome to Blotch</h2>
    <div class="welcome">
      <div class="w-step"><div class="w-art" data-a="0"></div><b>Three squiggles, every Blotch</b><span>Drag and spin them anywhere.</span></div>
      <div class="w-step"><div class="w-art w-ink"><svg viewBox="0 0 100 100"><path d="M18 70c10-30 22 8 32-18s20 10 32-12" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/></svg></div><b>Make a picture</b><span>Limited ink, no undo. Give it a title.</span></div>
      <div class="w-step"><div class="w-art w-vote"><span></span><span class="w-pick"></span><span></span></div><b>Vote, then share</b><span>Pick favourites, then see how yours ranked tomorrow.</span></div>
    </div>
    <div class="actions"><button class="btn big" data-close>Let's draw</button></div>`, { onClose: () => { store.set("welcomed", true); onDone?.(); } });
  const c = document.createElement("canvas");
  el.querySelector("[data-a='0']").append(c);
  requestAnimationFrame(() => { c.width = c.height = 200; render(c.getContext("2d"), { squiggles, placements: demo.placements, strokes: [] }); });
  return close;
}

// ---------- play (arrange + draw + name) ----------
function draftKey(sketch) { return sketch ? `sketch-draft:n${num}` : `draft:n${num}`; }

function screenPlay({ sketch = false } = {}) {
  const saved = store.get(draftKey(sketch));
  const draft = saved ?? { mode: "arrange", placements: startPlacements(num), strokes: [], title: "" };
  app.innerHTML = "";
  const el = h(`
    <section class="play ${sketch ? "is-sketch" : ""}">
      ${sketch ? `<p class="banner">Sketchbook · just for you, not entered</p>` : ""}
      <p class="hint" data-hint></p>
      <div class="board-wrap"><canvas class="board" aria-label="Drawing board"></canvas></div>
      <div class="toolbar" data-bar></div>
    </section>`);
  app.append(el);
  const hint = el.querySelector("[data-hint]");
  const bar = el.querySelector("[data-bar]");
  const canvas = el.querySelector("canvas");

  const persist = () => store.set(draftKey(sketch), { ...draft, placements: board.placements, strokes: board.strokes });
  let meterFill = null, meterLabel = null;

  const board = new Board(canvas, {
    squiggles, placements: draft.placements, strokes: draft.strokes, mode: draft.mode,
    onChange: (b) => {
      if (meterFill) {
        const left = b.inkLeft;
        meterFill.style.width = `${(left / INK_LIMIT) * 100}%`;
        meterFill.classList.toggle("low", left < INK_LIMIT * 0.15);
        meterLabel.textContent = left < 10 ? "Out of ink" : `${Math.round((left / INK_LIMIT) * 100)}% ink`;
        bar.querySelector("[data-restart]").disabled = !b.strokes.length && !b.live;
      }
      if (!b.gesture) persist();
    },
  });
  canvas.dataset.mode = draft.mode;

  function arrange() {
    draft.mode = "arrange";
    board.setMode("arrange");
    meterFill = null;
    hint.textContent = "Drag and spin your squiggles anywhere.";
    bar.innerHTML = `
      <button class="tool" data-shuffle title="Shuffle the squiggles" aria-label="Shuffle the squiggles">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h3c4 0 6 10 10 10h5M3 17h3c1.6 0 2.8-1.6 4-3.5M14 9.5c1.2-1.4 2.4-2.5 4-2.5h3M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>
      </button>
      <button class="btn big" data-go>Let's draw →</button>`;
    bar.querySelector("[data-shuffle]").addEventListener("click", () => {
      const p = scatter(squiggles);
      if (p) { board.reset(p, board.strokes); persist(); }
    });
    bar.querySelector("[data-go]").addEventListener("click", draw);
    persist();
  }

  function draw() {
    draft.mode = "draw";
    board.setMode("draw");
    hint.textContent = "Draw around, through and between them.";
    bar.innerHTML = `
      <button class="tool" data-restart title="Start over" aria-label="Start over">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>
      </button>
      <div class="meter" aria-label="Ink left"><div class="meter-fill"></div><span class="meter-label"></span></div>
      <button class="btn big" data-done>Done →</button>`;
    meterFill = bar.querySelector(".meter-fill");
    meterLabel = bar.querySelector(".meter-label");
    bar.querySelector("[data-restart]").addEventListener("click", () => {
      const { el: m, close } = modal(`
        <h2>Start over?</h2>
        <p>This wipes your drawing and gives all your ink back. You can move the squiggles again too.</p>
        <div class="actions"><button class="btn danger" data-yes>Start over</button><button class="btn ghost" data-close>Keep drawing</button></div>`);
      m.querySelector("[data-yes]").addEventListener("click", () => { close(); board.reset(board.placements, []); arrange(); });
    });
    bar.querySelector("[data-done]").addEventListener("click", () => {
      if (!board.strokes.length) {
        const { el: m, close } = modal(`
          <h2>No ink yet</h2><p>You haven't drawn anything. Submit just the squiggles?</p>
          <div class="actions"><button class="btn" data-close>Keep drawing</button><button class="btn ghost" data-yes>Submit anyway</button></div>`);
        m.querySelector("[data-yes]").addEventListener("click", () => { close(); name(); });
        return;
      }
      name();
    });
    board.emit();
    persist();
  }

  function name() {
    persist();
    const { el: m, close } = modal(`
      <h2>${sketch ? "Name your sketch" : "Name your masterpiece"}</h2>
      <div class="name-preview"><canvas></canvas></div>
      <form class="name-form">
        <input name="title" maxlength="${TITLE_MAX}" placeholder="Name your masterpiece" autocomplete="off" value="${esc(draft.title || "")}" />
        <p class="error" hidden></p>
        <div class="actions">
          <button class="btn big" type="submit">${sketch ? "Save to sketchbook" : "Submit"}</button>
          <button class="btn ghost" type="button" data-close>Back</button>
        </div>
      </form>`);
    const pc = m.querySelector("canvas");
    requestAnimationFrame(() => { pc.width = pc.height = 480; render(pc.getContext("2d"), { squiggles, placements: board.placements, strokes: board.strokes }); });
    const input = m.querySelector("input");
    input.focus();
    input.addEventListener("input", () => { draft.title = input.value; persist(); });
    m.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = m.querySelector("[type=submit]");
      const err = m.querySelector(".error");
      const title = input.value.trim().slice(0, TITLE_MAX);
      const clampPt = (v) => Math.max(0, Math.min(1000, v));
      const entry = { num, title, placements: board.placements, strokes: board.strokes.map((st) => st.map(clampPt)) };
      if (sketch) {
        const book = store.get("sketchbook", []);
        book.unshift({ ...entry, id: `s${Date.now()}`, created: Date.now() });
        store.set("sketchbook", book.slice(0, 60));
        store.del(draftKey(true));
        close();
        board.destroy();
        toast("Saved to your sketchbook");
        screenDone();
        return;
      }
      btn.disabled = true; btn.textContent = "Letting the ink dry…"; err.hidden = true;
      try {
        const { drawing } = await api("submit", entry);
        S.entry = drawing;
        store.del(draftKey(false));
        close();
        board.destroy();
        screenVote({ afterEntry: true });
      } catch (ex) {
        err.textContent = ex.message; err.hidden = false;
        btn.disabled = false; btn.textContent = "Submit";
        if (/log in/i.test(ex.message)) err.textContent = `${ex.message} Your drawing is saved here, so you won't lose it.`;
      }
    });
  }

  draft.mode === "draw" ? draw() : arrange();
}

// ---------- vote ----------
async function screenVote({ afterEntry = false } = {}) {
  let cast = 0;
  app.innerHTML = "";
  const el = h(`<section class="panel vote"><h2 data-h></h2><p class="fine" data-sub></p><div class="ballot" data-ballot></div><div class="report-row" data-report hidden></div><div class="actions" data-actions></div></section>`);
  app.append(el);
  const H = el.querySelector("[data-h]"), sub = el.querySelector("[data-sub]");
  const ballotEl = el.querySelector("[data-ballot]"), actions = el.querySelector("[data-actions]");
  const reportRow = el.querySelector("[data-report]");
  const finish = () => (afterEntry ? screenShare() : screenDone());
  const round = () => `<span class="round"> · ${Math.min(cast + 1, VOTE_ROUNDS)} of ${VOTE_ROUNDS}</span>`;

  const load = async () => {
    reportRow.hidden = true;
    H.textContent = "Fetching drawings…"; sub.textContent = ""; actions.innerHTML = "";
    ballotEl.innerHTML = `<div class="ballot-loading">Shuffling the pile…</div>`;
    let b;
    try { b = await api("ballot"); }
    catch (ex) {
      H.textContent = "Couldn't load drawings"; sub.textContent = ex.message;
      actions.innerHTML = `<button class="btn" data-retry>Try again</button><button class="btn ghost" data-skip>${afterEntry ? "Skip to share →" : "Done"}</button>`;
      actions.querySelector("[data-retry]").onclick = load;
      actions.querySelector("[data-skip]").onclick = finish;
      ballotEl.innerHTML = "";
      return;
    }
    if (!b.ballotId) {
      H.textContent = cast ? "Thanks for voting!" : "Nothing to vote on yet";
      sub.textContent = b.seen > 0 ? "You've seen every picture so far. Check back later to vote on new ones." : "Today just started, so there aren't enough pictures yet. Check back later.";
      ballotEl.innerHTML = [0, 1, 2].map(() => `<div class="art placeholder"><div class="art-frame"><span>Still drawing…</span></div><figcaption>Check back later</figcaption></div>`).join("");
      actions.innerHTML = `<button class="btn big" data-next>${afterEntry ? "Next: share →" : "Done"}</button>`;
      actions.querySelector("[data-next]").onclick = finish;
      return;
    }
    H.innerHTML = `Tap your favourite${afterEntry ? round() : ""}`;
    sub.textContent = afterEntry ? "Help rank this Blotch's pictures, then share yours." : cast === 0 ? "Every vote helps rank this Blotch's pictures." : `${cast} vote${cast === 1 ? "" : "s"} cast · keep going as long as you like`;
    ballotEl.innerHTML = "";
    ballotEl.classList.add("arming");
    setTimeout(() => ballotEl.classList.remove("arming"), 700);
    let picked = null;
    const reported = new Set();
    b.drawings.forEach((d, i) => {
      const slot = h(`<div class="slot"></div>`);
      const c = card(d, { delay: i * 250 });
      const btn = h(`<button class="pick" aria-label="Pick ${esc(d.title || "Untitled")}"></button>`);
      btn.append(c);
      const flag = h(`<button class="flag" title="Report" aria-label="Report this drawing">⚑</button>`);
      slot.append(btn, flag);
      ballotEl.append(slot);
      btn.addEventListener("click", async () => {
        if (picked || reported.has(d.id) || ballotEl.classList.contains("arming")) return;
        picked = d.id;
        ballotEl.querySelectorAll(".pick").forEach((p) => p.classList.add(p === btn ? "chosen" : "faded"));
        ballotEl.querySelectorAll(".flag").forEach((f) => f.remove());
        H.textContent = "Vote counted!";
        try { await api("vote", { ballotId: b.ballotId, winnerId: d.id }); } catch (ex) { toast(ex.message); }
        cast++;
        S.votes++;
        setTimeout(() => (afterEntry && cast >= VOTE_ROUNDS ? finish() : load()), 650);
      });
      flag.addEventListener("click", () => {
        reportRow.hidden = false;
        reportRow.innerHTML = `<span>Report it as:</span>${[["rude", "Rude"], ["hate", "Hateful"], ["personal", "Personal info"], ["spam", "Spam"]].map(([k, v]) => `<button class="chip" data-r="${k}">${v}</button>`).join("")}<button class="chip ghost" data-r="">Cancel</button>`;
        reportRow.querySelectorAll("[data-r]").forEach((x) => x.addEventListener("click", async () => {
          reportRow.hidden = true;
          if (!x.dataset.r) return;
          reported.add(d.id);
          btn.classList.add("faded");
          c.querySelector("figcaption").textContent = "Reported";
          flag.remove();
          try { await api("flag", { drawingId: d.id, reason: x.dataset.r }); toast("Thanks, we'll take a look"); } catch (ex) { toast(ex.message); }
          if (reported.size === b.drawings.length) load();
        }));
      });
    });
    actions.innerHTML = `<button class="link" data-skip>${afterEntry ? "Skip to share →" : "Done voting"}</button>`;
    actions.querySelector("[data-skip]").onclick = finish;
  };
  load();
}

// ---------- share (right after entry) ----------
function screenShare() {
  const entry = S.entry;
  app.innerHTML = "";
  const el = h(`
    <section class="panel share">
      <h2>That's yours!</h2>
      <p class="fine">You're set. Your ranking lands tomorrow.</p>
      <div class="mine" data-mine></div>
      <div class="actions">
        <button class="btn big" data-share>Share creation</button>
        <button class="btn ghost" data-next>Next →</button>
      </div>
    </section>`);
  app.append(el);
  el.querySelector("[data-mine]").append(card(entry, { cls: "big" }));
  el.querySelector("[data-share]").onclick = () => sharePicture(entry);
  el.querySelector("[data-next]").onclick = () => screenDone();
}

// ---------- done (already entered today) ----------
async function screenDone() {
  const entry = S.entry;
  app.innerHTML = "";
  const el = h(`
    <section class="panel done">
      <div class="done-top">
        <div class="mine" data-mine></div>
        <div class="done-side">
          <p class="next">Voting closes in <b data-countdown></b></p>
          <button class="link new-ready" data-new-ready hidden>A newer Blotch is up →</button>
          <div class="actions col">
            <button class="btn" data-share>Share</button>
            <button class="btn" data-vote>Keep voting</button>
            <button class="btn ghost" data-sketch title="Draw another creation with these squiggles.">Sketchbook</button>
          </div>
        </div>
      </div>
      <div class="rounds" data-open></div>
      <div class="yesterday" data-yesterday></div>
    </section>`);
  app.append(el);
  if (entry) el.querySelector("[data-mine]").append(card(entry, { timelapse: true }));
  el.querySelector("[data-share]").onclick = () => sharePicture(entry);
  el.querySelector("[data-vote]").onclick = () => screenVote();
  el.querySelector("[data-sketch]").onclick = () => screenPlay({ sketch: true });
  el.querySelector("[data-new-ready]").onclick = () => { if (S.latestUrl) navigateTo(S.latestUrl); };
  startCountdowns();
  openStrip(el.querySelector("[data-open]"));
  winnersStrip(el.querySelector("[data-yesterday]"));
}

// ---------- other Blotches still open ----------
function openStrip(target) {
  const list = S.openBlotches ?? [];
  if (list.length < 2) return;
  target.innerHTML = `<h3>Open Blotches</h3><div class="round-row"></div>`;
  const row = target.querySelector(".round-row");
  list.slice().sort((a, b) => a.num - b.num).forEach((b) => {
    const here = b.num === num;
    const chip = h(`<button class="round-chip ${here ? "here" : ""} ${b.entered ? "done" : ""}" ${here ? "disabled" : ""}>
      <span>Blotch #${b.num}</span><small>${here ? "you're here" : b.entered ? "entered ✓" : "not drawn yet"}</small></button>`);
    if (!here) chip.onclick = () => navigateTo(b.url);
    row.append(chip);
  });
}

// ---------- winners of the last closed Blotch ----------
async function fetchTop(n) {
  try { return (await api(`top?num=${n}`)).drawings; } catch { return []; }
}

async function winnersStrip(target) {
  if (!S.lastClosed) return;
  const top = await fetchTop(S.lastClosed);
  if (!top.length) return;
  target.innerHTML = `<h3>Blotch #${S.lastClosed} winners</h3><div class="strip"></div>${top.length > 3 ? `<button class="link" data-more>See Top 50 ›</button>` : ""}`;
  const strip = target.querySelector(".strip");
  top.slice(0, 3).forEach((d, i) => {
    const c = card(d, { timelapse: false });
    c.prepend(h(`<span class="medal m${i + 1}">${i + 1}</span>`));
    strip.append(c);
  });
  target.querySelector("[data-more]")?.addEventListener("click", () => winnersModal(top));
}

async function winnersModal(list) {
  if (!list) list = S.lastClosed ? await fetchTop(S.lastClosed) : [];
  const { el } = modal(`<h2>${S.lastClosed ? `Blotch #${S.lastClosed} winners` : "Winners"}</h2><div class="grid" data-grid></div><div class="actions"><button class="btn ghost" data-close>Close</button></div>`, { wide: true });
  const grid = el.querySelector("[data-grid]");
  if (!list.length) grid.outerHTML = `<p class="fine">No pictures were ranked yet.</p>`;
  list.forEach((d) => {
    const c = card(d, { timelapse: false });
    c.querySelector("figcaption").innerHTML = `<b>${d.rank}.</b> ${esc(d.title || "Untitled")}<span class="meta">${d.username ? `u/${esc(d.username)} · ` : ""}${d.points} pts</span>`;
    grid.append(c);
  });
}

// ---------- gallery ----------
async function galleryModal() {
  const { el } = modal(`<h2>Your gallery</h2><div class="grid" data-grid><p class="fine">Loading…</p></div><h3>Sketchbook</h3><div class="grid" data-sketch></div><div class="actions"><button class="btn ghost" data-close>Close</button></div>`, { wide: true });
  const grid = el.querySelector("[data-grid]");
  let mine = [];
  try { mine = (await api("mine")).drawings; } catch {}
  grid.innerHTML = mine.length ? "" : `<p class="fine">Nothing yet. Today's squiggles are waiting.</p>`;
  mine.forEach((d) => {
    const c = card(d, { timelapse: false });
    const r = d.result;
    c.querySelector("figcaption").innerHTML = `${esc(d.title || "Untitled")}<span class="meta">#${d.num}${r ? (r.rank ? ` · ranked ${r.rank} of ${r.of} · ${r.points} pts` : "") : " · still in the vote"}</span>`;
    grid.append(c);
  });
  const sk = el.querySelector("[data-sketch]");
  const book = store.get("sketchbook", []);
  sk.innerHTML = book.length ? "" : `<p class="fine">Doodles you make after your daily entry land here.</p>`;
  book.forEach((d) => {
    const c = card(d, { timelapse: false });
    c.querySelector("figcaption").innerHTML = `${esc(d.title || "Untitled")}<span class="meta">#${d.num ?? d.day} · sketch</span>`;
    c.addEventListener("click", () => sharePicture(d, { sketch: true }));
    sk.append(c);
  });
}

// ---------- results from your last entry ----------
function maybeShowResult() {
  const r = S.result;
  if (!r) return;
  const pct = Math.max(1, Math.round((r.rank / r.of) * 100));
  const { el } = modal(`
    <h2>How Blotch #${r.num} went</h2>
    <div class="result-art" data-art></div>
    <p class="result-line"><b>${r.rank === 1 ? "Number one!" : `Ranked ${r.rank} of ${r.of}`}</b></p>
    <p class="fine">${r.wins ? `Picked ${r.wins} time${r.wins === 1 ? "" : "s"} out of ${r.shown}` : r.shown ? "Not picked this time" : "Nobody saw it on a ballot"} · top ${pct}% · ${r.points} points</p>
    <div class="actions"><button class="btn big" data-close>Back to drawing</button></div>`,
  { onClose: () => { S.result = null; api("result-seen", { num: r.num }).catch(() => {}); } });
  el.querySelector("[data-art]").append(card(r.drawing, { timelapse: true }));
}

// ---------- a closed Blotch's post ----------
async function screenClosed(n) {
  document.getElementById("day-num").textContent = `#${n}`;
  app.innerHTML = "";
  const el = h(`
    <section class="panel past">
      <h2>Blotch #${n} is over</h2>
      <p class="fine">Here's how its pictures ranked.</p>
      <div class="grid" data-grid><p class="fine">Loading…</p></div>
      <div class="actions"><button class="btn big" data-latest>Play the newest Blotch →</button></div>
    </section>`);
  app.append(el);
  const go = el.querySelector("[data-latest]");
  if (S.latestUrl) go.onclick = () => navigateTo(S.latestUrl);
  else go.remove();
  const list = await fetchTop(n);
  const grid = el.querySelector("[data-grid]");
  grid.innerHTML = list.length ? "" : `<p class="fine">No pictures were ranked in this Blotch.</p>`;
  list.forEach((x) => {
    const c = card(x, { timelapse: false });
    c.querySelector("figcaption").innerHTML = `<b>${x.rank}.</b> ${esc(x.title || "Untitled")}<span class="meta">${x.username ? `u/${esc(x.username)} · ` : ""}${x.points} pts</span>`;
    grid.append(c);
  });
}

// ---------- boot ----------
document.getElementById("btn-gallery").onclick = galleryModal;
document.getElementById("btn-winners").onclick = () => winnersModal();
document.getElementById("btn-help").onclick = () => document.getElementById("how-to").scrollIntoView({ behavior: "smooth" });

async function boot() {
  try { S = { ...S, ...(await api("state")) }; } catch (ex) {
    app.innerHTML = "";
    app.append(h(`<section class="panel"><h2>${esc(ex.message)}</h2></section>`));
    return;
  }
  if (!S.open) return screenClosed(S.num);
  num = S.num;
  squiggles = squigglesFor(num);
  document.getElementById("day-num").textContent = `#${num}`;
  if (!S.loggedIn) document.querySelector(".top").after(h(`<p class="login-note">You're browsing logged out. Log in to Reddit to enter your picture and vote.</p>`));
  if (S.entry) screenDone();
  else screenPlay();
  if (!store.get("welcomed")) welcome(() => maybeShowResult());
  else maybeShowResult();
}
boot();
