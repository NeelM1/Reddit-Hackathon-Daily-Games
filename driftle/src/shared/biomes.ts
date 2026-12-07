import { hashString } from './rng';
import type { DayKey } from './date';

/** Every prop the world builder can place (geometry lives in client/scene/props.ts). */
export const PROP_IDS = [
  // trees
  'pine', 'pineTall', 'pineSmall', 'snowPine', 'snowPineTall', 'oak', 'oakLarge', 'birch',
  'autumnOrange', 'autumnRed', 'autumnYellow', 'palm', 'palmLeaning', 'acacia', 'cherry',
  'cherryLarge', 'willow', 'deadTree', 'deadTreeBlack',
  // desert & plants
  'saguaro', 'barrelCactus', 'pricklyPear', 'bush', 'bushFlower', 'bushDry', 'grassTuft', 'reeds',
  'fern', 'mushroomRed', 'mushroomBrown', 'mushroomGiant', 'pumpkin',
  // otherworldly
  'crystalPurple', 'crystalCyan', 'crystalCluster', 'alienPod',
  // rocks & terrain features
  'boulder', 'boulderLarge', 'rockSpire', 'rockFlat', 'mesa', 'lavaRock', 'iceBlock', 'snowman',
  'log', 'stump', 'bones', 'termiteMound',
  // structures & decor
  'stoneLantern', 'toriiGate', 'beachUmbrella', 'tent', 'cabin', 'campfire', 'windmill',
  'lighthouse', 'buoy', 'boat', 'radioTower', 'bench', 'fence', 'billboard',
  // trackside
  'cone', 'coneTall', 'tireStack', 'barrel', 'hayBale', 'crate', 'barrier', 'chevronL',
  'chevronR', 'lamp', 'flag',
] as const;

export type PropId = (typeof PROP_IDS)[number];

export type Biome = {
  id: string;
  name: string;
  sky: string;
  fog: string;
  sun: string;
  hemiSky: string;
  hemiGround: string;
  /** terrain colors */
  grass: [string, string];
  rock: string;
  sand: string;
  dirt: string;
  snow: string | null;
  snowLine: number;
  /** null = no water; `lava` glows */
  water: string | null;
  lava: boolean;
  waterLevel: number;
  /** vertical scale of the hills (m) and how craggy they are */
  relief: number;
  roughness: number;
  /** horizontal stripes on cliffs (badlands) */
  strata: boolean;
  /** scattered props: [id, relative weight] and overall density (props per 1,000 m²) */
  props: Array<[PropId, number]>;
  density: number;
  /** props that line the course */
  trackside: PropId[];
};

const ROADSIDE_STD: PropId[] = ['cone', 'tireStack', 'chevronL', 'chevronR', 'barrier', 'flag', 'lamp', 'billboard'];

export const BIOMES: Biome[] = [
  {
    id: 'alpine', name: 'Alpine Meadow', sky: '#cfe8f5', fog: '#d9ebf2', sun: '#fff6e5', hemiSky: '#ffffff', hemiGround: '#5c7a3a',
    grass: ['#4fb33f', '#44a336'], rock: '#8b94a4', sand: '#e6d6a3', dirt: '#a97c50', snow: '#f1f5f9', snowLine: 34,
    water: '#3d74a3', lava: false, waterLevel: -4, relief: 28, roughness: 0.55, strata: false,
    props: [['pine', 6], ['pineTall', 4], ['pineSmall', 4], ['boulder', 2], ['bush', 2], ['fern', 1], ['stump', 1], ['log', 1], ['cabin', 0.15], ['radioTower', 0.05]],
    density: 3.2, trackside: ROADSIDE_STD,
  },
  {
    id: 'desert', name: 'Desert Canyon', sky: '#f3d7b6', fog: '#ecd2b4', sun: '#fff1db', hemiSky: '#fff4e2', hemiGround: '#b9774a',
    grass: ['#e3b787', '#d9aa79'], rock: '#b4643a', sand: '#efcf9c', dirt: '#c69563', snow: null, snowLine: 999,
    water: null, lava: false, waterLevel: -99, relief: 22, roughness: 0.7, strata: false,
    props: [['saguaro', 4], ['barrelCactus', 3], ['pricklyPear', 3], ['bushDry', 3], ['deadTree', 1], ['rockSpire', 1.5], ['boulder', 2], ['bones', 0.6], ['mesa', 0.25]],
    density: 1.6, trackside: ['cone', 'tireStack', 'chevronL', 'chevronR', 'barrel', 'hayBale', 'flag', 'billboard'],
  },
  {
    id: 'snow', name: 'Snowy Peaks', sky: '#dbe7f2', fog: '#e6eef6', sun: '#f4f8ff', hemiSky: '#ffffff', hemiGround: '#9fb0c4',
    grass: ['#eef3f8', '#e2eaf2'], rock: '#7d8796', sand: '#dfe8ef', dirt: '#9aa3ad', snow: '#ffffff', snowLine: 8,
    water: '#a6d4e6', lava: false, waterLevel: -3, relief: 30, roughness: 0.6, strata: false,
    props: [['snowPine', 6], ['snowPineTall', 4], ['iceBlock', 1.5], ['boulder', 1.5], ['snowman', 0.4], ['deadTree', 1], ['cabin', 0.2]],
    density: 2.6, trackside: ['cone', 'barrier', 'chevronL', 'chevronR', 'flag', 'lamp', 'crate'],
  },
  {
    id: 'autumn', name: 'Autumn Forest', sky: '#f4e3cf', fog: '#efdcc4', sun: '#ffe9c9', hemiSky: '#fff3e0', hemiGround: '#7a5a2e',
    grass: ['#8aa83f', '#7d9b37'], rock: '#8e8378', sand: '#d8c38f', dirt: '#9a6a3c', snow: null, snowLine: 999,
    water: '#4e7a8a', lava: false, waterLevel: -5, relief: 18, roughness: 0.5, strata: false,
    props: [['autumnOrange', 5], ['autumnRed', 4], ['autumnYellow', 4], ['birch', 2], ['mushroomBrown', 1.5], ['stump', 1], ['log', 1], ['pumpkin', 1], ['hayBale', 0.6], ['fence', 0.6]],
    density: 3.4, trackside: ['cone', 'hayBale', 'chevronL', 'chevronR', 'fence', 'flag', 'lamp', 'billboard'],
  },
  {
    id: 'tropical', name: 'Tropical Coast', sky: '#bfe9f5', fog: '#d4f1f7', sun: '#fffbe8', hemiSky: '#ffffff', hemiGround: '#6aa86a',
    grass: ['#5cc64c', '#4fb543'], rock: '#a39a8c', sand: '#f6e3b0', dirt: '#d6b47a', snow: null, snowLine: 999,
    water: '#22b3c4', lava: false, waterLevel: 0.5, relief: 14, roughness: 0.45, strata: false,
    props: [['palm', 5], ['palmLeaning', 4], ['bush', 2], ['bushFlower', 2], ['rockFlat', 1], ['beachUmbrella', 0.6], ['lighthouse', 0.05], ['tent', 0.2]],
    density: 1.8, trackside: ['cone', 'barrel', 'chevronL', 'chevronR', 'flag', 'billboard', 'crate'],
  },
  {
    id: 'volcanic', name: 'Volcanic Ridge', sky: '#5b4a48', fog: '#6a5450', sun: '#ffc9a3', hemiSky: '#ffb08a', hemiGround: '#2a1d1a',
    grass: ['#3d3633', '#46403b'], rock: '#262120', sand: '#5a4a42', dirt: '#4b3a33', snow: null, snowLine: 999,
    water: '#ff5a1f', lava: true, waterLevel: -3, relief: 26, roughness: 0.75, strata: false,
    props: [['lavaRock', 4], ['deadTreeBlack', 3], ['rockSpire', 2], ['boulderLarge', 1.5], ['bones', 0.5], ['crystalPurple', 0.4]],
    density: 1.6, trackside: ['barrier', 'chevronL', 'chevronR', 'tireStack', 'lamp', 'flag'],
  },
  {
    id: 'savanna', name: 'Golden Savanna', sky: '#f6e6c2', fog: '#f1dfb8', sun: '#fff1cf', hemiSky: '#fff6dd', hemiGround: '#9a7b3a',
    grass: ['#cdb45a', '#bfa64e'], rock: '#9c7e5c', sand: '#e7cf94', dirt: '#b88b56', snow: null, snowLine: 999,
    water: '#5b8f9a', lava: false, waterLevel: -6, relief: 12, roughness: 0.4, strata: false,
    props: [['acacia', 4], ['bushDry', 3], ['grassTuft', 4], ['boulder', 1.5], ['termiteMound', 1], ['rockFlat', 1], ['bones', 0.4]],
    density: 1.4, trackside: ['cone', 'hayBale', 'chevronL', 'chevronR', 'barrel', 'flag', 'billboard'],
  },
  {
    id: 'sakura', name: 'Cherry Blossom Valley', sky: '#fbe6ee', fog: '#f8e1ea', sun: '#fff3f6', hemiSky: '#ffffff', hemiGround: '#6f9a55',
    grass: ['#8fd16b', '#82c45f'], rock: '#9a96a3', sand: '#ecdcc2', dirt: '#b08a66', snow: null, snowLine: 999,
    water: '#6fb7d6', lava: false, waterLevel: -3.5, relief: 16, roughness: 0.45, strata: false,
    props: [['cherry', 5], ['cherryLarge', 3], ['bushFlower', 3], ['pineSmall', 1], ['stoneLantern', 0.8], ['toriiGate', 0.15], ['rockFlat', 1]],
    density: 2.6, trackside: ['cone', 'lamp', 'chevronL', 'chevronR', 'flag', 'fence', 'billboard'],
  },
  {
    id: 'swamp', name: 'Misty Bayou', sky: '#c9d3bf', fog: '#c2ccb6', sun: '#eef2dc', hemiSky: '#e8eedb', hemiGround: '#3d4f2a',
    grass: ['#4f6b34', '#46612e'], rock: '#5f6658', sand: '#8f8a60', dirt: '#5d4b33', snow: null, snowLine: 999,
    water: '#3f5a3c', lava: false, waterLevel: -1, relief: 10, roughness: 0.35, strata: false,
    props: [['willow', 4], ['reeds', 4], ['mushroomRed', 1.5], ['mushroomGiant', 0.6], ['log', 1.5], ['stump', 1], ['deadTree', 1.5], ['fern', 1.5]],
    density: 3, trackside: ['cone', 'barrel', 'chevronL', 'chevronR', 'lamp', 'crate', 'flag'],
  },
  {
    id: 'alien', name: 'Crystal Moon', sky: '#2b2446', fog: '#3a3160', sun: '#d7ccff', hemiSky: '#bfa8ff', hemiGround: '#251c3c',
    grass: ['#6b5b95', '#5f5088'], rock: '#3b3256', sand: '#8d7fb8', dirt: '#4e4270', snow: null, snowLine: 999,
    water: '#39e6c8', lava: true, waterLevel: -4, relief: 24, roughness: 0.65, strata: false,
    props: [['crystalPurple', 3], ['crystalCyan', 3], ['crystalCluster', 2], ['alienPod', 2], ['rockSpire', 1.5], ['boulder', 1]],
    density: 1.8, trackside: ['lamp', 'chevronL', 'chevronR', 'barrier', 'flag', 'coneTall'],
  },
  {
    id: 'badlands', name: 'Painted Badlands', sky: '#f2d9c0', fog: '#efd3b6', sun: '#ffe8cf', hemiSky: '#fff1df', hemiGround: '#a4532c',
    grass: ['#d08a52', '#c57d47'], rock: '#b0552f', sand: '#e7b98a', dirt: '#b97a4a', snow: null, snowLine: 999,
    water: null, lava: false, waterLevel: -99, relief: 26, roughness: 0.6, strata: true,
    props: [['mesa', 0.6], ['rockSpire', 2], ['deadTree', 1.5], ['barrelCactus', 2], ['bushDry', 3], ['bones', 0.6], ['windmill', 0.1], ['boulder', 1.5]],
    density: 1.3, trackside: ['cone', 'tireStack', 'chevronL', 'chevronR', 'barrel', 'flag', 'billboard'],
  },
  {
    id: 'countryside', name: 'Rolling Countryside', sky: '#d6ecf7', fog: '#dff0f6', sun: '#fffaea', hemiSky: '#ffffff', hemiGround: '#5e8a3e',
    grass: ['#6cbf4a', '#61b142'], rock: '#9a9488', sand: '#e2d3a2', dirt: '#a5784c', snow: null, snowLine: 999,
    water: '#4a86b0', lava: false, waterLevel: -5, relief: 12, roughness: 0.35, strata: false,
    props: [['oak', 4], ['oakLarge', 2], ['bush', 3], ['hayBale', 1.5], ['fence', 1.2], ['windmill', 0.12], ['cabin', 0.2], ['bench', 0.3], ['campfire', 0.1]],
    density: 2, trackside: ['cone', 'hayBale', 'chevronL', 'chevronR', 'fence', 'flag', 'lamp', 'billboard'],
  },
];

/** The biome is picked from the date, so everyone drives through the same world. */
export const biomeForDay = (day: DayKey): Biome => {
  const pick = BIOMES[hashString(`biome:${day}`) % BIOMES.length];
  if (!pick) throw new Error('no biomes configured');
  return pick;
};
