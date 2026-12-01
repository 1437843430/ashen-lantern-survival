// Ashen Lantern — every tuning number, colour and island measurement in one place.
// The game draws on a fixed 1280x720 logical field; the renderer scales it to the
// window, so nothing below depends on the screen size.

export const FIELD = { width: 1280, height: 720, skyHeight: 112 };

/** Fixed simulation step: the world advances in 1/60 s slices, whatever the display. */
export const STEP = 1 / 60;

/** The island: an ellipse with a wobbled shoreline, centred just below the horizon. */
export const ISLAND = { cx: 640, cy: 430, rx: 530, ry: 235, beach: 32 };

/** The pond, bottom-left: an ellipse of fresh water the player must walk around. */
export const POND = { cx: 325, cy: 520, rx: 92, ry: 54 };

/** The wrecked rowboat beached on the south-east sand. */
export const BOAT = { x: 1015, y: 560, r: 30, angle: -0.46 };

/** Shoreline wobble at angle `t`: the same function the world and the renderer share,
// so collision and the painted coast never disagree. */
export function shoreWobble(t) {
  return 1 + 0.05 * Math.sin(t * 3 + 0.5) + 0.03 * Math.cos(t * 5 - 0.8) + 0.02 * Math.sin(t * 7 + 1.9);
}

/** Point on the shoreline at angle `t`, pulled in by `inset` (1 = the water's edge). */
export function shorePoint(t, inset = 1) {
  const s = shoreWobble(t) * inset;
  return { x: ISLAND.cx + Math.cos(t) * ISLAND.rx * s, y: ISLAND.cy + Math.sin(t) * ISLAND.ry * s };
}

/** How far a point sits from the island centre, in island radii (1 = shoreline). */
export function islandDist(x, y) {
  const dx = (x - ISLAND.cx) / ISLAND.rx;
  const dy = (y - ISLAND.cy) / ISLAND.ry;
  return Math.hypot(dx, dy) / shoreWobble(Math.atan2(dy, dx));
}

/** How far a point sits from the pond centre, in pond radii (1 = the water's edge). */
export function pondDist(x, y) {
  const dx = (x - POND.cx) / POND.rx;
  const dy = (y - POND.cy) / POND.ry;
  const wob = 1 + 0.08 * Math.sin(Math.atan2(dy, dx) * 3 + 0.4) + 0.05 * Math.cos(Math.atan2(dy, dx) * 4 - 1.1);
  return Math.hypot(dx, dy) / wob;
}

/** One day is 120 s: 75 s of daylight, 45 s of night. Survive 5 days, light the Beacon. */
export const DAY = { length: 120, day: 75, night: 45, duskAt: 62, dawnAt: 112, goal: 5 };

export const PLAYER = {
  spawnX: 640,
  spawnY: 400,
  radius: 15,
  speed: 196,
  rollSpeed: 430,
  rollTime: 0.28,
  rollCooldown: 6,
  rollInvuln: 0.5,
  hurtInvuln: 0.75,
  maxHp: 100,
  maxHunger: 100,
  maxWarmth: 100,
  swingTime: 0.24,
  swingGap: 0.34,
  axeReach: 66,
  spearReach: 92,
  torchReach: 68,
  pickupR: 36,
  lanternR: 160,
  torchLightR: 250,
};

/** How fast the survival bars move, and what happens when one empties. */
export const NEEDS = {
  hungerIdle: 0.62, // per second, standing still
  hungerWalk: 0.96, // per second, moving
  hungerRoll: 2.0, // extra per second while rolling
  shelterHunger: 0.5, // hunger drain multiplier inside a shelter
  shelterHeal: 2.8, // hp per second while resting in a shelter
  warmthNight: 3.5, // warmth lost per second at night, away from fire
  warmthTorch: 0.52, // warmth drain multiplier while the torch is out
  warmthFire: 19, // warmth regained per second near a lit campfire
  warmthDay: 14, // warmth regained per second during the day
  starveDps: 4.5, // hp lost per second at 0 hunger
  freezeDps: 3.6, // hp lost per second at 0 warmth
  berryFood: 25, // hunger restored by one berry
  berryHeal: 4, // hp restored by one berry
  lowHp: 30,
  lowHunger: 25,
  lowWarmth: 25,
};

export const TOOL_AXE = 0;
export const TOOL_SPEAR = 1;
export const TOOL_TORCH = 2;

export const TOOLS = [
  { id: TOOL_AXE, key: '1', name: 'Hatchet', note: 'Chop & mine' },
  { id: TOOL_SPEAR, key: '2', name: 'Spear', note: 'Drive off wolves' },
  { id: TOOL_TORCH, key: '3', name: 'Torch', note: 'Wide light & ward' },
];

export const RES_TREE = 0;
export const RES_ROCK = 1;
export const RES_BUSH = 2;
export const RES_GRASS = 3;

/** What grows on the island: hits to harvest, what it drops, how many, regrow time. */
export const RESOURCES = [
  { kind: RES_TREE, name: 'Pine', hp: 3, r: 20, item: 'wood', n: 2, count: 22, regrow: 2 },
  { kind: RES_ROCK, name: 'Rock', hp: 3, r: 19, item: 'stone', n: 2, count: 14, regrow: 0 },
  { kind: RES_BUSH, name: 'Berry bush', hp: 1, r: 17, item: 'berries', n: 2, count: 11, regrow: 1 },
  { kind: RES_GRASS, name: 'Fibre tuft', hp: 1, r: 14, item: 'fibre', n: 1, count: 15, regrow: 1 },
];

export const BUILD_FIRE = 0;
export const BUILD_SHELTER = 1;
export const BUILD_SPIKES = 2;
export const BUILD_BEACON = 3;

/** What Wren can build: cost, toughness, size, and what it does. */
export const RECIPES = [
  { id: BUILD_FIRE, key: '1', name: 'Campfire', wood: 5, stone: 3, fibre: 0, hp: 10, r: 21, light: 220, warm: 190, solid: true, desc: 'Warmth, and wolves keep their distance' },
  { id: BUILD_SHELTER, key: '2', name: 'Shelter', wood: 8, stone: 0, fibre: 4, hp: 12, r: 32, shelterR: 58, solid: false, desc: 'Half hunger drain, slow healing inside' },
  { id: BUILD_SPIKES, key: '3', name: 'Spike wall', wood: 4, stone: 0, fibre: 0, hp: 3, r: 20, solid: true, desc: 'Blocks wolves, hurts them (3 HP)' },
  { id: BUILD_BEACON, key: '4', name: 'Beacon', wood: 10, stone: 5, fibre: 0, hp: 16, r: 25, light: 310, warm: 245, fireNear: 175, solid: true, desc: 'Build by a campfire; light it on Day 5' },
];

/** Shade wolves: fast, patient, and afraid of firelight. */
export const WOLF = {
  r: 15,
  hp: 2, // spear hits to drive one off
  bite: 12,
  stalk: 108, // approach speed
  circle: 124, // circling speed
  lunge: 335, // attack dash speed
  retreat: 235, // fleeing speed
  circleR: 96, // distance it circles at
  windupR: 120, // starts its wind-up inside this range
  windupT: 0.46,
  lungeT: 0.42,
  biteGap: 1.05,
  chewGap: 0.95,
  firePad: 28, // keeps this far outside a fire's light
  torchWard: 145, // will not close inside this of a lit torch
  night1: 2, // wolves on the first night
  max: 5,
};

/** Score: surviving days matters most, then building, then driving wolves off. */
export const SCORE = { day: 100, build: 45, wolf: 60, gather: 5 };

/** Fixed pools: nothing allocates while the game runs. */
export const POOLS = { resources: 64, drops: 64, buildings: 32, wolves: 8, particles: 180, popups: 24 };

export const DEATHS = {
  wolves: 'Taken by the shade wolves',
  starved: 'Starved',
  frozen: 'Frozen in the dark',
};

export const PALETTE = {
  backdrop: '#0b121e',
  skyDawnTop: '#2c365e',
  skyDawnBot: '#e89b6d',
  skyDayTop: '#4e8cb8',
  skyDayBot: '#c7dfdc',
  skyDuskTop: '#2a2649',
  skyDuskBot: '#e07a3d',
  skyNightTop: '#081022',
  skyNightBot: '#142444',
  seaDeep: '#1a4966',
  seaMid: '#246280',
  seaShallow: '#48939e',
  seaFoam: '#d9eee9',
  pondDeep: '#24687d',
  pondShallow: '#4394a2',
  sandOuter: '#d9bd86',
  sandInner: '#c8ab71',
  grass: '#5d8a4b',
  grassWarm: '#6d9a54',
  grassDark: '#4a753d',
  path: '#9c8359',
  pathEdge: '#7f6c48',
  pineDark: '#234a32',
  pine: '#2f6340',
  pineLight: '#458052',
  trunk: '#69462d',
  rockDark: '#5b636b',
  rock: '#7d868f',
  rockLight: '#a3acb5',
  bush: '#3b733e',
  bushLight: '#55914f',
  berry: '#d93848',
  berryBright: '#ff6675',
  fibreGold: '#c9b35b',
  fibreGreen: '#869e4d',
  cloak: '#2f5e6e',
  cloakLight: '#467d8e',
  scarf: '#d98a36',
  skin: '#f2cba5',
  hair: '#452c1e',
  lantern: '#ffcf66',
  fireCore: '#fff1b8',
  fireMid: '#ff9b2e',
  fireOuter: '#e34f1e',
  wolfFur: '#1a1e2e',
  wolfBack: '#2b314a',
  wolfEye: '#ffaa22',
  wolfEyeGlow: '#ffe078',
  hudBg: 'rgba(24, 21, 19, 0.84)',
  hudBorder: '#a88952',
  hudInner: 'rgba(42, 35, 29, 0.92)',
  slotBg: 'rgba(32, 27, 23, 0.9)',
  slotSel: '#f0b84c',
  hpBar: '#d64545',
  hungerBar: '#e68c32',
  warmthBar: '#4db2e6',
  barTrack: '#181412',
  text: '#f5ecd9',
  muted: '#c2b49a',
  accent: '#f5be58',
  danger: '#ff6b57',
  good: '#7ad47a',
};

export const FONT = 'Georgia, "Palatino Linotype", "Book Antiqua", serif';
export const UI_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_DAYS_KEY = 'ashen-lantern.bestDays';
export const BEST_SCORE_KEY = 'ashen-lantern.bestScore';
