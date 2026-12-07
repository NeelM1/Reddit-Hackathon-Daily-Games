/**
 * Turns a Reddit avatar PNG into a hide body: crops it to the visible pixels and builds the
 * bitmask that the server uses for hit checks. Server/harness only (uses pngjs).
 */
import { PNG } from 'pngjs';
import { MASK_H, encodeBase64, maskW } from './figure';

export type Avatar = { png: string; aspect: number; mask: string };

const ALPHA_ON = 96;

export function avatarFromPng(buf: Buffer): Avatar | null {
  const src = PNG.sync.read(buf);
  const { width: W, height: H, data } = src;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (data[(y * W + x) * 4 + 3]! >= ALPHA_ON) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  // Downscale tall avatars so the stored PNG stays small.
  const scale = Math.min(1, 480 / ch);
  const ow = Math.max(1, Math.round(cw * scale)), oh = Math.max(1, Math.round(ch * scale));
  const out = new PNG({ width: ow, height: oh });
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const sx = x0 + Math.min(cw - 1, Math.floor(x / scale)), sy = y0 + Math.min(ch - 1, Math.floor(y / scale));
      const si = (sy * W + sx) * 4, di = (y * ow + x) * 4;
      out.data[di] = data[si]!; out.data[di + 1] = data[si + 1]!; out.data[di + 2] = data[si + 2]!; out.data[di + 3] = data[si + 3]!;
    }
  }
  const aspect = Math.min(2, Math.max(0.25, cw / ch));
  const mw = maskW(aspect);
  const bits = new Uint8Array(Math.ceil((mw * MASK_H) / 8));
  for (let v = 0; v < MASK_H; v++) {
    for (let u = 0; u < mw; u++) {
      const sx = x0 + Math.min(cw - 1, Math.floor(((u + 0.5) / mw) * cw));
      const sy = y0 + Math.min(ch - 1, Math.floor(((v + 0.5) / MASK_H) * ch));
      if (data[(sy * W + sx) * 4 + 3]! >= ALPHA_ON) {
        const i = v * mw + u;
        bits[i >> 3]! |= 1 << (7 - (i & 7));
      }
    }
  }
  return { png: `data:image/png;base64,${PNG.sync.write(out).toString('base64')}`, aspect, mask: encodeBase64(bits) };
}
