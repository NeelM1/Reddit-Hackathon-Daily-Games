import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Check,
  ChevronsLeft,
  ChevronsUp,
  Grid3x3,
  Link,
  Merge,
  MoveHorizontal,
  MoveVertical,
  PackageCheck,
  PanelBottom,
  PanelTop,
  Scan,
  SquareDashed,
  Unlink,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { PackItem } from '../../shared/items';
import { describe, type Constraint, type RuleStatus, type Seg } from '../../shared/engine/constraints';

export const ruleIcon = (c: Constraint): LucideIcon => {
  switch (c.type) {
    case 'ALL_PLACED':
      return PackageCheck;
    case 'NO_SEALED_GAP':
      return SquareDashed;
    case 'REACH_EDGE':
      return { top: ArrowUpToLine, bottom: ArrowDownToLine, left: ArrowLeftToLine, right: ArrowRightToLine }[c.edge];
    case 'TOUCH_BOTH':
      return Merge;
    case 'MUST_TOUCH':
      return Link;
    case 'MUST_NOT_TOUCH':
      return Unlink;
    case 'ABOVE':
      return ChevronsUp;
    case 'LEFT_OF':
      return ChevronsLeft;
    case 'ORIENTATION':
      return c.dir === 'horizontal' ? MoveHorizontal : MoveVertical;
    case 'REGION_ROWS':
      return c.region === 'top' ? PanelTop : PanelBottom;
    case 'CORNER':
      return Scan;
    case 'SAME_ROW_OR_COL':
      return Grid3x3;
    case 'MAX_TOUCHING':
      return Users;
  }
};

export const Segs = ({ segs }: { segs: readonly Seg[] }) => (
  <>
    {segs.map((s, i) =>
      s.b ? (
        <strong key={i} className="font-semibold text-ink">
          {s.t}
        </strong>
      ) : (
        <span key={i}>{s.t}</span>
      ),
    )}
  </>
);

const StatusDot = ({ status, square }: { status: RuleStatus; square: boolean }) => {
  const shape = square ? 'rounded-[5px]' : 'rounded-full';
  if (status === 'satisfied')
    return (
      <span className={`grid size-[22px] shrink-0 place-items-center bg-forest text-cream ${shape} animate-pop`}>
        <Check size={14} strokeWidth={3} />
      </span>
    );
  if (status === 'violated')
    return (
      <span className={`grid size-[22px] shrink-0 place-items-center bg-brick text-cream ${shape} animate-pop`}>
        <X size={14} strokeWidth={3} />
      </span>
    );
  return <span className={`size-[22px] shrink-0 border-[1.5px] border-ink-faint/70 bg-cream ${shape}`} />;
};

interface Props {
  items: readonly PackItem[];
  constraints: readonly Constraint[];
  statuses: readonly RuleStatus[];
}

export const Rules = ({ items, constraints, statuses }: Props) => {
  const [help, setHelp] = useState<number | null>(null);
  return (
    <ol className="flex flex-col gap-1" aria-label="Packing rules">
      {constraints.map((c, i) => {
        const text = describe(c, items);
        const Icon = ruleIcon(c);
        const status = statuses[i] ?? 'pending';
        return (
          <li
            key={i}
            className={`relative flex items-center gap-2.5 rounded-xl px-1.5 py-1 transition-colors md:gap-3 md:px-2 md:py-2 ${
              status === 'violated' ? 'bg-brick-soft/60' : ''
            }`}
          >
            <StatusDot status={status} square={c.type === 'ALL_PLACED'} />
            <Icon size={20} strokeWidth={1.6} className="shrink-0 text-ink-soft" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-ink-soft md:text-[14px]">
              <Segs segs={text.rule} />
            </p>
            {c.type !== 'ALL_PLACED' && (
              <button
                type="button"
                className="grid size-[22px] shrink-0 place-items-center rounded-full border border-ink-faint/60 font-mono text-[11px] text-ink-faint transition-colors hover:border-ink-soft hover:text-ink"
                aria-label={`Explain: ${text.help}`}
                aria-expanded={help === i}
                onClick={() => setHelp(help === i ? null : i)}
                onMouseEnter={() => setHelp(i)}
                onMouseLeave={() => setHelp((h) => (h === i ? null : h))}
                onBlur={() => setHelp((h) => (h === i ? null : h))}
              >
                ?
              </button>
            )}
            {help === i && (
              <div
                role="tooltip"
                className="absolute right-0 top-full z-30 mt-1 w-64 animate-rise rounded-xl bg-ink px-3 py-2.5 text-[13px] leading-snug text-cream shadow-lg"
              >
                {text.help}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
};
