/**
 * 30 pre-baked vaults. Vault #N holds artifact (N-1) % 30. Each artifact is drawn as inline SVG
 * on a 120×120 canvas in one house style: 2.5px charcoal outline, flat fills from a short palette.
 */
export interface Vault {
  id: number;
  name: string;
  codename: string;
  value: number;
  flavor: string;
  /** Inner SVG markup (no <svg> wrapper). */
  art: string;
}

const SH = '<ellipse cx="60" cy="104" rx="38" ry="5" fill="#1C1E21" opacity=".14" stroke="none"/>';
const spark = (x: number, y: number, s = 5) => `<path d="M${x} ${y - s}v${s * 2}M${x - s} ${y}h${s * 2}" stroke-width="2"/>`;

const RAW: Omit<Vault, 'id'>[] = [
  {
    name: 'The Golden Stapler',
    codename: 'PAPER JAM',
    value: 42_000,
    flavor: 'Has never jammed. Refuses to explain why.',
    art: `${SH}<rect x="18" y="78" width="84" height="16" rx="4" fill="#C89B3C"/>
<path d="M22 76 L96 62 Q103 61 103 68 L103 72 L26 86 Z" fill="#E2B54A"/>
<circle cx="29" cy="81" r="7" fill="#C89B3C"/><path d="M42 72 L90 63" stroke="#F6DE93"/>
<rect x="84" y="86" width="12" height="3" fill="#1C1E21" stroke="none"/>${spark(90, 40)}${spark(30, 52, 3)}`,
  },
  {
    name: 'Cursed Teapot',
    codename: 'EARL GRIM',
    value: 13_666,
    flavor: 'Brews a perfect cup. Whispers while it steeps.',
    art: `${SH}<path d="M28 60 Q12 66 26 86" stroke-width="5"/><path d="M28 60 Q12 66 26 86" stroke="#2E5F5A" stroke-width="2"/>
<path d="M86 70 Q100 66 104 48 L97 46 Q94 58 84 60" fill="#3C7A74"/>
<ellipse cx="58" cy="74" rx="32" ry="26" fill="#3C7A74"/>
<path d="M40 52 Q58 38 76 52 Z" fill="#2E5F5A"/><circle cx="58" cy="41" r="4.5" fill="#C89B3C"/>
<path d="M46 72 l7 3M70 72 l-7 3M50 86 q8 -5 16 0" stroke="#E2DCCF"/>
<path d="M102 38 q-5 -6 0 -12 q5 -6 0 -12" stroke="#9AA0A6"/>`,
  },
  {
    name: 'Quantum Rubber Duck',
    codename: 'SCHRÖDINGER',
    value: 81_000,
    flavor: 'Floating and not floating, until somebody looks.',
    art: `${SH}<ellipse cx="62" cy="80" rx="34" ry="18" fill="#E8C547"/>
<circle cx="52" cy="54" r="17" fill="#E8C547"/><path d="M36 54 L22 58 L36 63 Z" fill="#D9822B"/>
<circle cx="48" cy="50" r="2.5" fill="#1C1E21"/><path d="M70 76 Q82 70 88 78" />
<circle cx="64" cy="48" r="17" stroke-dasharray="4 5" opacity=".45"/>
<ellipse cx="60" cy="70" rx="50" ry="13" stroke="#4C6E8F" stroke-dasharray="5 5" transform="rotate(-16 60 70)"/>
<circle cx="106" cy="56" r="4" fill="#4C6E8F"/>`,
  },
  {
    name: 'First-Edition Brick',
    codename: 'MASONRY',
    value: 1_900_000,
    flavor: 'Signed by the kiln. Spine uncracked.',
    art: `${SH}<path d="M16 62 L76 76 L76 100 L16 86 Z" fill="#B5442E"/>
<path d="M16 62 L46 46 L106 58 L76 76 Z" fill="#CC5A3F"/><path d="M76 76 L106 58 L106 82 L76 100 Z" fill="#8F3422"/>
<ellipse cx="44" cy="60" rx="7" ry="3.5" fill="#8F3422"/><ellipse cx="62" cy="63" rx="7" ry="3.5" fill="#8F3422"/><ellipse cx="80" cy="64" rx="7" ry="3.5" fill="#8F3422"/>
<circle cx="40" cy="80" r="8" fill="#E2B54A"/><path d="M36 87 l-3 10 l5 -3 l3 4 M44 87 l3 10 l-5 -3 l-3 4" fill="#E2B54A"/>`,
  },
  {
    name: 'The Last Floppy Disk',
    codename: 'SAVE AS',
    value: 27_500,
    flavor: "1.44 MB of someone's novel. Chapter 3 is corrupted.",
    art: `${SH}<path d="M24 24 L90 24 L98 32 L98 98 L24 98 Z" fill="#4C6E8F"/>
<rect x="40" y="24" width="40" height="24" fill="#B9BEC3"/><rect x="66" y="29" width="8" height="14" fill="#1C1E21" stroke="none"/>
<rect x="34" y="58" width="54" height="34" fill="#F2EDE2"/><path d="M40 68 h40 M40 76 h30 M40 84 h36" stroke="#9AA0A6" stroke-width="2"/>
<rect x="28" y="88" width="4" height="5" fill="#1C1E21" stroke="none"/>`,
  },
  {
    name: 'Haunted Snow Globe',
    codename: 'FLURRY',
    value: 6_200,
    flavor: "It's snowing inside. It is always snowing inside.",
    art: `${SH}<circle cx="60" cy="52" r="32" fill="#CFE0E4"/>
<path d="M44 78 L44 64 L56 54 L68 64 L68 78" fill="#F2EDE2"/><rect x="52" y="68" width="8" height="10" fill="#8A5A35"/>
<path d="M70 44 q7 -14 14 0 v10 l-3.5 -2.5 l-3.5 2.5 l-3.5 -2.5 l-3.5 2.5 z" fill="#fff"/><circle cx="75" cy="44" r="1.3" fill="#1C1E21" stroke="none"/><circle cx="80" cy="44" r="1.3" fill="#1C1E21" stroke="none"/>
<g fill="#fff" stroke="none"><circle cx="42" cy="38" r="2"/><circle cx="54" cy="30" r="1.6"/><circle cx="38" cy="54" r="1.6"/><circle cx="62" cy="42" r="1.8"/><circle cx="82" cy="66" r="1.6"/></g>
<path d="M30 92 L90 92 L82 78 L38 78 Z" fill="#8A5A35"/>`,
  },
  {
    name: 'Monocle of Mild Suspicion',
    codename: 'HMM',
    value: 18_000,
    flavor: 'Grants +3 to raised-eyebrow checks.',
    art: `${SH}<path d="M28 24 Q52 8 80 22" stroke-width="6"/>
<circle cx="54" cy="58" r="27" fill="#DDE7EA"/><circle cx="54" cy="58" r="22" stroke="#C89B3C" stroke-width="5"/><circle cx="54" cy="58" r="27"/>
<path d="M40 48 Q46 40 56 40" stroke="#fff" stroke-width="3"/>
<path d="M78 72 Q96 84 92 104" stroke="#C89B3C" stroke-width="2.5" stroke-dasharray="3 3"/>`,
  },
  {
    name: 'The Unbent Paperclip',
    codename: 'STRAIGHT ARROW',
    value: 3_450,
    flavor: 'Factory straight. Kept that way by sheer willpower.',
    art: `${SH}<path d="M14 82 Q60 66 106 82 Q110 94 106 98 Q60 112 14 98 Q10 92 14 82Z" fill="#7A2E3A"/>
<path d="M30 92 q4 6 8 0 M82 92 q4 6 8 0" stroke="#C89B3C"/>
<path d="M26 74 L94 62" stroke-width="8"/><path d="M26 74 L94 62" stroke="#C7CCD1" stroke-width="3.5"/>${spark(98, 40)}`,
  },
  {
    name: 'Royal Spork',
    codename: 'PICNIC CROWN',
    value: 56_000,
    flavor: 'Crowned at a picnic in 1847. Never looked back.',
    art: `${SH}<path d="M44 22 L48 10 L54 17 L60 7 L66 17 L72 10 L76 22 Z" fill="#C89B3C"/>
<path d="M45 32 Q44 62 60 62 Q76 62 75 32 L71 28 L68 38 L64 27 L60 38 L56 27 L52 38 L49 28 Z" fill="#E2B54A"/>
<path d="M56 62 L58 102 L62 102 L64 62" fill="#E2B54A"/><circle cx="60" cy="84" r="3.5" fill="#B5442E"/>`,
  },
  {
    name: 'Self-Aware Toaster',
    codename: 'GOLDEN BROWN',
    value: 9_800,
    flavor: 'Pops when it has something to say.',
    art: `${SH}<path d="M38 48 L38 24 Q38 16 47 16 Q56 16 56 24 L56 48" fill="#D9A15A"/>
<rect x="20" y="46" width="80" height="50" rx="13" fill="#B9BEC3"/>
<rect x="34" y="42" width="24" height="7" rx="2" fill="#1C1E21"/><rect x="64" y="42" width="24" height="7" rx="2" fill="#1C1E21"/>
<circle cx="46" cy="68" r="3" fill="#1C1E21" stroke="none"/><circle cx="74" cy="68" r="3" fill="#1C1E21" stroke="none"/><path d="M50 80 Q60 86 70 80"/>
<path d="M100 60 h6 v14 h-6" fill="#2B2D30"/>`,
  },
  {
    name: 'Infinite Ball of Yarn',
    codename: 'LOOSE END',
    value: 72_000,
    flavor: 'Three cats retired trying to find the end.',
    art: `${SH}<path d="M24 30 L78 98 M96 30 L42 98" stroke="#8A5A35" stroke-width="4"/>
<circle cx="58" cy="62" r="30" fill="#B5442E"/>
<path d="M34 48 Q58 66 86 52 M30 64 Q58 82 88 66 M38 84 Q60 72 82 84 M46 34 Q38 62 54 92" stroke="#8F3422"/>
<path d="M86 74 Q106 86 96 98 Q88 108 108 112"/>`,
  },
  {
    name: 'The Unlucky Horseshoe',
    codename: 'SPILLED LUCK',
    value: 777,
    flavor: 'Hung upside down. All the luck fell out.',
    art: `${SH}<path d="M30 90 L30 54 Q30 22 60 22 Q90 22 90 54 L90 90 L76 90 L76 56 Q76 36 60 36 Q44 36 44 56 L44 90 Z" fill="#9AA0A6"/>
<g fill="#1C1E21" stroke="none"><circle cx="37" cy="52" r="2"/><circle cx="40" cy="36" r="2"/><circle cx="83" cy="52" r="2"/><circle cx="80" cy="36" r="2"/></g>
${spark(52, 100, 4)}${spark(68, 108, 3)}<path d="M52 92 v-4 M68 100 v-4" stroke-width="1.5"/>`,
  },
  {
    name: "Grandfather's Pocket Watch",
    codename: 'FOUR MINUTES',
    value: 64_000,
    flavor: 'Runs four minutes fast, on principle.',
    art: `${SH}<circle cx="60" cy="18" r="6"/><rect x="54" y="26" width="12" height="9" rx="2" fill="#C89B3C"/>
<circle cx="60" cy="68" r="33" fill="#E2B54A"/><circle cx="60" cy="68" r="26" fill="#F2EDE2"/>
<path d="M60 46 v5 M60 85 v5 M38 68 h5 M77 68 h5" stroke-width="2"/>
<path d="M60 68 L60 50 M60 68 L73 74" stroke-width="3"/><circle cx="60" cy="68" r="2.5" fill="#1C1E21"/>`,
  },
  {
    name: 'Fossilized Baguette',
    codename: 'CROISSANTACEOUS',
    value: 410_000,
    flavor: 'Late Croissantaceous period. Still crunchy.',
    art: `${SH}<path d="M12 86 L22 50 L100 40 L110 80 Z" fill="#B9AE9C"/>
<path d="M28 76 Q60 50 96 52 Q102 58 94 64 Q62 64 32 82 Z" fill="#D9B27A"/>
<path d="M44 70 l6 -8 M58 64 l6 -8 M72 60 l6 -7 M86 56 l5 -6" stroke="#8A5A35"/>
<path d="M24 60 q4 2 8 0 M90 76 q4 2 8 0" stroke="#8C826F" stroke-width="2"/>`,
  },
  {
    name: 'Diamond-Encrusted Rubber Band',
    codename: 'SNAPBACK',
    value: 120_000,
    flavor: 'Snapped once. The jeweler wept.',
    art: `${SH}<ellipse cx="60" cy="64" rx="40" ry="26" stroke-width="11"/><ellipse cx="60" cy="64" rx="40" ry="26" stroke="#C98B5A" stroke-width="6"/>
<g fill="#CFE6F0"><path d="M20 64 l5 -7 l5 7 l-5 7 Z"/><path d="M90 64 l5 -7 l5 7 l-5 7 Z"/><path d="M55 38 l5 -7 l5 7 l-5 7 Z"/><path d="M55 90 l5 -7 l5 7 l-5 7 Z"/></g>${spark(100, 30)}`,
  },
  {
    name: 'The Original Hot Sauce',
    codename: 'NOPE',
    value: 8_900,
    flavor: "Label reads 'No.' Underlined twice.",
    art: `${SH}<path d="M48 100 L48 54 Q48 46 54 42 L54 28 L66 28 L66 42 Q72 46 72 54 L72 100 Z" fill="#B5442E"/>
<rect x="52" y="16" width="16" height="12" rx="2" fill="#2B2D30"/><rect x="48" y="62" width="24" height="24" fill="#F2EDE2"/>
<text x="60" y="78" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="11" fill="#1C1E21" stroke="none">No.</text>
<path d="M53 81 h14 M53 83.5 h14" stroke-width="1"/>
<path d="M30 70 q-8 -12 2 -22 q0 10 6 12 q0 -8 6 -12 q2 14 -6 22 Z M90 70 q-8 -12 2 -22 q0 10 6 12 q0 -8 6 -12 q2 14 -6 22 Z" fill="#E08E26"/>`,
  },
  {
    name: 'Moon Rock (Gift Shop)',
    codename: 'SOUVENIR',
    value: 14,
    flavor: 'Certificate of authenticity printed on the receipt.',
    art: `${SH}<path d="M22 82 Q16 60 32 48 Q44 34 66 38 Q92 40 98 62 Q104 86 80 94 Q50 102 22 82 Z" fill="#A8ADB2"/>
<circle cx="46" cy="60" r="7" fill="#8E9399"/><circle cx="74" cy="72" r="9" fill="#8E9399"/><circle cx="62" cy="50" r="4" fill="#8E9399"/>
<path d="M88 42 L100 22" stroke-width="1.5"/><path d="M96 10 L112 14 L108 30 L92 26 Z" fill="#F2EDE2"/>
<text x="102" y="24" text-anchor="middle" font-family="monospace" font-size="7" fill="#1C1E21" stroke="none" transform="rotate(14 102 22)">$14</text>`,
  },
  {
    name: 'Pristine Mixtape',
    codename: 'SIDE B',
    value: 33_000,
    flavor: "Side B is just someone saying 'okay, it's recording'.",
    art: `${SH}<rect x="16" y="32" width="88" height="58" rx="5" fill="#E2DCCF"/><rect x="24" y="38" width="72" height="18" fill="#B5442E"/>
<path d="M30 47 h40" stroke="#F2EDE2" stroke-width="2"/><rect x="36" y="60" width="48" height="18" rx="9" fill="#2B2D30"/>
<circle cx="46" cy="69" r="6" fill="#F2EDE2"/><circle cx="74" cy="69" r="6" fill="#F2EDE2"/>
<path d="M30 90 L36 80 L84 80 L90 90" fill="#CFC7B6"/>`,
  },
  {
    name: 'Gilded Rubber Chicken',
    codename: 'MINOR KEY',
    value: 95_000,
    flavor: 'Squeaks in a minor key.',
    art: `${SH}<path d="M16 70 Q34 52 70 56 Q88 58 94 46 L100 50 Q98 66 82 74 Q56 86 22 80 Z" fill="#E2B54A"/>
<circle cx="98" cy="40" r="9" fill="#E2B54A"/><path d="M92 32 q2 -8 6 -2 q3 -8 6 0 q4 -4 4 4" fill="#B5442E"/>
<path d="M106 40 l8 3 l-8 3 Z" fill="#E08E26"/><path d="M96 37 l4 4 M100 37 l-4 4" stroke-width="1.8"/>
<path d="M40 80 l-2 16 M38 96 l-5 4 M38 96 l2 5 M58 80 l2 16 M60 96 l-4 5 M60 96 l5 3" stroke-width="2"/>${spark(30, 40)}`,
  },
  {
    name: 'Ancient Garden Gnome',
    codename: 'BYSTANDER',
    value: 230_000,
    flavor: 'Has watched empires fall. Was not impressed.',
    art: `${SH}<path d="M60 8 L84 50 L36 50 Z" fill="#B5442E"/><path d="M38 76 L36 100 L84 100 L82 76 Z" fill="#4C6E8F"/>
<circle cx="60" cy="56" r="13" fill="#E7B89A"/>
<path d="M40 56 Q42 92 60 94 Q78 92 80 56 Q70 66 60 66 Q50 66 40 56 Z" fill="#F2EDE2"/>
<path d="M52 53 h5 M63 53 h5" stroke-width="2.5"/><circle cx="60" cy="61" r="3.5" fill="#E09A84"/>`,
  },
  {
    name: 'The Typewriter Key Q',
    codename: 'UNDERUSED',
    value: 2_100,
    flavor: 'Least-pressed key in history. Mint condition.',
    art: `${SH}<rect x="56" y="70" width="8" height="30" fill="#9AA0A6"/>
<path d="M28 48 L28 64 Q60 82 92 64 L92 48" fill="#2B2D30"/>
<ellipse cx="60" cy="48" rx="32" ry="13" fill="#F2EDE2"/><ellipse cx="60" cy="48" rx="26" ry="9.5" stroke="#C89B3C" stroke-width="2"/>
<text x="60" y="54" text-anchor="middle" font-family="Georgia,serif" font-size="16" fill="#1C1E21" stroke="none">Q</text>`,
  },
  {
    name: 'Vintage Lava Lamp',
    codename: 'ALMOST TOUCHING',
    value: 11_500,
    flavor: "Its blobs have been 'almost touching' since 1971.",
    art: `${SH}<path d="M48 14 L72 14 L76 26 L44 26 Z" fill="#9AA0A6"/>
<path d="M44 26 L76 26 L86 78 L34 78 Z" fill="#E7A3A0"/>
<path d="M54 36 q8 -6 12 2 q4 10 -6 12 q-10 0 -6 -14 Z" fill="#E08E26"/><path d="M50 72 q0 -10 10 -12 q12 0 12 12 Z" fill="#E08E26"/>
<path d="M34 78 L86 78 L78 104 L42 104 Z" fill="#9AA0A6"/>`,
  },
  {
    name: 'Cosmic Fortune Cookie',
    codename: 'FORESIGHT',
    value: 48_000,
    flavor: "The fortune reads: 'You will crack a safe.'",
    art: `${SH}<path d="M18 74 Q22 40 60 40 Q98 40 102 74 Q84 62 60 82 Q36 62 18 74 Z" fill="#D9A15A"/>
<path d="M60 82 Q58 60 60 44" stroke="#A86F32"/>
<path d="M62 70 L104 88 L100 98 L58 80 Z" fill="#F2EDE2"/><path d="M68 78 l26 11" stroke="#B5442E" stroke-width="1.5" stroke-dasharray="3 2"/>
${spark(24, 26)}${spark(96, 22, 4)}${spark(48, 18, 3)}`,
  },
  {
    name: 'The Millionth Penny',
    codename: 'ONE CENT',
    value: 1_000_000,
    flavor: 'One cent of face value. A million cents of attitude.',
    art: `${SH}<circle cx="60" cy="58" r="40" fill="#B87333"/><circle cx="60" cy="58" r="32" stroke="#8C5424" stroke-width="2"/>
<text x="60" y="72" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="38" fill="#8C5424" stroke="none">1¢</text>
<path d="M36 34 Q44 26 56 24" stroke="#E0A06A" stroke-width="3"/>`,
  },
  {
    name: 'The Key That Opens Nothing',
    codename: 'OPTIMIST',
    value: 66_000,
    flavor: 'Tried on 4,000 locks. Remains optimistic.',
    art: `${SH}<circle cx="34" cy="60" r="20" fill="#C89B3C"/><circle cx="34" cy="60" r="8" fill="#F2EDE2"/>
<path d="M52 55 L104 55 L104 66 L52 66 Z" fill="#C89B3C"/><path d="M84 66 L84 80 L92 80 L92 72 L98 72 L98 66" fill="#C89B3C"/>
<path d="M18 46 q16 -12 32 0" stroke="#E2B54A"/>${spark(100, 34)}`,
  },
  {
    name: 'Opera Glasses of the Phantom',
    codename: 'BOX FIVE',
    value: 29_000,
    flavor: 'Box 5 sold separately.',
    art: `${SH}<path d="M58 64 L96 104" stroke-width="6"/><path d="M58 64 L96 104" stroke="#C89B3C" stroke-width="2.5"/>
<rect x="22" y="40" width="28" height="34" rx="6" fill="#7A2E3A"/><rect x="62" y="40" width="28" height="34" rx="6" fill="#7A2E3A"/>
<rect x="46" y="48" width="20" height="12" fill="#C89B3C"/>
<ellipse cx="36" cy="40" rx="14" ry="5" fill="#C89B3C"/><ellipse cx="76" cy="40" rx="14" ry="5" fill="#C89B3C"/>
<ellipse cx="36" cy="74" rx="14" ry="5" fill="#DDE7EA"/><ellipse cx="76" cy="74" rx="14" ry="5" fill="#DDE7EA"/>`,
  },
  {
    name: 'Mint Game Cartridge',
    codename: 'BLOW ON IT',
    value: 150_000,
    flavor: 'Blown into once. Worked on the first try.',
    art: `${SH}<path d="M24 18 L96 18 L96 98 L88 98 L88 92 L32 92 L32 98 L24 98 Z" fill="#9AA0A6"/>
<path d="M30 26 h60 M30 31 h60" stroke="#7D8389" stroke-width="2"/><rect x="34" y="38" width="52" height="40" fill="#4C6E8F"/>
<path d="M40 70 L52 52 L60 62 L68 50 L80 70 Z" fill="#E2B54A"/><circle cx="72" cy="46" r="4" fill="#F2EDE2"/>`,
  },
  {
    name: 'Space Pen (Used)',
    codename: 'ZERO G',
    value: 19_500,
    flavor: 'Wrote upside down, in orbit: a grocery list.',
    art: `${SH}<path d="M28 92 L84 24 L94 32 L38 100 Z" fill="#C7CCD1"/><path d="M28 92 L38 100 L24 106 Z" fill="#2B2D30"/>
<path d="M84 24 L90 18 L100 26 L94 32" fill="#9AA0A6"/><path d="M80 36 L60 60" stroke="#9AA0A6" stroke-width="4"/>
<ellipse cx="60" cy="62" rx="50" ry="12" stroke="#4C6E8F" stroke-dasharray="4 5" transform="rotate(20 60 62)"/>
${spark(24, 30)}${spark(100, 84, 4)}`,
  },
  {
    name: 'The Crown Jewel Yo-Yo',
    codename: 'WALK THE DOG',
    value: 310_000,
    flavor: 'Walks the dog. The dog is also jeweled.',
    art: `${SH}<path d="M60 10 L60 40" stroke-width="2"/><circle cx="60" cy="8" r="4"/>
<circle cx="60" cy="66" r="32" fill="#B5442E"/><circle cx="60" cy="66" r="24" stroke="#E2B54A" stroke-width="4"/>
<circle cx="60" cy="66" r="6" fill="#E2B54A"/>
<g fill="#CFE6F0"><path d="M60 34 l4 5 l-4 5 l-4 -5 Z"/><path d="M60 88 l4 5 l-4 5 l-4 -5 Z"/><path d="M28 66 l5 -4 l5 4 l-5 4 Z"/><path d="M82 66 l5 -4 l5 4 l-5 4 Z"/></g>`,
  },
  {
    name: 'Bottled Thunderstorm',
    codename: 'DO NOT SHAKE',
    value: 88_000,
    flavor: 'Do not shake. We mean it.',
    art: `${SH}<rect x="50" y="10" width="20" height="14" rx="3" fill="#A86F32"/>
<path d="M52 24 L52 34 Q28 42 28 66 L28 92 Q28 102 38 102 L82 102 Q92 102 92 92 L92 66 Q92 42 68 34 L68 24" fill="#DDE7EA"/>
<path d="M38 60 q0 -10 12 -10 q4 -8 14 -6 q12 0 12 10 q8 2 6 10 Z" fill="#7D8389"/>
<path d="M62 64 L54 78 L62 78 L56 94 L72 74 L64 74 L70 64 Z" fill="#E8C547"/>`,
  },
];

export const VAULTS: readonly Vault[] = RAW.map((v, i) => ({ ...v, id: i }));
export const VAULT_COUNT = VAULTS.length;

export const vaultForNumber = (n: number): Vault => VAULTS[(((n - 1) % VAULT_COUNT) + VAULT_COUNT) % VAULT_COUNT]!;

export const artSvg = (v: Vault): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g fill="none" stroke="#1C1E21" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${v.art}</g></svg>`;

export const formatValue = (n: number): string => `$${n.toLocaleString('en-US')}`;
