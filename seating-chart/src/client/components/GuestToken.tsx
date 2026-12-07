import { memo, type ReactNode } from 'react';
import type { Guest, Look } from '../../shared/puzzle';
import type { Mood } from '../../shared/rules';

const SKINS = ['#F3D7C2', '#E5B894', '#C98E62', '#9A6440', '#6A4129'];
const INK = '#4A3743';

export type FaceMood = Mood | 'party' | 'calm';

interface Props {
  guest: Guest;
  mood: FaceMood;
  /** Unit vector toward whoever this guest is looking at. */
  gaze?: { x: number; y: number } | null;
  size: number;
}

const hairLayers = (look: Look, id: string): { back: ReactNode; front: ReactNode } => {
  const c = look.hairColor;
  const clip = `url(#head-${id})`;
  const cap = (y: number) => <rect x="20" y="16" width="60" height={y - 16} fill={c} clipPath={clip} />;
  switch (look.hair) {
    case 'bald':
      return { back: null, front: <path d="M40 30 Q46 26 52 28" stroke="#fff" strokeOpacity="0.5" strokeWidth="2.5" fill="none" strokeLinecap="round" /> };
    case 'buzz':
      return { back: null, front: cap(33) };
    case 'part':
      return {
        back: null,
        front: (
          <g>
            {cap(35)}
            <path d="M28 40 Q34 24 54 24 Q40 28 36 42 Z" fill={c} />
          </g>
        ),
      };
    case 'bob':
      return {
        back: <rect x="24" y="30" width="52" height="34" rx="12" fill={c} />,
        front: (
          <g>
            {cap(37)}
            <path d="M26 46 Q26 26 50 23 Q36 30 34 48 Z" fill={c} />
          </g>
        ),
      };
    case 'bun':
      return {
        back: <circle cx="50" cy="19" r="9" fill={c} stroke={INK} strokeWidth="2" />,
        front: cap(35),
      };
    case 'long':
      return {
        back: <rect x="23" y="30" width="54" height="50" rx="14" fill={c} />,
        front: (
          <g>
            {cap(34)}
            <path d="M50 22 Q66 26 72 46 L76 46 Q74 22 50 22 Z" fill={c} />
          </g>
        ),
      };
    case 'curly':
      return {
        back: (
          <g fill={c}>
            <circle cx="27" cy="44" r="7" />
            <circle cx="73" cy="44" r="7" />
          </g>
        ),
        front: (
          <g fill={c}>
            {[28, 36, 44, 52, 60, 68, 72].map((x, i) => (
              <circle key={i} cx={x} cy={i % 2 ? 26 : 30} r="7" />
            ))}
          </g>
        ),
      };
    case 'spiky':
      return { back: null, front: <path d="M26 38 L30 22 L36 30 L42 18 L48 28 L54 16 L60 28 L66 20 L70 30 L75 26 L74 38 Z" fill={c} /> };
    case 'mohawk':
      return { back: null, front: <rect x="44" y="10" width="12" height="26" rx="5" fill={c} stroke={INK} strokeWidth="1.5" /> };
    case 'afro':
      return { back: <circle cx="50" cy="40" r="33" fill={c} />, front: cap(30) };
    case 'pony':
      return {
        back: <ellipse cx="77" cy="44" rx="7" ry="14" fill={c} transform="rotate(-15 77 44)" />,
        front: cap(36),
      };
    case 'baby':
      return { back: null, front: <path d="M50 22 q-6 -6 0 -9 q7 -1 5 6" stroke={c} strokeWidth="3" fill="none" strokeLinecap="round" /> };
    case 'beanie':
      return {
        back: null,
        front: (
          <g>
            <path d="M25 38 Q25 14 50 14 Q75 14 75 38 Z" fill={c} stroke={INK} strokeWidth="2" />
            <rect x="23" y="33" width="54" height="8" rx="3" fill={c} stroke={INK} strokeWidth="2" />
            <circle cx="50" cy="12" r="5" fill="#FFF6E3" stroke={INK} strokeWidth="2" />
          </g>
        ),
      };
    case 'cap':
      return {
        back: null,
        front: (
          <g>
            <path d="M26 38 Q26 16 50 16 Q74 16 74 38 Z" fill={c} stroke={INK} strokeWidth="2" />
            <path d="M60 36 L86 38 Q84 42 72 42 L60 41 Z" fill={c} stroke={INK} strokeWidth="2" />
          </g>
        ),
      };
    case 'top':
      return {
        back: null,
        front: (
          <g>
            {cap(32)}
            <rect x="34" y="3" width="32" height="24" rx="2" fill={INK} />
            <rect x="34" y="20" width="32" height="4" fill="#D9643A" />
            <rect x="26" y="25" width="48" height="5" rx="2" fill={INK} />
          </g>
        ),
      };
    case 'bowl':
      return { back: null, front: <path d="M25 42 Q25 18 50 18 Q75 18 75 42 L75 40 L25 40 Z" fill={c} /> };
    case 'horns':
      return {
        back: null,
        front: (
          <g>
            {cap(34)}
            <path d="M33 28 L28 12 L40 24 Z" fill="#EFE6D2" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
            <path d="M67 28 L72 12 L60 24 Z" fill="#EFE6D2" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
          </g>
        ),
      };
    case 'ears':
    case 'goat':
      return { back: null, front: null };
  }
};

const Eyes = ({ mood, gaze }: { mood: FaceMood; gaze: { x: number; y: number } | null }) => {
  const gx = (gaze?.x ?? 0) * 2.6;
  const gy = (gaze?.y ?? 0) * 2;
  if (mood === 'happy' || mood === 'party') {
    return (
      <g stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round">
        <path d="M37 48 Q41 43 45 48" />
        <path d="M55 48 Q59 43 63 48" />
      </g>
    );
  }
  return (
    <g>
      <ellipse cx="41" cy="47" rx="4.2" ry={mood === 'sweaty' ? 5 : 4.2} fill="#fff" stroke={INK} strokeWidth="1.6" />
      <ellipse cx="59" cy="47" rx="4.2" ry={mood === 'sweaty' ? 5 : 4.2} fill="#fff" stroke={INK} strokeWidth="1.6" />
      <circle cx={41 + gx} cy={47 + gy} r="2.2" fill={INK} />
      <circle cx={59 + gx} cy={47 + gy} r="2.2" fill={INK} />
    </g>
  );
};

const Brows = ({ mood }: { mood: FaceMood }) => {
  if (mood === 'angry')
    return (
      <g stroke={INK} strokeWidth="3" strokeLinecap="round">
        <path d="M35 38 L46 42" />
        <path d="M65 38 L54 42" />
      </g>
    );
  if (mood === 'sweaty')
    return (
      <g stroke={INK} strokeWidth="2.4" strokeLinecap="round">
        <path d="M35 40 L45 37" />
        <path d="M65 40 L55 37" />
      </g>
    );
  return null;
};

const Mouth = ({ mood }: { mood: FaceMood }) => {
  switch (mood) {
    case 'party':
      return <path d="M41 56 Q50 58 59 56 Q57 67 50 67 Q43 67 41 56 Z" fill={INK} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />;
    case 'happy':
      return <path d="M42 57 Q50 64 58 57" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />;
    case 'angry':
      return <path d="M43 62 Q50 56 57 62" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />;
    case 'sweaty':
      return <path d="M42 60 q4 -3 8 0 t8 0" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />;
    case 'calm':
      return <path d="M44 59 L56 59" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />;
  }
};

const Accessory = ({ look }: { look: Look }) => {
  switch (look.acc) {
    case 'glasses':
      return (
        <g stroke={INK} strokeWidth="1.8" fill="none">
          <circle cx="41" cy="47" r="7" />
          <circle cx="59" cy="47" r="7" />
          <path d="M48 47 L52 47" />
        </g>
      );
    case 'shades':
      return (
        <g fill={INK}>
          <rect x="33" y="42" width="15" height="9" rx="3" />
          <rect x="52" y="42" width="15" height="9" rx="3" />
          <rect x="47" y="44" width="6" height="2" />
        </g>
      );
    case 'monocle':
      return (
        <g stroke="#E0A93B" strokeWidth="2" fill="none">
          <circle cx="59" cy="47" r="7" />
          <path d="M66 50 Q70 60 66 70" strokeWidth="1.2" />
        </g>
      );
    case 'beard':
      return <path d="M30 52 Q32 74 50 75 Q68 74 70 52 Q66 66 50 66 Q34 66 30 52 Z" fill={look.hairColor} />;
    case 'mustache':
      return <path d="M41 56 Q46 52 50 55 Q54 52 59 56 Q54 59 50 57 Q46 59 41 56 Z" fill={look.hairColor} stroke={INK} strokeWidth="1" />;
    case 'bow':
      return (
        <g fill="#D9643A" stroke={INK} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M50 80 L40 75 L40 85 Z" />
          <path d="M50 80 L60 75 L60 85 Z" />
          <circle cx="50" cy="80" r="2.4" />
        </g>
      );
    case 'tie':
      return <path d="M47 75 L53 75 L55 92 L50 97 L45 92 Z" fill="#D9643A" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />;
    case 'pearls':
      return (
        <g fill="#FFF6E3" stroke={INK} strokeWidth="1">
          {[36, 41, 46, 50, 54, 59, 64].map((x, i) => (
            <circle key={i} cx={x} cy={74 + Math.abs(3 - i) * -0.9 + 3} r="2.2" />
          ))}
        </g>
      );
    case 'earring':
      return <circle cx="26" cy="54" r="2.6" fill="#E0A93B" stroke={INK} strokeWidth="1" />;
    case 'headphones':
      return (
        <g>
          <path d="M24 46 Q24 18 50 18 Q76 18 76 46" stroke={INK} strokeWidth="3.5" fill="none" />
          <rect x="19" y="40" width="9" height="15" rx="3" fill="#D9643A" stroke={INK} strokeWidth="1.8" />
          <rect x="72" y="40" width="9" height="15" rx="3" fill="#D9643A" stroke={INK} strokeWidth="1.8" />
        </g>
      );
    case 'pacifier':
      return (
        <g>
          <circle cx="50" cy="60" r="6" fill="#D9643A" stroke={INK} strokeWidth="1.6" />
          <circle cx="50" cy="60" r="2" fill="#FFF6E3" />
        </g>
      );
    case 'veil':
      return <path d="M24 30 Q50 6 76 30 L84 78 Q50 70 16 78 Z" fill="#FFFFFF" fillOpacity="0.55" stroke={INK} strokeOpacity="0.35" strokeWidth="1" />;
    case 'crown':
      return <path d="M34 26 L36 12 L43 20 L50 9 L57 20 L64 12 L66 26 Z" fill="#E0A93B" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />;
    case 'flower':
      return (
        <g>
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cx={70 + 4 * Math.cos((a * Math.PI) / 180)} cy={28 + 4 * Math.sin((a * Math.PI) / 180)} r="3.4" fill="#D9643A" stroke={INK} strokeWidth="0.8" />
          ))}
          <circle cx="70" cy="28" r="2.4" fill="#E0A93B" />
        </g>
      );
    case 'scarf':
      return <path d="M30 72 Q50 82 70 72 L72 79 Q50 89 28 79 Z" fill="#E0A93B" stroke={INK} strokeWidth="1.5" />;
    case 'collar':
      return (
        <g>
          <path d="M32 72 Q50 80 68 72 L68 77 Q50 85 32 77 Z" fill="#D9643A" stroke={INK} strokeWidth="1.5" />
          <circle cx="50" cy="83" r="3" fill="#E0A93B" stroke={INK} strokeWidth="1" />
        </g>
      );
    default:
      return null;
  }
};

const Animal = ({ look, mood, gaze }: { look: Look; mood: FaceMood; gaze: { x: number; y: number } | null }) => {
  const goat = look.hair === 'goat';
  const fur = look.hairColor;
  return (
    <g>
      {goat ? (
        <g>
          <path d="M34 26 L24 10 L42 22 Z" fill="#EFE6D2" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
          <path d="M66 26 L76 10 L58 22 Z" fill="#EFE6D2" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="22" cy="40" rx="10" ry="5" fill={fur} stroke={INK} strokeWidth="2" transform="rotate(20 22 40)" />
          <ellipse cx="78" cy="40" rx="10" ry="5" fill={fur} stroke={INK} strokeWidth="2" transform="rotate(-20 78 40)" />
        </g>
      ) : (
        <g>
          <ellipse cx="26" cy="44" rx="8" ry="15" fill="#5A4030" stroke={INK} strokeWidth="2" transform="rotate(15 26 44)" />
          <ellipse cx="74" cy="44" rx="8" ry="15" fill="#5A4030" stroke={INK} strokeWidth="2" transform="rotate(-15 74 44)" />
        </g>
      )}
      <circle cx="50" cy="46" r="23" fill={fur} stroke={INK} strokeWidth="2.4" />
      <ellipse cx="50" cy="58" rx="11" ry="8" fill="#FFF6E3" stroke={INK} strokeWidth="1.8" />
      <ellipse cx="50" cy="54" rx="4" ry="3" fill={INK} />
      {goat && <path d="M46 68 Q50 78 54 68" fill="#FFF6E3" stroke={INK} strokeWidth="1.5" />}
      <g transform="translate(0 -4)">
        <Eyes mood={mood} gaze={gaze} />
        <Brows mood={mood} />
      </g>
      {(mood === 'party' || mood === 'happy') && <path d="M48 63 Q50 68 52 63" fill="#D9643A" stroke={INK} strokeWidth="1.2" />}
    </g>
  );
};

export const GuestFace = memo(function GuestFace({ guest, mood, gaze = null, size }: Props) {
  const id = `g${guest.id}-${guest.name.length}-${size | 0}`;
  const look = guest.look;
  const animal = look.hair === 'ears' || look.hair === 'goat';
  const skin = SKINS[look.skin] ?? SKINS[1]!;
  const { back, front } = animal ? { back: null, front: null } : hairLayers(look, id);
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <clipPath id={`disc-${id}`}>
          <circle cx="50" cy="50" r="47" />
        </clipPath>
        <clipPath id={`head-${id}`}>
          <circle cx="50" cy="46" r="24" />
        </clipPath>
      </defs>
      <g clipPath={`url(#disc-${id})`}>
        <rect width="100" height="100" fill="#FFF6E3" />
        {look.acc === 'veil' && <Accessory look={look} />}
        {back}
        <path d="M14 104 Q16 72 50 70 Q84 72 86 104 Z" fill={look.shirt} stroke={INK} strokeWidth="2.4" />
        {animal ? (
          <Animal look={look} mood={mood} gaze={gaze} />
        ) : (
          <g>
            <circle cx="50" cy="46" r="24" fill={skin} stroke={INK} strokeWidth="2.4" />
            {front}
            {(mood === 'angry' || mood === 'sweaty') && <circle cx="34" cy="56" r="4" fill="#D9643A" fillOpacity="0.28" />}
            {(mood === 'angry' || mood === 'sweaty') && <circle cx="66" cy="56" r="4" fill="#D9643A" fillOpacity="0.28" />}
            <Eyes mood={mood} gaze={gaze} />
            <Brows mood={mood} />
            <Mouth mood={mood} />
            {look.acc !== 'veil' && <Accessory look={look} />}
          </g>
        )}
        {animal && look.acc === 'collar' && <Accessory look={look} />}
      </g>
      {mood === 'sweaty' && (
        <path d="M76 26 Q71 34 73 38 Q76 42 79 38 Q81 34 76 26 Z" fill="#9CC8D8" stroke={INK} strokeWidth="1.6" className="sc-sweat" />
      )}
    </svg>
  );
});
