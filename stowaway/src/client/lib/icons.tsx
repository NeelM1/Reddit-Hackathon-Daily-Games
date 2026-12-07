import { Icon, type IconifyIcon } from '@iconify/react';
import iconData from '../icons.generated.json';

/** Only the icons our catalog uses, bundled at build time (see tools/gen-icons.ts). */
const ICONS = iconData as Record<string, IconifyIcon>;

const FALLBACK: IconifyIcon = {
  body: '<rect x="14" y="14" width="44" height="44" rx="8" fill="none" stroke="#2c2a26" stroke-width="3"/>',
  width: 72,
  height: 72,
};

interface Props {
  icon: string;
  size: number;
  className?: string;
}

/** Passing icon data (not a name) means @iconify/react never touches the network. */
export const ItemIcon = ({ icon, size, className }: Props) => (
  <Icon icon={ICONS[icon] ?? FALLBACK} width={size} height={size} className={className} aria-hidden="true" />
);
