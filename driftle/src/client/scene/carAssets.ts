import * as THREE from 'three';

const RANK_COLORS = ['#facc15', '#e2e8f0', '#f59e0b'];

/** Dark pill billboard: `USERNAME #RANK`. */
export const nametagTexture = (username: string, rank: number, self: boolean): { texture: THREE.CanvasTexture; aspect: number } => {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const name = (self ? 'YOUR PB' : username).toUpperCase().slice(0, 16);
  const rankText = `#${rank}`;
  const h = 64;
  const font = '800 34px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  let w = 200;
  if (ctx) {
    ctx.font = font;
    w = Math.ceil(ctx.measureText(name).width + ctx.measureText(` ${rankText}`).width + 44);
  }
  canvas.width = w;
  canvas.height = h;
  if (ctx) {
    ctx.font = font;
    ctx.fillStyle = self ? 'rgba(8, 47, 73, 0.9)' : 'rgba(15, 23, 42, 0.86)';
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, (h - 4) / 2);
    ctx.fill();
    if (self) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.textBaseline = 'middle';
    ctx.fillStyle = self ? '#a5f3fc' : '#f8fafc';
    ctx.fillText(name, 22, h / 2 + 2);
    const nameW = ctx.measureText(`${name} `).width;
    ctx.fillStyle = RANK_COLORS[rank - 1] ?? '#94a3b8';
    ctx.fillText(rankText, 22 + nameW, h / 2 + 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return { texture, aspect: w / h };
};

/** Soft round blob shadow shared by every car. */
let shadowTex: THREE.CanvasTexture | null = null;
export const blobShadowTexture = (): THREE.CanvasTexture => {
  if (shadowTex) return shadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  shadowTex = new THREE.CanvasTexture(canvas);
  return shadowTex;
};
