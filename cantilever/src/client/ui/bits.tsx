import type { ReactNode } from 'react';
import { MATERIALS, type MaterialId, type ShapeId } from '../../shared/shapes';
import { shapePath } from '../game/render';

/** A queue block drawn as a tiny elevation. */
export const ShapeIcon = ({ s, m, size = 26, dim = false }: { s: ShapeId; m: MaterialId; size?: number; dim?: boolean }) => {
  const p = shapePath(s, size - 4);
  return (
    <svg width={size} height={size} viewBox={`${-(size - p.w) / 2} ${-(size - p.h) / 2} ${size} ${size}`} aria-hidden style={{ opacity: dim ? 0.55 : 1 }}>
      <path d={p.d} fill={MATERIALS[m].fill} stroke="#1E1E1E" strokeWidth={1.25} strokeLinejoin="round" />
    </svg>
  );
};

export const Cell = ({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) => (
  <div className={`flex min-w-0 flex-col justify-center px-[10px] py-[6px] ${className}`}>
    <span className="tb-label">{label}</span>
    <div className="min-w-0 text-[15px] font-semibold leading-tight">{children}</div>
  </div>
);

export const recordHolder = (u: string | null): string => (u ? `u/${u}` : 'the drafting office');
