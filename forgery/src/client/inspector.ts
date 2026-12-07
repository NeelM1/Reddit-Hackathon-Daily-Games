/**
 * The inspection desk: the artifact, a brass loupe that follows the pointer, a UV lamp with a
 * limited battery, and marks. Clicking places a reticle; "Mark flaw" commits it.
 */
export type Rect = { x: number; y: number; w: number; h: number };
export type MarkView = { x: number; y: number; hit: boolean; cited?: boolean };
export type Reveal = { id: string; reveal: string; uv: boolean; regions: Rect[]; found?: boolean };

export type InspectorOpts = {
  w: number;
  h: number;
  svg: { normal: string; uv: string };
  marks: MarkView[];
  hitRegions?: Rect[];
  done: boolean;
  /** localStorage key for the UV battery. */
  batteryKey: string;
  onTarget?: (has: boolean) => void;
  onUv?: (on: boolean, battery: number) => void;
};

const NS = 'http://www.w3.org/2000/svg';
const ZOOM = 3.2;
export const UV_SECONDS = 30;

/** Gives the loupe's copy of the markup its own ids so the two SVGs don't share references. */
const reId = (svg: string) => svg.replace(/(id="|url\(#|href="#)([nu])/g, '$1L$2');

const store = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};

export class Inspector {
  el: HTMLElement;
  private stage: HTMLDivElement;
  private art: SVGSVGElement;
  private overlay: SVGSVGElement;
  private loupe: HTMLDivElement;
  private loupeSvg: SVGSVGElement;
  private o: InspectorOpts;
  target: { x: number; y: number } | null = null;
  uv = false;
  battery: number;
  private drain: number | null = null;
  private pointerDown = false;
  private touch = false;
  private ro: ResizeObserver;

  constructor(host: HTMLElement, o: InspectorOpts) {
    this.o = o;
    this.battery = Number(store.get(o.batteryKey) ?? UV_SECONDS);
    if (!Number.isFinite(this.battery)) this.battery = UV_SECONDS;
    this.el = document.createElement('div');
    this.el.className = 'stage-wrap';
    this.el.innerHTML = `<div class="stage${o.done ? ' done' : ''}"><svg class="art" viewBox="0 0 ${o.w} ${o.h}" preserveAspectRatio="xMidYMid meet" aria-label="The artifact under inspection"></svg><svg class="overlay" viewBox="0 0 ${o.w} ${o.h}"></svg><div class="loupe"><svg preserveAspectRatio="xMidYMid slice"></svg><div class="cross"></div></div></div><div class="uv-glow"></div>`;
    host.appendChild(this.el);
    this.stage = this.el.querySelector('.stage')!;
    this.art = this.el.querySelector('.art')!;
    this.overlay = this.el.querySelector('.overlay')!;
    this.loupe = this.el.querySelector('.loupe')!;
    this.loupeSvg = this.loupe.querySelector('svg')!;
    this.paint();
    this.drawMarks();
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(host);
    this.fit();
    this.bind();
  }

  destroy() {
    this.ro.disconnect();
    this.setUv(false);
    this.el.remove();
  }

  /** Fits the stage to the available width and a share of the viewport height. */
  fit() {
    const host = this.el.parentElement;
    if (!host) return;
    const cs = getComputedStyle(host);
    const maxW = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const maxH = Math.max(260, window.innerHeight * 0.64);
    const scale = Math.min(maxW / this.o.w, maxH / this.o.h);
    this.stage.style.width = `${Math.floor(this.o.w * scale)}px`;
    this.stage.style.height = `${Math.floor(this.o.h * scale)}px`;
  }

  private paint() {
    const markup = this.uv ? this.o.svg.uv : this.o.svg.normal;
    this.art.innerHTML = markup;
    this.loupeSvg.innerHTML = reId(markup);
    this.stage.classList.toggle('uv', this.uv);
  }

  private scale() {
    return this.stage.clientWidth / this.o.w;
  }

  private toArt(e: PointerEvent) {
    const r = this.stage.getBoundingClientRect();
    const s = r.width / this.o.w;
    return { x: Math.max(0, Math.min(this.o.w, (e.clientX - r.left) / s)), y: Math.max(0, Math.min(this.o.h, (e.clientY - r.top) / s)), px: e.clientX - r.left, py: e.clientY - r.top };
  }

  private showLoupe(x: number, y: number, px: number, py: number) {
    const size = 168;
    const s = this.scale();
    const span = size / (s * ZOOM);
    this.loupeSvg.setAttribute('viewBox', `${x - span / 2} ${y - span / 2} ${span} ${span}`);
    // Touch: float the loupe above the finger so it isn't hidden.
    const lift = this.touch ? size * 0.75 : 0;
    let ly = py - lift;
    if (ly < size / 2 - 40) ly = py + lift;
    this.loupe.style.left = `${px}px`;
    this.loupe.style.top = `${ly}px`;
    this.loupe.classList.add('on');
  }

  private hideLoupe() {
    this.loupe.classList.remove('on');
  }

  private bind() {
    const st = this.stage;
    st.addEventListener('pointerdown', (e) => {
      if (this.o.done) return;
      this.touch = e.pointerType !== 'mouse';
      this.pointerDown = true;
      st.setPointerCapture(e.pointerId);
      const p = this.toArt(e);
      this.showLoupe(p.x, p.y, p.px, p.py);
      if (!this.touch) this.setTarget(p.x, p.y);
    });
    st.addEventListener('pointermove', (e) => {
      const p = this.toArt(e);
      if (e.pointerType === 'mouse' || this.pointerDown) {
        this.touch = e.pointerType !== 'mouse';
        this.showLoupe(p.x, p.y, p.px, p.py);
      }
    });
    const up = (e: PointerEvent) => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      const p = this.toArt(e);
      if (this.touch) {
        this.setTarget(p.x, p.y);
        this.hideLoupe();
      }
    };
    st.addEventListener('pointerup', up);
    st.addEventListener('pointercancel', () => {
      this.pointerDown = false;
      this.hideLoupe();
    });
    st.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.hideLoupe();
    });
  }

  setTarget(x: number, y: number) {
    if (this.o.done) return;
    this.target = { x, y };
    this.drawMarks();
    this.o.onTarget?.(true);
  }

  clearTarget() {
    this.target = null;
    this.drawMarks();
    this.o.onTarget?.(false);
  }

  addMark(m: MarkView, region?: Rect | null) {
    this.o.marks.push(m);
    if (region) (this.o.hitRegions ??= []).push(region);
    this.target = null;
    this.drawMarks();
    this.o.onTarget?.(false);
  }

  finish(reveals: Reveal[], foundIds?: Set<string>) {
    this.o.done = true;
    this.stage.classList.add('done');
    this.target = null;
    this.hideLoupe();
    this.drawMarks(reveals, foundIds);
  }

  canUv() {
    return this.battery > 0.05;
  }

  setUv(on: boolean) {
    if (on && !this.canUv()) on = false;
    if (this.uv === on) return;
    this.uv = on;
    this.paint();
    if (this.drain) {
      clearInterval(this.drain);
      this.drain = null;
    }
    if (on && !this.o.done) {
      let last = performance.now();
      this.drain = window.setInterval(() => {
        const now = performance.now();
        this.battery = Math.max(0, this.battery - (now - last) / 1000);
        last = now;
        store.set(this.o.batteryKey, this.battery.toFixed(2));
        if (this.battery <= 0) this.setUv(false);
        this.o.onUv?.(this.uv, this.battery);
      }, 100);
    }
    this.o.onUv?.(this.uv, this.battery);
  }

  private drawMarks(reveals?: Reveal[], foundIds?: Set<string>) {
    const o: string[] = [];
    const u = this.o.w / 600; // stroke unit relative to artifact size
    if (reveals) {
      reveals.forEach((r, i) => {
        const ok = foundIds?.has(r.id);
        for (const b of r.regions) {
          const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
          o.push(`<ellipse cx="${cx}" cy="${cy}" rx="${b.w / 2 + 10 * u}" ry="${b.h / 2 + 10 * u}" fill="none" stroke="${ok ? '#3f8a4f' : '#b8322a'}" stroke-width="${4 * u}" ${ok ? '' : `stroke-dasharray="${10 * u} ${6 * u}"`}/>`);
        }
        const b = r.regions[0];
        if (b) {
          const lx = Math.min(this.o.w - 18 * u, b.x + b.w + 8 * u), ly = Math.max(18 * u, b.y - 4 * u);
          o.push(`<circle cx="${lx}" cy="${ly}" r="${13 * u}" fill="${ok ? '#3f8a4f' : '#b8322a'}"/><text x="${lx}" y="${ly + 5 * u}" text-anchor="middle" font-family="Special Elite, monospace" font-size="${15 * u}" fill="#fff">${i + 1}</text>`);
        }
      });
    } else {
      for (const r of this.o.hitRegions ?? []) {
        o.push(`<ellipse cx="${r.x + r.w / 2}" cy="${r.y + r.h / 2}" rx="${r.w / 2 + 10 * u}" ry="${r.h / 2 + 10 * u}" fill="none" stroke="#3f8a4f" stroke-width="${4 * u}"/>`);
      }
    }
    for (const m of this.o.marks) {
      if (m.hit) {
        o.push(`<circle cx="${m.x}" cy="${m.y}" r="${11 * u}" fill="${m.cited ? '#d9a520' : '#3f8a4f'}" stroke="#fff" stroke-width="${2.5 * u}"/><path d="M${m.x - 5 * u} ${m.y}l${4 * u} ${4 * u}l${7 * u} ${-8 * u}" fill="none" stroke="#fff" stroke-width="${2.6 * u}" stroke-linecap="round"/>`);
      } else {
        o.push(`<circle cx="${m.x}" cy="${m.y}" r="${11 * u}" fill="#b8322a" stroke="#fff" stroke-width="${2.5 * u}"/><path d="M${m.x - 5 * u} ${m.y - 5 * u}l${10 * u} ${10 * u}M${m.x + 5 * u} ${m.y - 5 * u}l${-10 * u} ${10 * u}" stroke="#fff" stroke-width="${2.6 * u}" stroke-linecap="round"/>`);
      }
    }
    if (this.target) {
      const { x, y } = this.target;
      o.push(`<g stroke="#b8322a" stroke-width="${2.5 * u}" fill="none"><circle cx="${x}" cy="${y}" r="${18 * u}"/><path d="M${x - 30 * u} ${y}h${18 * u}M${x + 12 * u} ${y}h${18 * u}M${x} ${y - 30 * u}v${18 * u}M${x} ${y + 12 * u}v${18 * u}"/></g><circle cx="${x}" cy="${y}" r="${18 * u}" fill="#b8322a" opacity="0.12"/>`);
    }
    this.overlay.innerHTML = o.join('');
  }
}

export { NS };
