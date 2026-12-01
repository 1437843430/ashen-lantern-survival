// Screenshot scenes: each one plays the real rules forward from a fresh world,
// steered by a simple autopilot, so the frame is what a short game really looks like
// and the same seed always gives the same frame. No scene is posed or composited.

import { BUILD_FIRE, BUILD_SHELTER, BUILD_SPIKES, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 28;
const NIGHT_TARGET = 81; // seconds into the day: just after nightfall, wolves closing in
const END_LIMIT_SECONDS = 600;

/** Idle control: no movement, no swing. */
function idleCtrl() {
  return { mx: 0, my: 0, aimX: 0, aimY: 0, swing: false, roll: false };
}

/** Control that walks toward (tx, ty) and swings at it when close. */
function goTo(world, tx, ty, swingAt) {
  const p = world.state.player;
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const reach = 58;
  const ctrl = {
    mx: d > 4 ? dx / d : 0,
    my: d > 4 ? dy / d : 0,
    aimX: swingAt ? swingAt.x : tx,
    aimY: swingAt ? swingAt.y : ty,
    swing: false,
    roll: false,
  };
  if (swingAt && d < reach + 30) ctrl.swing = true;
  return ctrl;
}

/** The nearest harvestable resource, or null when the island is picked clean. */
function nearestResource(world) {
  const p = world.state.player;
  let best = null;
  let bestD = Infinity;
  for (const r of world.state.resources) {
    if (!r.active || r.regrow !== 0) continue;
    const d = Math.hypot(r.x - p.x, r.y - p.y);
    if (d < bestD) { bestD = d; best = r; }
  }
  return best;
}

/** A clear spot for a building of `id`, closest to the island's centre so the
 * campfire's light falls in the middle of things. Falls back to a finer grid. */
function findBuildSpot(world, id) {
  for (const step of [45, 25]) {
    const spots = [];
    for (let y = 260; y <= 580; y += step) {
      for (let x = 380; x <= 900; x += step) {
        if (world.validateBuild(id, x, y) === '') spots.push([x, y]);
      }
    }
    if (spots.length > 0) {
      spots.sort((a, b) => {
        const da = Math.hypot(a[0] - 640, a[1] - 430);
        const db = Math.hypot(b[0] - 640, b[1] - 430);
        return da - db;
      });
      return spots[0];
    }
  }
  return null;
}

/** Try to raise a campfire on the first clear spot the grid finds. */
function buildCampfire(world) {
  const spot = findBuildSpot(world, BUILD_FIRE);
  return spot ? world.tryBuild(BUILD_FIRE, spot[0], spot[1]) : false;
}

/** Try to raise a shelter and a spike wall near the campfire, for the night scene. */
function buildNightDefences(world) {
  const shelterSpot = findBuildSpot(world, BUILD_SHELTER);
  if (shelterSpot && world.canAfford(BUILD_SHELTER)) {
    world.tryBuild(BUILD_SHELTER, shelterSpot[0], shelterSpot[1]);
  }
  const spikeSpot = findBuildSpot(world, BUILD_SPIKES);
  if (spikeSpot && world.canAfford(BUILD_SPIKES)) {
    world.tryBuild(BUILD_SPIKES, spikeSpot[0], spikeSpot[1]);
  }
}

/** One autopilot step: pick up nearby drops, gather, build the campfire when
 * possible, eat when hungry. A failed build never stalls the gathering. */
function gatherStep(world, build = true) {
  const s = world.state;
  if (s.inv.berries > 0 && s.player.hunger < 55) world.eatBerry();
  const hasFire = s.buildings.some((b) => b.active && b.id === BUILD_FIRE);
  if (build && !hasFire && world.canAfford(BUILD_FIRE) && buildCampfire(world)) {
    return idleCtrl();
  }
  const p = s.player;
  let drop = null;
  let dropD = 140;
  for (const d of s.drops) {
    if (!d.active) continue;
    const dd = Math.hypot(d.x - p.x, d.y - p.y);
    if (dd < dropD) { dropD = dd; drop = d; }
  }
  if (drop) return goTo(world, drop.x, drop.y, null);
  const target = nearestResource(world);
  if (!target) return idleCtrl();
  return goTo(world, target.x, target.y, target);
}

/** Stand by the fire, spear out, watching the pack pace outside the light.
 * The guard does not swing: the wolves stay on screen, circling in the dark. */
function guardStep(world) {
  const s = world.state;
  world.selectTool(1);
  let fire = null;
  for (const b of s.buildings) if (b.active && b.id === BUILD_FIRE) fire = b;
  const p = s.player;
  let wolf = null;
  let wolfD = Infinity;
  for (const w of s.wolves) {
    if (!w.active) continue;
    const d = Math.hypot(w.x - p.x, w.y - p.y);
    if (d < wolfD) { wolfD = d; wolf = w; }
  }
  if (fire && Math.hypot(fire.x - p.x, fire.y - p.y) > 60) {
    return goTo(world, fire.x, fire.y, null);
  }
  if (wolf) {
    return { mx: 0, my: 0, aimX: wolf.x, aimY: wolf.y, swing: false, roll: false };
  }
  return idleCtrl();
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best score to show. Any unknown name stages the title scene.
 */
export function stageShot(name, world) {
  world.reset();
  const s = world.state;
  if (name !== 'play' && name !== 'night' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      world.step(STEP, idleCtrl(), true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }

  // Day: gather. The play scene ends at midday; night and end run to nightfall.
  // The end scene's pilot is reckless: it never builds a fire.
  const reckless = name === 'end';
  const dayTarget = name === 'play' ? 55 : 75;
  let guard = 0;
  while (s.day.t < dayTarget && guard < PLAY_SECONDS / STEP + 2400) {
    world.step(STEP, gatherStep(world, !reckless), false);
    guard += 1;
    if (s.over) break;
  }
  if (name === 'play') {
    return { screen: s.over ? SCREEN_OVER : SCREEN_PLAY, best: s.day.num };
  }
  if (name === 'end') {
    // Walk into the open and stand still — the pack finishes the job.
    const p = s.player;
    const dx = 400 - p.x;
    const dy = 260 - p.y;
    const d = Math.hypot(dx, dy) || 1;
    guard = 0;
    while (!s.over && guard < END_LIMIT_SECONDS / STEP) {
      const ctrl = guard < 900
        ? { mx: dx / d, my: dy / d, aimX: 400, aimY: 260, swing: false, roll: false }
        : idleCtrl();
      world.step(STEP, ctrl, false);
      guard += 1;
    }
    return { screen: s.over ? SCREEN_OVER : SCREEN_PLAY, best: s.day.num };
  }

  // Night: fortify, then stand guard by the fire.
  buildNightDefences(world);
  guard = 0;
  while (s.day.t < NIGHT_TARGET && guard < 4000) {
    world.step(STEP, guardStep(world), false);
    guard += 1;
    if (s.over) break;
  }
  return { screen: s.over ? SCREEN_OVER : SCREEN_PLAY, best: s.day.num };
}
