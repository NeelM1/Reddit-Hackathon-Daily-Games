import { navigateTo } from "@devvit/web/client";
import {
  MAX_SIZE, MIN_SIZE, POSES, POSE_IDS, PUMP_MS, SCENE_H, SCENE_W, pellets, shotHits, toLocal, worldBounds,
} from "../shared/figure";
import { FIND_MS, PREP_MS, THEME_SLOTS, PAINT_MAX } from "../shared/game";
import { blankTexture, renderBody, ringLayer, texLen, texMap, textureFrom } from "./render.js";
import { Viewport, loadImage } from "./viewport.js";
import "@fontsource/permanent-marker/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./styles.css";

const app = document.getElementById("app");
const modalRoot = document.getElementById("modal-root");
let S = null; // server state
let screenCleanup = null;

// ---------- helpers ----------
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(`blendin:${k}`); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`blendin:${k}`, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(`blendin:${k}`); } catch {} },
};
const api = async (path, body) => {
  const res = await fetch(`/api/${path}`, body !== undefined ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "Something went wrong. Try again?");
  return out;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const sceneSrc = () => `scenes/${S.scene.file}`;
const fmtClock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const fmtLong = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
const secs = (ms) => `${(ms / 1000).toFixed(1)}s`;
const userKey = () => S.username ?? "guest";
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function modal(html, { onClose, cls = "" } = {}) {
  const el = h(`<div class="modal-back"><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div></div>`);
  const close = () => { el.remove(); removeEventListener("keydown", key); onClose?.(); };
  const key = (e) => { if (e.key === "Escape") close(); };
  el.addEventListener("click", (e) => { if (e.target === el || e.target.closest("[data-close]")) close(); });
  addEventListener("keydown", key);
  modalRoot.append(el);
  return { el, close };
}
function toast(msg) {
  const el = h(`<div class="toast" role="status">${esc(msg)}</div>`);
  document.body.append(el);
  setTimeout(() => el.classList.add("out"), 2300);
  setTimeout(() => el.remove(), 2700);
}
function screen(el, cleanup = null) {
  screenCleanup?.();
  screenCleanup = cleanup;
  app.replaceChildren(el);
  scrollTo({ top: 0 });
}
const refresh = async () => { S = await api("state").catch(() => S); };

// colour
const hsvToRgb = (hh, s, v) => {
  const f = (n) => { const k = (n + hh / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255)];
};
const rgbToHsv = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let hh = 0;
  if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hh * 60 + 360) % 360, mx ? d / mx : 0, mx];
};
const hex = ([r, g, b]) => `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;

/** Renders the scene with bodies to a fresh canvas (scene resolution or a crop). */
function compose(img, bodies, { crop = null, out = null, rings = [] } = {}) {
  const [x, y, w, hgt] = crop ?? [0, 0, SCENE_W, SCENE_H];
  const c = document.createElement("canvas");
  c.width = out?.[0] ?? w;
  c.height = out?.[1] ?? hgt;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.scale(c.width / w, c.height / hgt);
  ctx.translate(-x, -y);
  ctx.drawImage(img, 0, 0, SCENE_W, SCENE_H);
  for (const b of bodies) ctx.drawImage(b.canvas, b.x, b.y);
  for (const r of rings) ctx.drawImage(r.canvas, r.x, r.y);
  return c;
}
/** A square crop around a body, 2.4x its size. */
function cropAround(fig) {
  const b = worldBounds(fig);
  const side = Math.min(SCENE_H, Math.max(160, Math.max(b.x1 - b.x0, b.y1 - b.y0) * 2.4));
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return [Math.min(SCENE_W - side, Math.max(0, cx - side / 2)), Math.min(SCENE_H - side, Math.max(0, cy - side / 2)), side, side];
}
const bodyOf = async (hd) => renderBody(hd, await textureFrom(hd.paint, hd), hd);

// ---------- boot ----------
async function boot() {
  try {
    S = await api("state");
  } catch (e) {
    app.innerHTML = `<p class="boot">${esc(e.message)}</p>`;
    return;
  }
  document.getElementById("scene-num").textContent = `No. ${S.num}`;
  home();
}

// ---------- home ----------
function home() {
  const open = S.open;
  const el = h(`
    <section class="home">
      <div class="scene-card">
        <canvas class="scene-preview"></canvas>
        <div class="scene-tag"><b>${esc(S.scene.title)}</b><span>${open ? `closes in <span data-countdown></span>` : "closed"}</span></div>
        ${S.entry ? `<button class="chip peek" data-peek>Show me</button>` : ""}
      </div>
      <div class="side">
      <p class="crowd">${S.players ? `<b>${S.players}</b> ${S.players === 1 ? "Redditor is" : "Redditors are"} hiding in this scene` : "Nobody is hiding here yet. Be the first."}${S.finds.tries ? `. You found ${S.finds.found} of ${S.finds.tries}.` : ""}</p>
      <div class="actions col" data-actions></div>
      <div data-mine></div>
      <div class="others" data-others></div>
      </div>
    </section>`);
  const actions = el.querySelector("[data-actions]");
  const add = (label, cls, fn, sub = "") => {
    const b = h(`<button class="btn ${cls}"><span>${label}</span>${sub ? `<small>${sub}</small>` : ""}</button>`);
    b.onclick = fn;
    actions.append(b);
  };
  if (open && !S.entry) {
    if (S.loggedIn) add("Hide in this scene", "big hider", startHide, `Pose, turn and paint a 3D Snoo. ${PREP_MS / 60000} minutes`);
    else add("Log in to hide", "big hider", () => toast("Log in to Reddit to hide in this scene."));
  }
  if (open && S.entry) add("Find the others", "big hunter", findHub, `Three hides at a time, ${FIND_MS / 1000} seconds each`);
  if (!open || !S.loggedIn) add("Practice finding", "hunter", findHub, open ? "Guests can practise. Results don't count" : "This scene is closed, so finds don't count");
  add(open ? "Today's top hides" : "Final top hides", "ghost-btn", () => boards());

  if (S.entry) el.querySelector("[data-mine]").append(mineCard());
  const others = (S.openScenes ?? []).filter((b) => b.num !== S.num);
  if (others.length) {
    const box = el.querySelector("[data-others]");
    box.append(h(`<h3>Other open scenes</h3>`));
    const row = h(`<div class="chips"></div>`);
    for (const b of others) {
      const c = h(`<button class="chip">No. ${b.num}${b.hidden ? " (hidden)" : ""}</button>`);
      c.onclick = () => navigateTo(b.url);
      row.append(c);
    }
    box.append(row);
  }

  const canvas = el.querySelector(".scene-preview");
  let mine = null, ring = null, img = null, showRing = false;
  const draw = () => {
    if (!img) return;
    const c = compose(img, mine ? [mine] : [], { rings: showRing && ring ? [ring] : [] });
    canvas.width = SCENE_W; canvas.height = SCENE_H;
    canvas.getContext("2d").drawImage(c, 0, 0);
  };
  loadImage(sceneSrc()).then(async (i) => {
    img = i;
    if (S.entry) {
      mine = await bodyOf(S.entry.hide);
      ring = ringLayer(S.entry.hide, "#c6ff3d", 4);
    }
    draw();
  });
  const peek = el.querySelector("[data-peek]");
  if (peek) peek.onclick = () => { showRing = !showRing; peek.textContent = showRing ? "Hide me" : "Show me"; draw(); };
  const tick = () => el.querySelectorAll("[data-countdown]").forEach((n) => (n.textContent = fmtLong(S.closes - Date.now())));
  const timer = setInterval(tick, 1000);
  tick();
  screen(el, () => clearInterval(timer));
}

function mineCard() {
  const e = S.entry, st = e.stats;
  const escaped = st.attempts - st.found;
  const avg = st.found ? secs(st.timeSum / st.found) : "–";
  const el = h(`
    <div class="mine">
      <h3>Your hide</h3>
      <div class="stats four">
        <div><b>${st.attempts}</b><span>tries</span></div>
        <div><b>${escaped}</b><span>failed to find you</span></div>
        <div><b>${st.found}</b><span>found you</span></div>
        <div><b>${avg}</b><span>avg. time to find</span></div>
      </div>
      <p class="ranks">${e.rank ? `You're <b>#${e.rank}</b> of ${e.of} today${e.rank <= 3 ? " — in the top 3!" : ""}` : "Nobody has looked for you yet. Check back soon."}</p>
      <div class="actions"><button class="btn small" data-share>Dare the comments to find you</button></div>
    </div>`);
  el.querySelector("[data-share]").onclick = shareHide;
  return el;
}

async function shareHide() {
  const hd = S.entry.hide;
  const img = await loadImage(sceneSrc());
  const body = await bodyOf(hd);
  const c = document.createElement("canvas");
  c.width = SCENE_W; c.height = SCENE_H + 90;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#15171c";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(compose(img, [body]), 0, 0);
  await document.fonts.ready;
  ctx.fillStyle = "#c6ff3d";
  ctx.font = "800 44px Rubik, sans-serif";
  ctx.fillText(`I'm hiding in here. Find me.`, 30, SCENE_H + 60);
  ctx.fillStyle = "#9aa0ad";
  ctx.textAlign = "right";
  ctx.font = "600 32px Rubik, sans-serif";
  ctx.fillText(`blend in #${S.num}`, SCENE_W - 30, SCENE_H + 58);
  const url = c.toDataURL("image/jpeg", 0.88);
  const { el, close } = modal(`
    <h2>Dare the comments</h2>
    <p>Posts this picture as a comment from your account. Nobody gets an outline.</p>
    <img class="share-img" src="${url}" alt="The scene with you hidden in it">
    <div class="actions"><button class="btn big" data-post>Post comment</button><button class="btn ghost-btn" data-close>Cancel</button></div>`);
  el.querySelector("[data-post]").onclick = async (ev) => {
    ev.target.disabled = true;
    try {
      const r = await api("share", { image: url });
      toast(r.message);
      close();
    } catch (err) {
      toast(err.message);
      ev.target.disabled = false;
    }
  };
}

// ---------- hide (preparation phase) ----------
async function startHide() {
  const prepKey = `prep:${S.num}:${userKey()}`;
  let started = ls.get(prepKey);
  if (started && Date.now() - started > PREP_MS + 10 * 60000) started = null;
  const avatarP = api("avatar").then((r) => r.avatar).catch(() => null);
  if (!started) {
    const ok = await new Promise((resolve) => {
      const { el, close } = modal(`
        <h2>Preparation</h2>
        <p>You hide as Snoo, Reddit's 3D base avatar. You have <b>${PREP_MS / 60000} minutes</b>.</p>
        <ol class="steps">
          <li><b>Move</b> Drag yourself to a spot, size yourself to the depth and turn to face any way.</li>
          <li><b>Pose</b> Upright, Starfish, Curl, Sit or Lean.</li>
          <li><b>Paint</b> Pick up colours from the photo with the dropper and paint over yourself until you vanish.</li>
          <li><b>Finish</b> Add shine or grain to match the surface.</li>
        </ol>
        <p class="muted">When time's up you're locked in.</p>
        <div class="actions"><button class="btn big hider" data-go>Start the clock</button><button class="btn ghost-btn" data-close>Not yet</button></div>`,
        { onClose: () => resolve(false) });
      el.querySelector("[data-go]").onclick = () => { resolve(true); close(); };
    });
    if (!ok) return;
    started = Date.now();
    ls.set(prepKey, started);
  }
  const [img, avatar] = await Promise.all([loadImage(sceneSrc()), avatarP]);
  const avatarImg = avatar ? await loadImage(avatar.png).catch(() => null) : null;
  editor(img, started, prepKey, avatar && avatarImg ? { ...avatar, img: avatarImg } : null);
}

async function editor(img, started, prepKey, avatar) {
  const draftKey = `draft:${S.num}:${userKey()}`;
  const draft = ls.get(draftKey);
  const avatarFig = (f) => ({ ...f, kind: "avatar", aspect: avatar.aspect, mask: avatar.mask });
  const snooFig = (f) => ({ ...f, kind: "snoo", yaw: f.yaw ?? 0, aspect: undefined, mask: undefined, pose: POSE_IDS.includes(f.pose) ? f.pose : "upright" });
  let fig = draft?.fig ?? { pose: "upright", x: SCENE_W / 2, y: SCENE_H * 0.6, size: 250, rot: 0, flip: false, yaw: 0 };
  fig = avatar && draft?.fig.kind === "avatar" ? avatarFig(fig) : snooFig(fig);
  const freshTex = () => blankTexture(fig, fig.kind === "avatar" ? avatar.img : null);
  let tex = draft?.paint && draft.fig.kind === fig.kind ? await textureFrom(draft.paint, fig) : freshTex();
  let tctx = tex.getContext("2d");
  const st = {
    tool: "move", metal: draft?.metal ?? 0, rough: draft?.rough ?? 0,
    hsv: draft?.hsv ?? [30, 0.05, 0.94], brush: draft?.brush ?? 10, dropper: false, hover: null,
  };
  const undo = [];
  let theme = ls.get(`theme:${S.num}`, []);
  let body = null, bodyDirty = true;

  const el = h(`
    <section class="editor">
      <div class="phase-bar">
        <span class="phase hider">Preparation</span>
        <span class="clock" data-clock>4:00</span>
        <button class="btn small hider done" data-done>Lock in</button>
      </div>
      <div class="view-wrap">
        <canvas class="view" data-view></canvas>
        <div class="zoom">
          <button data-z="in" aria-label="Zoom in">+</button>
          <button data-z="out" aria-label="Zoom out">−</button>
          <button data-z="fit" aria-label="Fit">⤢</button>
          <button data-z="hand" aria-label="Pan with one finger" title="Pan">✋</button>
        </div>
        <div class="dropper-hint" data-dropper-hint hidden>Tap the photo to pick up a colour</div>
      </div>
      <div class="tools">
      <nav class="tabs" role="tablist">
        <button data-tab="move" class="on">Move</button>
        <button data-tab="pose">Pose</button>
        <button data-tab="paint">Paint</button>
        <button data-tab="finish">Finish</button>
      </nav>
      <div class="panel" data-panel></div>
      </div>
    </section>`);
  const canvas = el.querySelector("[data-view]");
  const panel = el.querySelector("[data-panel]");
  const poseTab = el.querySelector('[data-tab="pose"]');
  const syncTabs = () => { poseTab.hidden = fig.kind === "avatar"; };
  syncTabs();

  const sample = (wx, wy) => {
    const c = compose(img, body ? [body] : []);
    const x = Math.round(wx), y = Math.round(wy);
    const d = c.getContext("2d").getImageData(Math.max(0, x - 2), Math.max(0, y - 2), 5, 5).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  };
  const rgb = () => hsvToRgb(...st.hsv);
  const encodePaint = () => (fig.kind === "snoo" ? tex.toDataURL("image/png") : tex.toDataURL("image/jpeg", 0.88));
  const saveDraft = () => ls.set(draftKey, { fig, paint: encodePaint(), metal: st.metal, rough: st.rough, hsv: st.hsv, brush: st.brush });
  let draftTimer = 0;
  const changed = () => { bodyDirty = true; vp.invalidate(); clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 600); };

  let last = null, moveFrom = null;
  const paintTo = (wx, wy) => {
    const [lx, ly] = toLocal(fig, wx, wy);
    const m = texMap(fig);
    const p = [m.u(lx), m.v(ly)];
    tctx.strokeStyle = tctx.fillStyle = hex(rgb());
    tctx.lineWidth = texLen(fig, st.brush) * 2;
    tctx.lineCap = tctx.lineJoin = "round";
    tctx.beginPath();
    if (last) { tctx.moveTo(last[0], last[1]); tctx.lineTo(p[0], p[1]); tctx.stroke(); }
    else { tctx.arc(p[0], p[1], tctx.lineWidth / 2, 0, Math.PI * 2); tctx.fill(); }
    last = p;
    changed();
  };
  const vp = new Viewport(canvas, {
    draw(ctx, v) {
      ctx.drawImage(img, 0, 0, SCENE_W, SCENE_H);
      if (bodyDirty) { body = renderBody(fig, tex, st); bodyDirty = false; }
      ctx.drawImage(body.canvas, body.x, body.y);
      const lw = 1.5 / v.scale;
      if (st.tool === "move" && !st.dropper) {
        const b = worldBounds(fig);
        ctx.setLineDash([6 / v.scale, 5 / v.scale]);
        ctx.strokeStyle = "rgba(198,255,61,.9)";
        ctx.lineWidth = lw;
        ctx.strokeRect(b.x0 - 4, b.y0 - 4, b.x1 - b.x0 + 8, b.y1 - b.y0 + 8);
        ctx.setLineDash([]);
      }
      if (st.tool === "paint" && st.hover && !st.dropper) {
        ctx.beginPath();
        ctx.arc(st.hover[0], st.hover[1], st.brush, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = lw * 2; ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.lineWidth = lw; ctx.stroke();
      }
    },
    onTap(wx, wy) { if (st.dropper) pick(wx, wy); },
    onDragStart(wx, wy) {
      if (st.dropper) return false;
      if (st.tool === "move") { moveFrom = [wx, wy, fig.x, fig.y]; return true; }
      if (st.tool === "paint") {
        undo.push(tctx.getImageData(0, 0, tex.width, tex.height));
        if (undo.length > 25) undo.shift();
        last = null;
        st.hover = [wx, wy];
        paintTo(wx, wy);
        return true;
      }
      return false;
    },
    onDragMove(wx, wy) {
      if (st.tool === "move" && moveFrom) {
        fig.x = Math.min(SCENE_W, Math.max(0, moveFrom[2] + wx - moveFrom[0]));
        fig.y = Math.min(SCENE_H, Math.max(0, moveFrom[3] + wy - moveFrom[1]));
        changed();
      } else if (st.tool === "paint") {
        st.hover = [wx, wy];
        paintTo(wx, wy);
      }
    },
    onDragEnd() {
      moveFrom = null; last = null;
      el.querySelector("[data-undo]")?.removeAttribute("disabled");
    },
    onDragCancel() {
      if (st.tool === "paint" && undo.length) { tctx.putImageData(undo.pop(), 0, 0); changed(); }
      if (st.tool === "move" && moveFrom) { fig.x = moveFrom[2]; fig.y = moveFrom[3]; changed(); }
      moveFrom = null; last = null;
    },
    onHover(wx, wy) { st.hover = wx === null ? null : [wx, wy]; if (st.tool === "paint") vp.invalidate(); },
  });

  const pick = (wx, wy) => {
    const c = sample(wx, wy);
    st.hsv = rgbToHsv(...c);
    setDropper(false);
    if (st.tool === "paint") renderPanel();
    toast(`Picked ${hex(c)}`);
  };
  const setDropper = (on) => {
    st.dropper = on;
    el.querySelector("[data-dropper-hint]").hidden = !on;
    canvas.classList.toggle("dropping", on);
    el.querySelector("[data-dropper]")?.classList.toggle("on", on);
    vp.invalidate();
  };

  el.querySelectorAll("[data-z]").forEach((b) => (b.onclick = () => {
    const z = b.dataset.z;
    if (z === "in") vp.zoomBy(1.4);
    else if (z === "out") vp.zoomBy(1 / 1.4);
    else if (z === "fit") vp.fit();
    else { vp.panOnly = !vp.panOnly; b.classList.toggle("on", vp.panOnly); }
  }));

  const setTool = (t) => {
    if (t === "pose" && fig.kind === "avatar") return;
    st.tool = t;
    setDropper(false);
    el.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    renderPanel();
    vp.invalidate();
  };
  el.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => setTool(b.dataset.tab)));

  const slider = (label, min, max, step, value, fmt, on, cls = "") => {
    const row = h(`<label class="slider ${cls}"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output>${fmt(value)}</output></label>`);
    const input = row.querySelector("input"), out = row.querySelector("output");
    input.oninput = () => { const v = Number(input.value); out.textContent = fmt(v); on(v); };
    return row;
  };
  const sizeToSlider = (s) => Math.log(s / MIN_SIZE) / Math.log(MAX_SIZE / MIN_SIZE);
  const sliderToSize = (t) => MIN_SIZE * Math.pow(MAX_SIZE / MIN_SIZE, t);
  const switchBody = (kind) => {
    if (kind === fig.kind) return;
    if (undo.length && !confirm("Switching bodies wipes your paint. Switch anyway?")) return;
    fig = kind === "avatar" ? avatarFig(fig) : snooFig(fig);
    tex = freshTex();
    tctx = tex.getContext("2d");
    undo.length = 0;
    syncTabs();
    changed();
    renderPanel();
  };

  function renderPanel() {
    panel.replaceChildren();
    if (st.tool === "move") {
      if (avatar) {
        const pick = h(`<div class="body-pick"><span>Body</span><button class="btn small ${fig.kind === "snoo" ? "on" : ""}" data-k="snoo">Snoo (3D)</button><button class="btn small ${fig.kind === "avatar" ? "on" : ""}" data-k="avatar">My avatar</button></div>`);
        pick.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => switchBody(b.dataset.k)));
        panel.append(pick);
      } else {
        panel.append(h(`<p class="tip">You're hiding as Snoo, Reddit's base avatar. Pose it, turn it, then paint it to vanish.</p>`));
      }
      panel.append(
        h(`<p class="tip">Drag anywhere on the photo to move yourself. Far away = smaller.</p>`),
        slider("Size", 0, 1, 0.001, sizeToSlider(fig.size), (t) => `${Math.round(sliderToSize(t))}px`, (t) => { fig.size = sliderToSize(t); changed(); }),
        ...(fig.kind === "snoo" ? [slider("Face", -180, 180, 1, Math.round(((fig.yaw ?? 0) * 180) / Math.PI), (v) => `${v}°`, (v) => { fig.yaw = (v * Math.PI) / 180; changed(); })] : []),
        slider("Tilt", -180, 180, 1, Math.round((fig.rot * 180) / Math.PI), (v) => `${v}°`, (v) => { fig.rot = (v * Math.PI) / 180; changed(); }),
      );
      const row = h(`<div class="actions"><button class="btn small" data-flip>Flip ⇋</button><button class="btn small" data-upright>Stand up straight</button></div>`);
      row.querySelector("[data-flip]").onclick = () => { fig.flip = !fig.flip; changed(); };
      row.querySelector("[data-upright]").onclick = () => { fig.rot = 0; changed(); renderPanel(); };
      panel.append(row);
    } else if (st.tool === "pose") {
      const wheel = h(`<div class="pose-wheel"></div>`);
      for (const id of POSE_IDS) {
        const b = h(`<button class="pose ${fig.pose === id ? "on" : ""}" title="${esc(POSES[id].hint)}"><canvas width="80" height="80"></canvas><span>${POSES[id].label}</span></button>`);
        const icon = renderBody({ kind: "snoo", pose: id, yaw: 0.45, x: 40, y: 47, size: 70, rot: 0, flip: false }, null);
        b.querySelector("canvas").getContext("2d").drawImage(icon.canvas, icon.x, icon.y);
        b.onclick = () => { fig.pose = id; changed(); renderPanel(); };
        wheel.append(b);
      }
      panel.append(wheel, h(`<p class="tip">${esc(POSES[fig.pose].hint)} Paint stays where it is on screen if you change pose or turn, so pose first.</p>`));
    } else if (st.tool === "paint") {
      const c = rgb();
      const top = h(`
        <div class="paint-top">
          <span class="swatch big-swatch" style="background:${hex(c)}"></span>
          <button class="btn small ${st.dropper ? "on" : ""}" data-dropper>Dropper</button>
          <button class="btn small" data-undo ${undo.length ? "" : "disabled"}>Undo</button>
          <button class="btn small" data-reset>Clear</button>
        </div>`);
      top.querySelector("[data-dropper]").onclick = () => setDropper(!st.dropper);
      top.querySelector("[data-undo]").onclick = () => { if (undo.length) { tctx.putImageData(undo.pop(), 0, 0); changed(); renderPanel(); } };
      top.querySelector("[data-reset]").onclick = () => {
        undo.push(tctx.getImageData(0, 0, tex.width, tex.height));
        tctx.clearRect(0, 0, tex.width, tex.height);
        tctx.drawImage(freshTex(), 0, 0);
        changed();
        renderPanel();
      };
      const sw = top.querySelector(".swatch");
      const refreshSw = () => { sw.style.background = hex(rgb()); sat.style.setProperty("--track", `linear-gradient(90deg, ${hex(hsvToRgb(st.hsv[0], 0, st.hsv[2]))}, ${hex(hsvToRgb(st.hsv[0], 1, st.hsv[2]))})`); val.style.setProperty("--track", `linear-gradient(90deg, #000, ${hex(hsvToRgb(st.hsv[0], st.hsv[1], 1))})`); };
      const hue = slider("Hue", 0, 360, 1, Math.round(st.hsv[0]), (v) => `${v}°`, (v) => { st.hsv[0] = v; refreshSw(); }, "hue");
      const sat = slider("Saturation", 0, 100, 1, Math.round(st.hsv[1] * 100), (v) => `${v}`, (v) => { st.hsv[1] = v / 100; refreshSw(); });
      const val = slider("Value", 0, 100, 1, Math.round(st.hsv[2] * 100), (v) => `${v}`, (v) => { st.hsv[2] = v / 100; refreshSw(); });
      const brush = slider("Brush", 2, 48, 1, st.brush, (v) => `${v}px`, (v) => { st.brush = v; vp.invalidate(); });
      const themeRow = h(`<div class="theme"><span>Theme</span><div class="theme-swatches"></div><button class="btn small" data-save title="Save colour to theme">+ Save</button></div>`);
      const box = themeRow.querySelector(".theme-swatches");
      for (let i = 0; i < THEME_SLOTS; i++) {
        const col = theme[i];
        const b = h(`<button class="swatch ${col ? "" : "open-slot"}" ${col ? `style="background:${col}"` : "disabled"} aria-label="Theme colour ${i + 1}"></button>`);
        if (col) b.onclick = () => { const n = parseInt(col.slice(1), 16); st.hsv = rgbToHsv(n >> 16, (n >> 8) & 255, n & 255); renderPanel(); };
        box.append(b);
      }
      themeRow.querySelector("[data-save]").onclick = () => {
        theme = [hex(rgb()), ...theme.filter((x) => x !== hex(rgb()))].slice(0, THEME_SLOTS);
        ls.set(`theme:${S.num}`, theme);
        renderPanel();
      };
      panel.append(top, hue, sat, val, brush, themeRow, h(`<p class="tip">Paint over yourself. Keys: hold Space for the dropper, [ ] brush size, Ctrl+Z undo.</p>`));
      refreshSw();
    } else {
      panel.append(
        slider("Metallic", 0, 100, 1, Math.round(st.metal * 100), (v) => `${v}`, (v) => { st.metal = v / 100; changed(); }),
        slider("Roughness", 0, 100, 1, Math.round(st.rough * 100), (v) => `${v}`, (v) => { st.rough = v / 100; changed(); }),
        h(`<p class="tip">Shiny surfaces (glass, metal, wet stone) want some Metallic. Brick, bark, carpet and gravel want Roughness. Matte walls want neither.</p>`),
      );
    }
  }
  renderPanel();

  const keys = (e) => {
    if (e.target.closest?.("input")) return;
    if (e.code === "Space" && e.type === "keydown" && !e.repeat) { e.preventDefault(); setDropper(true); }
    if (e.code === "Space" && e.type === "keyup") { e.preventDefault(); if (st.dropper && st.hover) pick(...st.hover); setDropper(false); }
    if (e.type !== "keydown") return;
    if (e.key === "[") { st.brush = Math.max(2, st.brush - 2); if (st.tool === "paint") renderPanel(); vp.invalidate(); }
    if (e.key === "]") { st.brush = Math.min(48, st.brush + 2); if (st.tool === "paint") renderPanel(); vp.invalidate(); }
    if (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey) && undo.length) { tctx.putImageData(undo.pop(), 0, 0); changed(); }
    if (e.key.toLowerCase() === "r") setTool("pose");
    if (e.key.toLowerCase() === "f") setTool("paint");
  };
  addEventListener("keydown", keys);
  addEventListener("keyup", keys);

  let submitting = false;
  const clock = el.querySelector("[data-clock]");
  const tick = () => {
    const left = started + PREP_MS - Date.now();
    clock.textContent = fmtClock(left);
    clock.classList.toggle("low", left < 30000);
    if (left <= 0 && !submitting) lockIn(true);
  };
  const timer = setInterval(tick, 250);
  tick();

  async function lockIn(auto) {
    if (submitting) return;
    if (!auto) {
      const ok = await new Promise((resolve) => {
        const { el: m, close } = modal(`<h2>Lock in?</h2><p>Once you lock in you can't move or repaint, and other Redditors start looking for you.</p>
          <div class="actions"><button class="btn big hider" data-yes>Lock in</button><button class="btn ghost-btn" data-close>Keep painting</button></div>`, { onClose: () => resolve(false) });
        m.querySelector("[data-yes]").onclick = () => { resolve(true); close(); };
      });
      if (!ok) return;
    }
    submitting = true;
    clearInterval(timer);
    let paint = encodePaint();
    if (paint.length > PAINT_MAX) {
      const webp = tex.toDataURL("image/webp", 0.85);
      paint = webp.startsWith("data:image/webp") ? webp : tex.toDataURL("image/jpeg", 0.7);
    }
    const { mask: _m, aspect: _a, ...send } = fig;
    try {
      await api("submit", { ...send, paint, metal: st.metal, rough: st.rough });
      ls.del(draftKey);
      ls.del(prepKey);
      await refresh();
      lockedIn(auto);
    } catch (err) {
      submitting = false;
      toast(err.message);
      if (auto) setTimeout(() => lockIn(true), 2500);
    }
  }
  el.querySelector("[data-done]").onclick = () => lockIn(false);

  screen(el, () => {
    clearInterval(timer);
    vp.destroy();
    removeEventListener("keydown", keys);
    removeEventListener("keyup", keys);
    if (!submitting) saveDraft();
  });
}

function lockedIn(auto) {
  let going = false;
  const { el, close } = modal(`
        <h2>${auto ? "Time's up! You're hidden." : "You're hidden."}</h2>
    <p>Now it's your turn. You get three other Redditors' hides and ${FIND_MS / 1000} seconds to find each one.</p>
    <div class="actions"><button class="btn big hunter" data-go>Find them</button><button class="btn ghost-btn" data-close>Later</button></div>`,
    { onClose: () => { if (!going) home(); } });
  el.querySelector("[data-go]").onclick = () => { going = true; close(); findHub(); };
}

// ---------- finding: three hides at a time ----------
async function findHub(fresh = false) {
  let data;
  try {
    data = await api(`ballot${fresh ? "?fresh=1" : ""}`);
  } catch (e) {
    toast(e.message);
    if (app.querySelector(".editor")) home();
    return;
  }
  const img = await loadImage(sceneSrc());
  const el = h(`
    <section class="hub">
      <div class="phase-bar"><span class="phase hunter">Find them</span><span class="muted">${esc(S.scene.title)}</span><button class="btn small" data-home>Back</button></div>
      <p class="lede">${data.record ? `Pick a hide. You get <b>${FIND_MS / 1000} seconds</b> and one go at each.` : "Practice: these finds don't count."}</p>
      <div class="ballot" data-cards></div>
      <div class="actions" data-more></div>
    </section>`);
  el.querySelector("[data-home]").onclick = async () => { await refresh(); home(); };
  const cardsBox = el.querySelector("[data-cards]");
  if (!data.cards.length) {
    cardsBox.append(h(`<p class="empty">Nobody else is hiding here yet. Check back soon${S.entry ? ", or dare the comments to find you" : ""}.</p>`));
  }
  for (const [i, c] of data.cards.entries()) {
    if (c.status === "new") {
      const card = h(`<button class="ballot-card new"><span class="q">?</span><b>Hider ${i + 1}</b><span>Tap to start the clock</span></button>`);
      card.onclick = () => findAttempt(img, c.id, data.record);
      cardsBox.append(card);
    } else if (c.status === "skipped" || !c.hide) {
      cardsBox.append(h(`<div class="ballot-card done skipped"><span class="q">–</span><b>Hider ${i + 1}</b><span>Left before the end</span></div>`));
    } else {
      const card = h(`<button class="ballot-card done ${c.status}"><span class="thumb"></span><b>u/${esc(c.username ?? "someone")}</b><span>${c.status === "found" ? `Found in ${secs(c.found)}` : "Got away"}</span></button>`);
      bodyOf(c.hide).then((b) => card.querySelector(".thumb").append(compose(img, [b], { crop: cropAround(c.hide), out: [240, 240], rings: [ringLayer(c.hide, c.status === "found" ? "#ff5c8a" : "#c6ff3d", 3)] })));
      card.onclick = async () => revealModal(img, c.hide, await bodyOf(c.hide), c.username);
      cardsBox.append(card);
    }
  }
  const allDone = data.cards.length > 0 && data.cards.every((c) => c.status !== "new");
  const more = el.querySelector("[data-more]");
  if (allDone) {
    if (data.more || !data.record) {
      const b = h(`<button class="btn big hunter">Three more</button>`);
      b.onclick = () => findHub(true);
      more.append(b);
    } else {
      more.append(h(`<p class="muted">You've looked for everyone hiding here so far. More people will hide through the day.</p>`));
    }
  }
  const tb = h(`<button class="btn">Today's top hides</button>`);
  tb.onclick = () => boards();
  more.append(tb);
  screen(el);
}

async function findAttempt(img, id, record) {
  let att;
  try {
    att = await api("find-start", { id });
  } catch (e) {
    toast(e.message);
    findHub();
    return;
  }
  const hd = att.hide;
  const body = await bodyOf(hd);
  const shots = [];
  const fx = [];
  let t0 = 0, over = false, lastShot = -1e9, ring = null;

  const el = h(`
    <section class="huntscreen">
      <div class="phase-bar">
        <span class="phase hunter">Finding</span>
        <span class="clock" data-clock>${fmtClock(att.limit)}</span>
        <span class="found" data-shots>0 shots</span>
      </div>
      <div class="view-wrap">
        <canvas class="view hunting" data-view></canvas>
        <div class="zoom">
          <button data-z="in" aria-label="Zoom in">+</button>
          <button data-z="out" aria-label="Zoom out">−</button>
          <button data-z="fit" aria-label="Fit">⤢</button>
        </div>
        <div class="pump" data-pump></div>
        <div class="release" data-release>
          <p>Someone is hiding in this photo.</p>
          <p class="muted">Tap where they are. Pinch or scroll to zoom, drag to look around. You have ${att.limit / 1000} seconds.${record ? "" : " (Practice: doesn't count.)"}</p>
          <button class="btn big hunter" data-go>Start</button>
        </div>
      </div>
      <div class="panel" data-after></div>
    </section>`);
  const canvas = el.querySelector("[data-view]");
  const clock = el.querySelector("[data-clock]");
  const pump = el.querySelector("[data-pump]");

  const vp = new Viewport(canvas, {
    draw(ctx, v) {
      ctx.drawImage(img, 0, 0, SCENE_W, SCENE_H);
      ctx.drawImage(body.canvas, body.x, body.y);
      if (ring) ctx.drawImage(ring.canvas, ring.x, ring.y);
      const now = performance.now();
      for (const f of fx) {
        const a = (now - f.at) / f.life;
        if (a >= 1) continue;
        ctx.fillStyle = `rgba(255,240,200,${0.9 * (1 - a)})`;
        for (const [px, py] of f.pellets) { ctx.beginPath(); ctx.arc(px, py, 2.2 / Math.sqrt(v.zoom), 0, Math.PI * 2); ctx.fill(); }
        ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - a)})`;
        ctx.lineWidth = 1.5 / v.scale;
        ctx.beginPath(); ctx.arc(f.x, f.y, 6 + a * 22, 0, Math.PI * 2); ctx.stroke();
      }
      while (fx.length && performance.now() - fx[0].at > fx[0].life) fx.shift();
      if (fx.length) v.invalidate();
    },
    onTap(wx, wy) {
      if (!t0 || over) return;
      const now = performance.now();
      if (now - lastShot < PUMP_MS) return;
      lastShot = now;
      const i = shots.length;
      shots.push({ x: Math.round(wx * 10) / 10, y: Math.round(wy * 10) / 10, t: Math.round(now - t0) });
      fx.push({ x: wx, y: wy, pellets: pellets(wx, wy, i), at: now, life: 700 });
      pump.classList.remove("go"); void pump.offsetWidth; pump.classList.add("go");
      el.querySelector("[data-shots]").textContent = plural(shots.length, "shot");
      vp.invalidate();
      if (shotHits(hd, wx, wy, i)) { navigator.vibrate?.(40); finish(); }
    },
  });
  el.querySelectorAll("[data-z]").forEach((b) => (b.onclick = () => {
    const z = b.dataset.z;
    if (z === "in") vp.zoomBy(1.4); else if (z === "out") vp.zoomBy(1 / 1.4); else vp.fit();
  }));

  let timer = 0;
  el.querySelector("[data-go]").onclick = () => {
    el.querySelector("[data-release]").remove();
    t0 = performance.now();
    timer = setInterval(() => {
      const left = att.limit - (performance.now() - t0);
      clock.textContent = fmtClock(left);
      clock.classList.toggle("low", left < 10000);
      if (left <= 0) finish();
    }, 200);
  };

  async function finish() {
    if (over) return;
    over = true;
    clearInterval(timer);
    let res;
    try {
      res = await api("find-result", { findId: att.findId, shots });
    } catch (e) {
      toast(e.message);
      res = { found: null, username: null };
    }
    const got = res.found != null;
    ring = ringLayer(hd, got ? "#ff5c8a" : "#c6ff3d", 4);
    clock.textContent = got ? "FOUND" : "TIME";
    const b = worldBounds(hd);
    vp.focus((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, Math.min(3, SCENE_H / Math.max(140, (b.y1 - b.y0) * 2.4)));
    const st = res.stats;
    const box = el.querySelector("[data-after]");
    box.replaceChildren(h(`<div>
      <h2>${got ? `Found u/${esc(res.username ?? "someone")} in ${secs(res.found)}!` : `u/${esc(res.username ?? "someone")} got away.`}</h2>
      ${st && st.attempts ? `<p class="muted">${st.attempts - st.found} of ${plural(st.attempts, "finder")} missed them today.</p>` : ""}
      <div class="actions"><button class="btn big hunter" data-back>Back to your three</button><button class="btn ghost-btn" data-flag>Report hide</button></div>
    </div>`));
    box.querySelector("[data-back]").onclick = () => findHub();
    box.querySelector("[data-flag]").onclick = async () => {
      if (!confirm("Report this hide as offensive or broken? Hides with enough reports are removed.")) return;
      try { await api("flag", { id: hd.id }); toast("Reported. Thanks."); } catch (e) { toast(e.message); }
    };
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  screen(el, () => { clearInterval(timer); vp.destroy(); });
}

// ---------- leaderboard: the least-found hides ----------
async function boards() {
  let data;
  try { data = await api(`top?num=${S.num}`); } catch (e) { toast(e.message); return; }
  const img = await loadImage(sceneSrc());
  const el = h(`
    <section class="boards">
      <div class="phase-bar"><span class="phase">${S.open ? "Today's top hides" : "Final top hides"}</span><button class="btn small" data-home>Back</button></div>
      <div class="podium" data-podium></div>
      <div class="rows" data-rows></div>
      <p class="muted small">Ranked by how rarely each hide was found: the share of finders who ran out of time. Ties go to whoever took longer to find.</p>
    </section>`);
  el.querySelector("[data-home]").onclick = home;
  const podium = el.querySelector("[data-podium]");
  const rows = el.querySelector("[data-rows]");
  const list = data.ranked;
  if (!list.length) podium.append(h(`<p class="empty">Nobody has been looked for yet.</p>`));
  const medal = ["1st", "2nd", "3rd"];
  for (const [i, it] of list.entries()) {
    const hd = it.hide, st = it.stats;
    const missed = `${st.attempts - st.found} of ${st.attempts} missed`;
    const body = await bodyOf(hd);
    if (i < 3) {
      const card = h(`<button class="podium-card p${i + 1}"><span class="thumb"></span><span class="medal">${medal[i]}</span><b>u/${esc(it.username ?? "someone")}</b><span>${missed}</span></button>`);
      card.querySelector(".thumb").append(compose(img, [body], { crop: cropAround(hd), out: [260, 260] }));
      card.onclick = () => revealModal(img, hd, body, it.username);
      podium.append(card);
    } else {
      const row = h(`<button class="row"><span class="rank">${i + 1}</span><span class="thumb"></span><span class="who"><b>u/${esc(it.username ?? "someone")}</b><span>${missed}</span></span></button>`);
      row.querySelector(".thumb").append(compose(img, [body], { crop: cropAround(hd), out: [120, 120] }));
      row.onclick = () => revealModal(img, hd, body, it.username);
      rows.append(row);
    }
  }
  screen(el);
}

function revealModal(img, hd, body, username) {
  const { el } = modal(`<h2>u/${esc(username ?? "someone")}</h2><p class="muted">Tap the picture to show or hide the outline.</p><canvas class="reveal"></canvas><div class="actions"><button class="btn" data-close>Close</button></div>`, { cls: "wide" });
  const c = el.querySelector("canvas");
  const ring = ringLayer(hd, "#c6ff3d", 4);
  let on = true;
  const draw = () => {
    const src = compose(img, [body], { crop: cropAround(hd), rings: on ? [ring] : [], out: [600, 600] });
    c.width = 600; c.height = 600;
    c.getContext("2d").drawImage(src, 0, 0);
  };
  c.onclick = () => { on = !on; draw(); };
  draw();
}

document.getElementById("btn-help")?.addEventListener("click", () => {
  const src = document.getElementById("how-to");
  modal(`${src.innerHTML}<div class="actions"><button class="btn" data-close>Got it</button></div>`, { cls: "wide how-pop" });
});
document.getElementById("btn-boards")?.addEventListener("click", () => S && boards());

boot();
