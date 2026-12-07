// Draws hider bodies: the player's Reddit avatar (a silhouette mask + painted texture) or,
// for players without one, a plain white mannequin built from capsules.
// Bodies render at scene resolution (one pixel per photo pixel), so zooming in never shows
// more detail on a body than on the photo around it.
import { TEX_HALF, TEX_PX, isAvatar, onAvatar, poseCapsules, toLocal, worldBounds } from "../shared/figure";
import { SNOO_HALF, snooBase, snooRay } from "../shared/snoo";

export const BODY_WHITE = "#f1f1ee";
/** How much the mannequin's roundness darkens its edges. */
const SHADE = 0.2;

/** Texture layout for a body: size in pixels and local -> texture mapping. */
export function texMap(fig) {
  if (fig.kind === "snoo") {
    const k = TEX_PX / (2 * SNOO_HALF);
    return { w: TEX_PX, h: TEX_PX, k, u: (lx) => (lx + SNOO_HALF) * k, v: (ly) => (ly + SNOO_HALF) * k, alpha: true };
  }
  if (isAvatar(fig)) {
    const h = TEX_PX, w = Math.max(8, Math.round(TEX_PX * fig.aspect));
    return { w, h, k: TEX_PX, u: (lx) => (lx + fig.aspect / 2) * TEX_PX, v: (ly) => (ly + 0.5) * TEX_PX };
  }
  const k = TEX_PX / (2 * TEX_HALF);
  return { w: TEX_PX, h: TEX_PX, k, u: (lx) => (lx + TEX_HALF) * k, v: (ly) => (ly + TEX_HALF) * k };
}

/** A paint texture canvas for a body, plain white (or the avatar art when given). */
export function blankTexture(fig, avatarImg = null) {
  const m = texMap(fig);
  const c = document.createElement("canvas");
  c.width = m.w;
  c.height = m.h;
  const ctx = c.getContext("2d");
  if (m.alpha) return c; // Snoo: paint is a transparent layer over the model's own colours
  ctx.fillStyle = BODY_WHITE;
  ctx.fillRect(0, 0, m.w, m.h);
  if (avatarImg) ctx.drawImage(avatarImg, 0, 0, m.w, m.h);
  return c;
}

/** Loads a saved paint (data URL) into a texture canvas. Broken paint falls back to grey. */
export function textureFrom(dataUrl, fig) {
  const c = blankTexture(fig);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(c);
    };
    img.onerror = () => {
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#8a8a86";
      ctx.fillRect(0, 0, c.width, c.height);
      resolve(c);
    };
    img.src = dataUrl;
  });
}

/** World length -> texture length for a figure. */
export const texLen = (fig, w) => (w / fig.size) * texMap(fig).k;

const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/**
 * Renders a body to its own canvas positioned in world space.
 * Returns { canvas, x, y } where (x, y) is the canvas's top-left in scene pixels.
 * `tint` [r,g,b] draws a flat silhouette instead (pose icons, outlines).
 */
export function renderBody(fig, tex, opts = {}) {
  if (fig.kind === "snoo") return renderSnoo(fig, tex, opts);
  const { metal = 0, rough = 0, tint = null } = opts;
  const b = worldBounds(fig);
  const x0 = Math.floor(b.x0) - 1, y0 = Math.floor(b.y0) - 1;
  const w = Math.max(1, Math.ceil(b.x1) - x0 + 1), h = Math.max(1, Math.ceil(b.y1) - y0 + 1);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const out = ctx.createImageData(w, h);
  const o = out.data;
  const avatar = isAvatar(fig);
  const caps = avatar ? null : poseCapsules(fig.pose);
  const m = texMap(fig);
  const td = tex ? tex.getContext("2d").getImageData(0, 0, m.w, m.h).data : null;
  const size = fig.size;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const wx = x0 + px + 0.5, wy = y0 + py + 0.5;
      const [lx, ly] = toLocal(fig, wx, wy);
      let cover, lit = 1;
      if (avatar) {
        // 2x2 supersampling of the silhouette mask for soft edges
        cover = 0;
        for (const [ox, oy] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
          const [sx, sy] = toLocal(fig, wx + ox, wy + oy);
          if (onAvatar(fig.aspect, fig.mask, sx, sy)) cover += 0.25;
        }
      } else {
        let sd = Infinity;
        lit = 0;
        for (let i = 0; i < caps.length; i++) {
          const c = caps[i];
          const vx = c.bx - c.ax, vy = c.by - c.ay;
          const len2 = vx * vx + vy * vy;
          let t = len2 ? ((lx - c.ax) * vx + (ly - c.ay) * vy) / len2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = lx - (c.ax + vx * t), dy = ly - (c.ay + vy * t);
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d - c.r < sd) sd = d - c.r;
          const q = d / c.r;
          if (q < 1 && 1 - q * q > lit) lit = 1 - q * q;
        }
        cover = Math.min(1, Math.max(0, -sd * size + 0.5));
      }
      if (cover <= 0) continue;
      let r, g, bl;
      if (tint) {
        [r, g, bl] = tint;
      } else {
        let u = Math.floor(m.u(lx)), v = Math.floor(m.v(ly));
        u = u < 0 ? 0 : u >= m.w ? m.w - 1 : u;
        v = v < 0 ? 0 : v >= m.h ? m.h - 1 : v;
        const k = (v * m.w + u) * 4;
        r = td[k]; g = td[k + 1]; bl = td[k + 2];
        const shade = (avatar ? 1 : 1 - SHADE * (1 - Math.sqrt(lit))) * (1 - metal * 0.28);
        const grain = 1 + (hash(u, v) - 0.5) * rough * 0.5;
        const spec = metal * Math.pow(avatar ? 0.6 : lit, 6) * 150;
        r = r * shade * grain + spec;
        g = g * shade * grain + spec;
        bl = bl * shade * grain + spec;
      }
      const j = (py * w + px) * 4;
      o[j] = r; o[j + 1] = g; o[j + 2] = bl; o[j + 3] = cover * 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return { canvas, x: x0, y: y0 };
}

/* ───────── Snoo: ray-traced 3D model ───────── */

const LIGHT = (() => { const v = [-0.45, -0.62, 0.64]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
const HALF = (() => { const v = [LIGHT[0], LIGHT[1], LIGHT[2] + 1]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
const gcache = new Map();

/** Per-pixel geometry for a posed, placed Snoo: coverage, base colour, lighting, texture coords. */
function snooGeometry(fig) {
  const key = `${fig.pose}|${fig.yaw ?? 0}|${fig.size}|${fig.rot}|${fig.flip}|${fig.x}|${fig.y}`;
  const hit = gcache.get(key);
  if (hit) return hit;
  const b = worldBounds(fig);
  const x0 = Math.floor(b.x0) - 1, y0 = Math.floor(b.y0) - 1;
  const w = Math.max(1, Math.ceil(b.x1) - x0 + 1), h = Math.max(1, Math.ceil(b.y1) - y0 + 1);
  const n = w * h;
  const g = { x0, y0, w, h, cover: new Float32Array(n), base: new Uint8Array(n * 3), lit: new Float32Array(n), spec: new Float32Array(n), uv: new Int16Array(n * 2) };
  const m = texMap(fig);
  const yaw = fig.yaw ?? 0;
  const offs = [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]];
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i = py * w + px;
      let cover = 0, first = null, fl = null;
      for (const [ox, oy] of offs) {
        const [lx, ly] = toLocal(fig, x0 + px + 0.5 + ox, y0 + py + 0.5 + oy);
        const r = snooRay(fig.pose, yaw, lx, ly);
        if (r) { cover += 0.25; if (!first) { first = r; fl = [lx, ly]; } }
      }
      if (!first) continue;
      g.cover[i] = cover;
      const c = snooBase(first);
      g.base[i * 3] = c[0]; g.base[i * 3 + 1] = c[1]; g.base[i * 3 + 2] = c[2];
      const nn = first.n;
      const lam = Math.max(0, nn[0] * LIGHT[0] + nn[1] * LIGHT[1] + nn[2] * LIGHT[2]);
      g.lit[i] = 0.6 + 0.4 * lam;
      g.spec[i] = Math.pow(Math.max(0, nn[0] * HALF[0] + nn[1] * HALF[1] + nn[2] * HALF[2]), 28);
      g.uv[i * 2] = Math.max(0, Math.min(m.w - 1, Math.floor(m.u(fl[0]))));
      g.uv[i * 2 + 1] = Math.max(0, Math.min(m.h - 1, Math.floor(m.v(fl[1]))));
    }
  }
  if (gcache.size > 24) gcache.delete(gcache.keys().next().value);
  gcache.set(key, g);
  return g;
}

function renderSnoo(fig, tex, { metal = 0, rough = 0, tint = null } = {}) {
  const g = snooGeometry(fig);
  const canvas = document.createElement("canvas");
  canvas.width = g.w;
  canvas.height = g.h;
  const ctx = canvas.getContext("2d");
  const out = ctx.createImageData(g.w, g.h);
  const o = out.data;
  const m = texMap(fig);
  const td = tex ? tex.getContext("2d").getImageData(0, 0, m.w, m.h).data : null;
  for (let i = 0; i < g.w * g.h; i++) {
    const cover = g.cover[i];
    if (!cover) continue;
    let r, gg, bl;
    if (tint) {
      [r, gg, bl] = tint;
    } else {
      r = g.base[i * 3]; gg = g.base[i * 3 + 1]; bl = g.base[i * 3 + 2];
      const u = g.uv[i * 2], v = g.uv[i * 2 + 1];
      if (td) {
        const k = (v * m.w + u) * 4, a = td[k + 3] / 255;
        if (a) { r = r * (1 - a) + td[k] * a; gg = gg * (1 - a) + td[k + 1] * a; bl = bl * (1 - a) + td[k + 2] * a; }
      }
      const shade = g.lit[i] * (1 - metal * 0.3) * (1 + (hash(u, v) - 0.5) * rough * 0.5);
      const sp = metal * g.spec[i] * 210;
      r = r * shade + sp; gg = gg * shade + sp; bl = bl * shade + sp;
    }
    const j = i * 4;
    o[j] = r; o[j + 1] = gg; o[j + 2] = bl; o[j + 3] = cover * 255;
  }
  ctx.putImageData(out, 0, 0);
  return { canvas, x: g.x0, y: g.y0 };
}

/** A coloured ring hugging the body's outline. Returns { canvas, x, y } in world space. */
export function ringLayer(fig, color, widthPx = 3) {
  const hexToRgb = (c) => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const sil = renderBody(fig, null, { tint: hexToRgb(color) });
  const pad = Math.ceil(widthPx) + 2;
  const c = document.createElement("canvas");
  c.width = sil.canvas.width + pad * 2;
  c.height = sil.canvas.height + pad * 2;
  const ctx = c.getContext("2d");
  for (let a = 0; a < 16; a++) {
    const t = (a / 16) * Math.PI * 2;
    ctx.drawImage(sil.canvas, pad + Math.cos(t) * widthPx, pad + Math.sin(t) * widthPx);
  }
  ctx.globalCompositeOperation = "destination-out";
  ctx.drawImage(sil.canvas, pad, pad);
  return { canvas: c, x: sil.x - pad, y: sil.y - pad };
}
