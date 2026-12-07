type ConceptCardProps = {
  left: string;
  right: string;
  paletteIndex?: number;
};

const PALETTES = [
  { left: '#9282ab', right: '#7cc7b4' },
  { left: '#e0563f', right: '#a5cfe3' },
  { left: '#efa93f', right: '#8fa8d6' },
];

export const ConceptCard = ({
  left,
  right,
  paletteIndex = 0,
}: ConceptCardProps) => {
  const palette = PALETTES[Math.abs(paletteIndex) % PALETTES.length] ?? {
    left: '#9282ab',
    right: '#7cc7b4',
  };
  return (
    <div className="flex overflow-hidden rounded-lg shadow-[0_5px_0_rgba(0,0,0,0.35)]">
      <div
        className="flex min-w-0 flex-1 flex-col items-center gap-1 px-2 py-3"
        style={{ backgroundColor: palette.left }}
      >
        <span className="text-board-deep text-lg leading-none font-black">
          ←
        </span>
        <span className="text-board-deep text-center text-xs font-bold break-words">
          {left}
        </span>
      </div>
      <div
        className="flex min-w-0 flex-1 flex-col items-center gap-1 px-2 py-3"
        style={{ backgroundColor: palette.right }}
      >
        <span className="text-board-deep text-lg leading-none font-black">
          →
        </span>
        <span className="text-board-deep text-center text-xs font-bold break-words">
          {right}
        </span>
      </div>
    </div>
  );
};
