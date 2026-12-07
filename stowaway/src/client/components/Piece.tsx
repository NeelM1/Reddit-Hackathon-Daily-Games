import type { CSSProperties } from 'react';
import type { PackItem } from '../../shared/items';
import { bbox, rotateShape, type Rotation } from '../../shared/engine/geometry';
import { ItemIcon } from '../lib/icons';

export interface PieceProps {
  item: PackItem;
  rot: Rotation;
  cell: number;
  gap: number;
  /** Visual treatment: normal piece, translucent drop preview, or the solution overlay. */
  variant?: 'solid' | 'ghost-ok' | 'ghost-bad' | 'faded';
  selected?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Draws a polyomino as one soft blob: a rounded tile per cell plus bridges across the gaps
 * between neighbouring cells, so the item reads as a single object with concave corners intact.
 */
export const Piece = ({ item, rot, cell, gap, variant = 'solid', selected, className, style }: PieceProps) => {
  const cells = rotateShape(item.shape, rot);
  const box = bbox(cells);
  const pitch = cell + gap;
  const w = box.w * pitch - gap;
  const h = box.h * pitch - gap;
  const r = Math.max(4, cell * 0.2);
  const has = (rr: number, cc: number) => cells.some(([a, b]) => a === rr && b === cc);

  const rects: { x: number; y: number; w: number; h: number; rx: number }[] = [];
  for (const [rr, cc] of cells) {
    rects.push({ x: cc * pitch, y: rr * pitch, w: cell, h: cell, rx: r });
    if (has(rr, cc + 1)) rects.push({ x: cc * pitch + cell - r, y: rr * pitch, w: gap + 2 * r, h: cell, rx: 0 });
    if (has(rr + 1, cc)) rects.push({ x: cc * pitch, y: rr * pitch + cell - r, w: cell, h: gap + 2 * r, rx: 0 });
    if (has(rr, cc + 1) && has(rr + 1, cc) && has(rr + 1, cc + 1))
      rects.push({ x: cc * pitch + cell - r, y: rr * pitch + cell - r, w: gap + 2 * r, h: gap + 2 * r, rx: 0 });
  }

  // Icon sits on the cell nearest the shape's centroid so L/T shapes never centre on empty space.
  const cy = cells.reduce((s, [a]) => s + a, 0) / cells.length;
  const cx = cells.reduce((s, [, b]) => s + b, 0) / cells.length;
  const anchor = cells.reduce((best, c) =>
    (c[0] - cy) ** 2 + (c[1] - cx) ** 2 < (best[0] - cy) ** 2 + (best[1] - cx) ** 2 ? c : best,
  );
  const solidRect = cells.length === box.w * box.h;
  const blend = solidRect ? 1 : 0.3;
  const iy = (anchor[0] * (1 - blend) + cy * blend) * pitch + cell / 2;
  const ix = (anchor[1] * (1 - blend) + cx * blend) * pitch + cell / 2;
  const thin = Math.min(box.w, box.h);
  // OpenMoji art carries ~10% padding, so icons can be drawn a bit larger than the cell.
  const iconSize = solidRect ? (thin === 1 ? cell * 1.12 : thin * pitch * 0.8) : cell * 1.3;
  // Bars turn their art with them (a baguette lying down); chunky shapes keep art upright.
  const iconRot = solidRect && thin === 1 && cells.length > 1 ? (rot % 2) * 90 : 0;

  const fill =
    variant === 'ghost-ok' ? '#2F6B4F' : variant === 'ghost-bad' ? '#B4533C' : item.color;
  const opacity = variant === 'ghost-ok' || variant === 'ghost-bad' ? 0.32 : variant === 'faded' ? 0.55 : 1;

  return (
    <div className={className} style={{ position: 'relative', width: w, height: h, ...style }}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        <defs>
          <filter id="piece-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="1.2" floodColor="#2c2a26" floodOpacity="0.22" />
          </filter>
        </defs>
        <g fill={fill} opacity={opacity} filter={variant === 'solid' ? 'url(#piece-shadow)' : undefined}>
          {rects.map((q, i) => (
            <rect key={i} x={q.x} y={q.y} width={q.w} height={q.h} rx={q.rx} />
          ))}
        </g>
        {selected && (
          <g fill="none" stroke="#2C2A26" strokeWidth={2} strokeDasharray="5 4">
            {cells.map(([rr, cc]) => (
              <rect key={`${rr}-${cc}`} x={cc * pitch + 2} y={rr * pitch + 2} width={cell - 4} height={cell - 4} rx={r - 2} opacity={0.55} />
            ))}
          </g>
        )}
      </svg>
      {variant !== 'ghost-ok' && variant !== 'ghost-bad' && (
        <div
          style={{
            position: 'absolute',
            left: ix - iconSize / 2,
            top: iy - iconSize / 2,
            width: iconSize,
            height: iconSize,
            transform: `rotate(${iconRot}deg)`,
            opacity: variant === 'faded' ? 0.7 : 1,
            filter: 'drop-shadow(0 1px 0 rgba(255,255,255,0.35))',
            pointerEvents: 'none',
          }}
        >
          <ItemIcon icon={item.icon} size={iconSize} />
        </div>
      )}
    </div>
  );
};
