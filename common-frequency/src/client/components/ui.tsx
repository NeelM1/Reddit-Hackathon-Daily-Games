import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils';
import { ConceptCard } from './ConceptCard';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'flame' | 'cream' | 'teal' | 'ghost';
};

const TONES = {
  flame: 'bg-flame text-cream hover:bg-flame-dark',
  cream: 'bg-cream text-board-deep hover:bg-white',
  teal: 'bg-teal-hand text-board-deep hover:brightness-105',
  ghost: 'bg-transparent text-cream-dim hover:text-cream shadow-none',
};

export const Button = ({
  tone = 'flame',
  className,
  children,
  ...rest
}: ButtonProps) => (
  <button
    {...rest}
    className={cn(
      'press min-h-11 cursor-pointer rounded-md px-5 py-3 text-base font-black shadow-[0_4px_0_rgba(0,0,0,0.35)] disabled:cursor-default disabled:opacity-50',
      TONES[tone],
      className
    )}
  >
    {children}
  </button>
);

export const Wheel = ({
  dial,
  left,
  right,
  paletteIndex,
}: {
  dial: ReactNode;
  left: string;
  right: string;
  paletteIndex: number;
}) => (
  <div className="flex flex-col">
    {dial}
    <div className="relative z-10 mx-[8%] -mt-3">
      <ConceptCard left={left} right={right} paletteIndex={paletteIndex} />
    </div>
  </div>
);
