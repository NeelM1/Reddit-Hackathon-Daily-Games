import type { Theme } from '../../shared/course';

export type Palette = {
  ocean: string;
  oceanDeep: string;
  grass: string;
  grassAlt: string;
  fairA: string;
  fairB: string;
  rail: string;
  railTop: string;
  dirt: string;
  rock: string;
  sand: string;
  water: string;
  trees: string[];
  trunk: string;
  snowCaps: boolean;
};

const base = {
  ocean: '#1ea6e0',
  oceanDeep: '#1386c4',
  rail: '#b8722f',
  railTop: '#d08a40',
  dirt: '#8a5a33',
  rock: '#9aa3ab',
  sand: '#ead391',
  water: '#5fd0f2',
  trunk: '#7a4b2a',
};

export const PALETTES: Record<Theme, Palette> = {
  meadow: { ...base, grass: '#7fcf4c', grassAlt: '#72c446', fairA: '#5ccf45', fairB: '#4fc23b', trees: ['#2b8a3e', '#3a9c45', '#237a37'], snowCaps: false },
  autumn: { ...base, grass: '#a5c94b', grassAlt: '#98bd45', fairA: '#5ccf45', fairB: '#4fc23b', trees: ['#e0782a', '#d6a12c', '#c4532b', '#3a9c45'], snowCaps: false },
  blossom: { ...base, grass: '#8ad35a', grassAlt: '#7cc852', fairA: '#5ccf45', fairB: '#4fc23b', trees: ['#f39ac0', '#e7709f', '#fbc4da', '#3a9c45'], snowCaps: false },
  frost: { ...base, ocean: '#2aa9d8', oceanDeep: '#1789bd', grass: '#e6f2ef', grassAlt: '#d7e9e5', fairA: '#59c766', fairB: '#4cb85a', water: '#8fdcf3', trees: ['#2f7d5a', '#2a6f50'], snowCaps: true },
};

/** A stable, friendly colour for a golfer's ghost ball. */
export const ghostColor = (userId: string): string => {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 131 + userId.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue} 85% 62%)`;
};
