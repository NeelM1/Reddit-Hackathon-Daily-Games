import './index.css';
import './splash.css';
import { StrictMode, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';
import { dayNumber, formatClock, formatDay, isDayKey, utcDayKey, type DayKey } from '../shared/date';
import { buildCourse, generateCourse, type Course } from '../shared/course';
import type { InitResponse } from '../shared/api';
import { World } from './scene/World';
import { api } from './state/api';

const postDay = (): DayKey => {
  const d: unknown = context.postData ? Reflect.get(context.postData, 'day') : undefined;
  return isDayKey(d) ? d : utcDayKey();
};

/** Player-built posts carry their hole id; the hole itself arrives with init. */
const isHolePost = (): boolean => {
  const h: unknown = context.postData ? Reflect.get(context.postData, 'hole') : undefined;
  return typeof h === 'string' || new URLSearchParams(location.search).has('hole');
};

/** The feed card: the real island, slowly turning, with one button. */
const Splash = () => {
  const day = postDay();
  const holePost = isHolePost();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<InitResponse | null>(null);
  const hole = data?.hole ?? null;
  const course: Course | null = useMemo(() => (hole ? buildCourse(hole.spec, data?.board ?? 'hole') : holePost ? null : generateCourse(day)), [hole, holePost, day, data?.board]);

  useEffect(() => {
    api.init(true).then(setData, () => setData(null));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !course) return;
    const world = new World(canvas, course, { preview: true, maxDpr: 1.5 });
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      world.resize(r.width, r.height);
    };
    fit();
    window.addEventListener('resize', fit);
    let raf = 0;
    let last = performance.now();
    let tick = 0;
    let visible = true;
    const io = new IntersectionObserver((e) => (visible = e[0]?.isIntersecting ?? true));
    io.observe(canvas);
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (visible) {
        tick += dt * 120;
        world.setMillTick(tick);
        world.render(dt, 0, 0);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('resize', fit);
      world.dispose();
    };
  }, [course]);

  const locked = data?.locked ?? (!holePost && day < utcDayKey());
  const best = data?.best;
  const leader = data?.top[0];
  const play = (e: MouseEvent) => requestExpandedMode(e.nativeEvent, 'game');
  const build = (e: MouseEvent) => requestExpandedMode(e.nativeEvent, 'build');

  return (
    <div className="splash">
      <canvas ref={canvasRef} className="splash-canvas" />
      <div className="splash-top">
        <div className="plate splash-title">
          <div className="eyebrow">{hole ? `By u/${hole.author}` : holePost ? 'Player hole' : `Hole #${dayNumber(day)}`}{course ? ` · par ${course.par}` : ''}</div>
          <h1>{course?.name ?? 'Unrolling the turf…'}</h1>
          <div className="splash-date">{hole ? 'Built by a player' : holePost ? '' : formatDay(day)}</div>
        </div>
        <div className="plate splash-brand">
          <span className="brand-ball" />
          Puttergeist
        </div>
      </div>

      <div className="splash-bottom">
        <div className="plate splash-info">
          <p className="splash-desc">
            {holePost
              ? 'A mini-golf hole built by a player. Fewest strokes wins, and every other golfer’s best round plays beside yours as a ghost.'
              : 'One new mini-golf hole a day. Fewest strokes wins, and every other golfer’s best round plays beside yours as a ghost.'}
          </p>
          <div className="splash-stats num">
            <div>
              <b>{data ? data.total : '–'}</b>
              <span>golfers</span>
            </div>
            <div>
              <b>{data && data.stats.average ? data.stats.average.toFixed(1) : '–'}</b>
              <span>avg strokes</span>
            </div>
            <div>
              <b>{best ? best.strokes : leader ? leader.strokes : '–'}</b>
              <span>{best ? `your best · #${best.rank}` : leader ? `best · u/${leader.username}` : 'best'}</span>
            </div>
            {!holePost && data && data.streak.count > 0 && (
              <div>
                <b>{data.streak.count}🔥</b>
                <span>streak</span>
              </div>
            )}
          </div>
          <button className="btn btn-turf splash-play" onClick={play} disabled={!course}>
            {locked ? 'Play this hole (unranked)' : best ? `Beat your ${best.strokes} · ${formatClock(best.timeMs)}` : 'Tee off'}
          </button>
          <button className="linkish splash-build" onClick={build}>
            or build your own hole
          </button>
        </div>
      </div>
    </div>
  );
};

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
