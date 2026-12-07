import { useEffect, useRef } from 'react';
import { foundationTop, type Blueprint } from '../../shared/blueprints';
import { towerHeight, type PlacedBlock } from '../../shared/shapes';
import { SAGE_DARK, drawBlock, drawDatum, drawFoundation, drawLevel, drawRuler, drawSheet, drawSilhouette, type Camera } from '../game/render';

/** A still drawing of a blueprint (feed card): foundation, record silhouette, your best tower. */
export const StaticScene = ({ bp, record, mine, inset = 0 }: { bp: Blueprint; record: PlacedBlock[] | null; mine: PlacedBlock[] | null; inset?: number }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const top = Math.max(foundationTop(bp), towerHeight(record ?? []), towerHeight(mine ?? []), bp.par) + 1;
      const avail = Math.max(80, r.height - inset);
      const scale = Math.min((r.width - 34) / 17, (avail - 16) / (top + 1.2));
      const c: Camera = { scale, ox: 34 + (r.width - 34) / 2, oy: avail - 1.2 * scale };
      drawSheet(ctx, c, r.width, r.height);
      if (record) drawSilhouette(ctx, c, record);
      drawFoundation(ctx, c, bp, bp.foundation.flatMap((f) => (f.kind === 'seesaw' ? [{ x: f.x, y: -(f.top + f.h / 2), a: 0, w: f.w, h: f.h }] : [])));
      if (mine) for (const b of mine) drawBlock(ctx, c, b);
      drawDatum(ctx, c, r.width, r.height);
      drawLevel(ctx, c, r.width, bp.par, `par ${bp.par.toFixed(1)}m`, SAGE_DARK, { dash: [2, 4] });
      drawRuler(ctx, c, r.height);
    };
    draw();
    void document.fonts?.ready.then(draw);
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [bp, record, mine, inset]);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />;
};
