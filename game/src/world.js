// Ashen Lantern — the rules. No drawing and no browser in here: the world's state,
// its fixed-step simulation, and the events each step produces, so the caller can
// react (sounds, screens) without the world knowing about any of them.
//
// One step is STEP seconds. The caller passes movement + aim + swing/roll each step;
// building, eating and tool selection are methods the caller invokes directly, so the
// screenshot autopilot can drive the same code the player uses.

import {
  BEST_DAYS_KEY,
  BEST_SCORE_KEY,
  BUILD_BEACON,
  BUILD_FIRE,
  BUILD_SHELTER,
  BUILD_SPIKES,
  DAY,
  DEATHS,
  FIELD,
  ISLAND,
  NEEDS,
  PALETTE,
  PLAYER,
  POND,
  BOAT,
  POOLS,
  RECIPES,
  RESOURCES,
  RES_ROCK,
  RES_TREE,
  SCORE,
  TOOL_AXE,
  TOOL_SPEAR,
  TOOL_TORCH,
  WOLF,
  islandDist,
  pondDist,
  shorePoint,
} from './config.js';

export const EVT_CHOP = 1;
export const EVT_ROCK = 2;
export const EVT_PICK = 4;
export const EVT_PICKUP = 8;
export const EVT_CRAFT = 16;
export const EVT_EAT = 32;
export const EVT_GROWL = 64;
export const EVT_WOLF_HIT = 128;
export const EVT_HURT = 256;
export const EVT_ROLL = 512;
export const EVT_SWING = 1024;
export const EVT_DAWN = 2048;
export const EVT_OVER = 4096;
export const EVT_WIN = 8192;

export const WOLF_STALK = 0;
export const WOLF_CIRCLE = 1;
export const WOLF_WINDUP = 2;
export const WOLF_LUNGE = 3;
export const WOLF_CHEW = 4;
export const WOLF_RETREAT = 5;

export const P_LEAF = 0;
export const P_SPARK = 1;
export const P_EMBER = 2;
export const P_DUST = 3;

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function angTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

export function createWorld(random) {
  const player = {
    x: PLAYER.spawnX, y: PLAYER.spawnY, face: -Math.PI / 2,
    hp: PLAYER.maxHp, hunger: PLAYER.maxHunger, warmth: PLAYER.maxWarmth,
    tool: TOOL_AXE, swing: 0, swingCd: 0, roll: 0, rollCd: 0,
    invuln: 0, moving: false, walkPhase: 0,
  };
  const inv = { wood: 0, stone: 0, fibre: 0, berries: 0 };
  const day = { num: 1, t: 18, night: false, wolvesTonight: 0 };
  const resources = [];
  const drops = [];
  const buildings = [];
  const wolves = [];
  const particles = [];
  const popups = [];
  const state = {
    player, inv, day, resources, drops, buildings, wolves, particles, popups,
    score: 0, built: 0, wolvesDriven: 0, gathered: 0,
    over: false, won: false, death: '', elapsed: 0,
    buildOpen: false, buildSel: BUILD_FIRE, buildGhost: null,
    nearFire: false, inShelter: false, warning: '',
  };

  for (let i = 0; i < POOLS.resources; i += 1) {
    resources.push({ active: false, kind: 0, x: 0, y: 0, hp: 0, maxHp: 0, r: 0, regrow: 0, shake: 0 });
  }
  for (let i = 0; i < POOLS.drops; i += 1) {
    drops.push({ active: false, item: '', n: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  }
  for (let i = 0; i < POOLS.buildings; i += 1) {
    buildings.push({ active: false, id: 0, x: 0, y: 0, hp: 0, maxHp: 0, lit: false, flame: 0 });
  }
  for (let i = 0; i < POOLS.wolves; i += 1) {
    wolves.push({ active: false, x: 0, y: 0, hp: 0, mode: WOLF_STALK, timer: 0, face: 0, lx: 0, ly: 0, biteCd: 0, chewCd: 0, circleDir: 1, flash: 0 });
  }
  for (let i = 0; i < POOLS.particles; i += 1) {
    particles.push({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 0, color: '', grav: 0 });
  }
  for (let i = 0; i < POOLS.popups; i += 1) {
    popups.push({ active: false, text: '', x: 0, y: 0, life: 0, color: PALETTE.text });
  }

  function free(pool) {
    for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
    return null;
  }

  function addParticle(kind, x, y, vx, vy, size, life, color, grav = 0) {
    const p = free(particles);
    if (!p) return;
    p.active = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.size = size; p.life = life; p.maxLife = life; p.color = color; p.grav = grav;
  }

  function burst(kind, x, y, count, colA, colB, speed, grav = 0) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * TAU;
      const s = speed * (0.4 + random() * 0.8);
      addParticle(kind, x, y, Math.cos(a) * s, Math.sin(a) * s,
        2 + random() * 3, 0.4 + random() * 0.5, random() < 0.5 ? colA : colB, grav);
    }
  }

  function addPopup(text, x, y, color = PALETTE.text) {
    const p = free(popups);
    if (!p) return;
    p.active = true; p.text = text; p.x = x; p.y = y; p.life = 1.1; p.color = color;
  }

  function addDrop(item, n, x, y) {
    const d = free(drops);
    if (!d) return;
    const a = random() * TAU;
    d.active = true; d.item = item; d.n = n;
    d.x = x; d.y = y; d.vx = Math.cos(a) * 46; d.vy = Math.sin(a) * 46; d.life = 25;
  }

  /** Is a point walkable ground (on the island, out of the pond)? */
  function onLand(x, y, margin = 0) {
    if (islandDist(x, y) > 1 - margin) return false;
    if (pondDist(x, y) < 1 + margin * 0.02) return false;
    return true;
  }

  /** Push a circle out of every solid thing it overlaps: shore, pond, boat, resources. */
  function resolveSolids(e, radius, skipBuildings = false) {
    // How far this entity moved since its last resolve: the pond slide below
    // steers along the shore in the direction of travel.
    const mx = e.x - (e._px ?? e.x);
    const my = e.y - (e._py ?? e.y);
    // Shore: pull back inside the island.
    const d = islandDist(e.x, e.y);
    if (d > 0.985) {
      const s = 0.985 / d;
      e.x = ISLAND.cx + (e.x - ISLAND.cx) * s;
      e.y = ISLAND.cy + (e.y - ISLAND.cy) * s;
    }
    // Pond: push out radially, then slide along the shore in the direction of
    // travel, so nobody gets stuck walking straight into the water.
    const pushOutOfPond = () => {
      const pd = pondDist(e.x, e.y);
      if (pd < 1.05) {
        const a = Math.atan2(e.y - POND.cy, e.x - POND.cx);
        const wob = 1 + 0.08 * Math.sin(a * 3 + 0.4) + 0.05 * Math.cos(a * 4 - 1.1);
        e.x = POND.cx + Math.cos(a) * POND.rx * wob * 1.06;
        e.y = POND.cy + Math.sin(a) * POND.ry * wob * 1.06;
      }
    };
    pushOutOfPond();
    if (mx !== 0 || my !== 0) {
      const a = Math.atan2(e.y - POND.cy, e.x - POND.cx);
      const tx = -Math.sin(a);
      const ty = Math.cos(a);
      const s = mx * tx + my * ty >= 0 ? 1 : -1;
      const slide = Math.hypot(mx, my) * 0.6;
      e.x += tx * s * slide;
      e.y += ty * s * slide;
      pushOutOfPond();
    }
    // Rowboat.
    const bd = dist(e.x, e.y, BOAT.x, BOAT.y);
    if (bd < BOAT.r + radius) {
      const a = Math.atan2(e.y - BOAT.y, e.x - BOAT.x);
      e.x = BOAT.x + Math.cos(a) * (BOAT.r + radius);
      e.y = BOAT.y + Math.sin(a) * (BOAT.r + radius);
    }
    // Trees and rocks are solid; bushes and grass are walked through.
    for (const r of resources) {
      if (!r.active || r.regrow !== 0) continue;
      if (r.kind > 1) continue;
      const dd = dist(e.x, e.y, r.x, r.y);
      const min = r.r * 0.7 + radius;
      if (dd < min && dd > 0.001) {
        const a = Math.atan2(e.y - r.y, e.x - r.x);
        e.x = r.x + Math.cos(a) * min;
        e.y = r.y + Math.sin(a) * min;
      }
    }
    if (skipBuildings) {
      e._px = e.x;
      e._py = e.y;
      return;
    }
    for (const b of buildings) {
      if (!b.active) continue;
      const recipe = RECIPES[b.id];
      if (!recipe.solid) continue;
      const dd = dist(e.x, e.y, b.x, b.y);
      const min = recipe.r * 0.8 + radius;
      if (dd < min && dd > 0.001) {
        const a = Math.atan2(e.y - b.y, e.x - b.x);
        e.x = b.x + Math.cos(a) * min;
        e.y = b.y + Math.sin(a) * min;
      }
    }
    e._px = e.x;
    e._py = e.y;
  }

  /** Scatter the island's resources with a seeded RNG, keeping them spaced out. */
  function populate() {
    for (const r of resources) { r.active = false; r.regrow = 0; }
    for (const def of RESOURCES) {
      let placed = 0;
      let guard = 0;
      while (placed < def.count && guard < 900) {
        guard += 1;
        const a = random() * TAU;
        const rad = Math.sqrt(random()) * 0.86;
        const x = ISLAND.cx + Math.cos(a) * ISLAND.rx * rad;
        const y = ISLAND.cy + Math.sin(a) * ISLAND.ry * rad;
        if (!onLand(x, y, 0.04)) continue;
        if (dist(x, y, PLAYER.spawnX, PLAYER.spawnY) < 70) continue;
        let ok = true;
        for (const r of resources) {
          if (r.active && dist(x, y, r.x, r.y) < 52) { ok = false; break; }
        }
        if (!ok) continue;
        const slot = free(resources);
        if (!slot) break;
        slot.active = true; slot.kind = def.kind; slot.x = x; slot.y = y;
        slot.hp = def.hp; slot.maxHp = def.hp; slot.r = def.r; slot.regrow = 0; slot.shake = 0;
        placed += 1;
      }
    }
  }

  function reset() {
    player.x = PLAYER.spawnX; player.y = PLAYER.spawnY; player.face = -Math.PI / 2;
    player.hp = PLAYER.maxHp; player.hunger = PLAYER.maxHunger; player.warmth = PLAYER.maxWarmth;
    player.tool = TOOL_AXE; player.swing = 0; player.swingCd = 0; player.roll = 0;
    player.rollCd = 0; player.invuln = 0; player.moving = false; player.walkPhase = 0;
    inv.wood = 0; inv.stone = 0; inv.fibre = 0; inv.berries = 0;
    day.num = 1; day.t = 18; day.night = false; day.wolvesTonight = 0;
    for (const d of drops) d.active = false;
    for (const b of buildings) b.active = false;
    for (const w of wolves) w.active = false;
    for (const p of particles) p.active = false;
    for (const p of popups) p.active = false;
    state.score = 0; state.built = 0; state.wolvesDriven = 0; state.gathered = 0;
    state.over = false; state.won = false; state.death = ''; state.elapsed = 0;
    state.buildOpen = false; state.buildSel = BUILD_FIRE; state.buildGhost = null;
    state.nearFire = false; state.inShelter = false; state.warning = '';
    populate();
  }

  /** The nearest lit fire to a point, and its distance (Infinity when none). */
  function nearestFire(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const b of buildings) {
      if (!b.active || !b.lit) continue;
      const recipe = RECIPES[b.id];
      const d = dist(x, y, b.x, b.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return { fire: best, d: bestD };
  }

  function canAfford(id) {
    const r = RECIPES[id];
    return inv.wood >= r.wood && inv.stone >= r.stone && inv.fibre >= r.fibre;
  }

  /** Can a building of `id` go at (x, y)? Returns '' when yes, else the reason. */
  function validateBuild(id, x, y) {
    const r = RECIPES[id];
    if (!canAfford(id)) return 'Not enough materials';
    if (!onLand(x, y, 0.06)) return 'Too close to the water';
    if (pondDist(x, y) < 1.15) return 'Too close to the pond';
    if (dist(x, y, player.x, player.y) < r.r + PLAYER.radius + 6) return 'Too close to Wren';
    for (const b of buildings) {
      if (b.active && dist(x, y, b.x, b.y) < r.r + RECIPES[b.id].r + 8) return 'Too close to another building';
    }
    for (const res of resources) {
      if (res.active && res.regrow === 0 && dist(x, y, res.x, res.y) < r.r + res.r) return 'Something grows there';
    }
    if (id === BUILD_BEACON) {
      const { d } = nearestFire(x, y);
      if (d > r.fireNear) return 'The Beacon needs a campfire nearby';
    }
    return '';
  }

  /** Move the ghost preview; returns '' when the spot is legal. */
  function previewBuild(id, x, y) {
    state.buildGhost = { id, x, y, ok: validateBuild(id, x, y) === '' };
    return validateBuild(id, x, y);
  }

  /** Spend the materials and raise the building. Returns true when it went up. */
  function tryBuild(id, x, y) {
    if (validateBuild(id, x, y) !== '') return false;
    const r = RECIPES[id];
    inv.wood -= r.wood; inv.stone -= r.stone; inv.fibre -= r.fibre;
    const b = free(buildings);
    if (!b) return false;
    b.active = true; b.id = id; b.x = x; b.y = y;
    b.hp = r.hp; b.maxHp = r.hp; b.lit = id === BUILD_FIRE || id === BUILD_BEACON;
    b.flame = random() * TAU;
    state.built += 1;
    state.score += SCORE.build;
    burst(P_SPARK, x, y, 10, PALETTE.fireMid, PALETTE.fireCore, 60, -30);
    addPopup(r.name + ' built!', x, y - 30, PALETTE.good);
    return true;
  }

  function eatBerry() {
    if (inv.berries <= 0) return false;
    if (player.hunger >= PLAYER.maxHunger && player.hp >= PLAYER.maxHp) return false;
    inv.berries -= 1;
    player.hunger = clamp(player.hunger + NEEDS.berryFood, 0, PLAYER.maxHunger);
    player.hp = clamp(player.hp + NEEDS.berryHeal, 0, PLAYER.maxHp);
    addPopup('+25 hunger', player.x, player.y - 30, PALETTE.good);
    return true;
  }

  function selectTool(id) {
    if (id < 0 || id > 2) return;
    player.tool = id;
  }

  /** Swing the equipped tool toward (ax, ay). Axe gathers, spear fights wolves. */
  function swingAt(ax, ay) {
    if (player.swingCd > 0 || player.roll > 0) return 0;
    player.swing = PLAYER.swingTime;
    player.swingCd = PLAYER.swingGap;
    player.face = angTo(player.x, player.y, ax, ay);
    let events = EVT_SWING;
    const reach = player.tool === TOOL_SPEAR ? PLAYER.spearReach
      : player.tool === TOOL_TORCH ? PLAYER.torchReach : PLAYER.axeReach;
    if (player.tool === TOOL_AXE) {
      let best = null;
      let bestD = Infinity;
      for (const r of resources) {
        if (!r.active || r.regrow !== 0) continue;
        const d = dist(player.x, player.y, r.x, r.y);
        if (d > reach + r.r) continue;
        if (Math.abs(angDiff(angTo(player.x, player.y, r.x, r.y), player.face)) > 1.1) continue;
        if (d < bestD) { bestD = d; best = r; }
      }
      if (best) {
        best.hp -= 1;
        best.shake = 0.18;
        const def = RESOURCES[best.kind];
        if (best.kind === RES_TREE) {
          events |= EVT_CHOP;
          burst(P_LEAF, best.x, best.y - 10, 6, PALETTE.pineLight, PALETTE.pine, 70, 60);
        } else if (best.kind === RES_ROCK) {
          events |= EVT_ROCK;
          burst(P_SPARK, best.x, best.y, 5, PALETTE.rockLight, PALETTE.rock, 80, 120);
        } else {
          events |= EVT_PICK;
          burst(P_LEAF, best.x, best.y, 5, PALETTE.berryBright, PALETTE.bushLight, 60, 40);
        }
        if (best.hp <= 0) {
          best.regrow = def.regrow > 0 ? def.regrow : -1; // -1: never comes back
          addDrop(def.item, def.n, best.x, best.y);
          state.gathered += 1;
          state.score += SCORE.gather;
          addPopup('+' + def.n + ' ' + def.item, best.x, best.y - 24, PALETTE.accent);
        }
      }
    } else if (player.tool === TOOL_SPEAR) {
      let best = null;
      let bestD = Infinity;
      for (const w of wolves) {
        if (!w.active) continue;
        const d = dist(player.x, player.y, w.x, w.y);
        if (d > reach + WOLF.r) continue;
        if (Math.abs(angDiff(angTo(player.x, player.y, w.x, w.y), player.face)) > 1.2) continue;
        if (d < bestD) { bestD = d; best = w; }
      }
      if (best) {
        best.hp -= 1;
        best.flash = 0.2;
        const a = angTo(player.x, player.y, best.x, best.y);
        best.x += Math.cos(a) * 26;
        best.y += Math.sin(a) * 26;
        resolveSolids(best, WOLF.r, true);
        burst(P_SPARK, best.x, best.y, 8, PALETTE.wolfEyeGlow, PALETTE.wolfEye, 110, 0);
        events |= EVT_WOLF_HIT;
        if (best.hp <= 0) driveWolfOff(best);
      }
    }
    return events;
  }

  /** A wolf gives up: score, a fibre tuft, and it melts back into the dark. */
  function driveWolfOff(w) {
    w.active = false;
    state.wolvesDriven += 1;
    state.score += SCORE.wolf;
    addDrop('fibre', 1, w.x, w.y);
    addPopup('Wolf driven off! +60', w.x, w.y - 26, PALETTE.good);
  }

  /** Hurt the player (wolves, starvation, cold). Returns false when already dead. */
  function hurtPlayer(dmg, cause) {
    if (player.invuln > 0 || state.over) return false;
    player.hp -= dmg;
    player.invuln = PLAYER.hurtInvuln;
    burst(P_SPARK, player.x, player.y, 6, PALETTE.danger, '#ffffff', 90, 0);
    if (player.hp <= 0) {
      player.hp = 0;
      state.over = true;
      state.death = DEATHS[cause] || DEATHS.wolves;
      return true;
    }
    return false;
  }

  /** A wolf pads in from the island's edge, at least a screen away from Wren. */
  function spawnWolf() {
    const w = free(wolves);
    if (!w) return;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 12; tries += 1) {
      const a = random() * TAU;
      const p = shorePoint(a, 0.92);
      x = p.x; y = p.y;
      if (dist(x, y, player.x, player.y) > 300) break;
    }
    w.active = true; w.x = x; w.y = y; w.hp = WOLF.hp;
    w.mode = WOLF_STALK; w.timer = 0; w.face = angTo(x, y, player.x, player.y);
    w.biteCd = 0; w.chewCd = 0; w.circleDir = random() < 0.5 ? -1 : 1; w.flash = 0;
  }

  /** Advance the clock: dusk, nightfall, dawn, and the rescue at the end of Day 5. */
  function updateDayNight(dt, harmless) {
    const wasNight = day.night;
    day.t += dt;
    if (day.t >= DAY.length) {
      day.t -= DAY.length;
      day.num += 1;
      // Dawn: the pack melts away from the island.
      for (const w of wolves) {
        if (w.active) { w.mode = WOLF_RETREAT; w.timer = 2.5; }
      }
      // Regrow: a harvested plant with days left comes back one day sooner.
      for (const r of resources) {
        if (r.active && r.regrow > 0) {
          r.regrow -= 1;
          if (r.regrow === 0) { r.hp = r.maxHp; }
        }
      }
      state.score += SCORE.day;
      if (day.num === DAY.goal + 1) {
        let beaconLit = false;
        for (const b of buildings) if (b.active && b.id === BUILD_BEACON && b.lit) beaconLit = true;
        if (beaconLit) {
          state.won = true;
          return EVT_WIN;
        }
      }
      return EVT_DAWN;
    }
    day.night = day.t >= DAY.day;
    if (!wasNight && day.night && !harmless) {
      // Night falls: the pack comes out.
      const count = Math.min(WOLF.night1 + (day.num - 1), WOLF.max);
      day.wolvesTonight = count;
      for (let i = 0; i < count; i += 1) spawnWolf();
      return EVT_GROWL;
    }
    return 0;
  }

  /** One wolf's brain: stalk, circle, wind up, lunge, chew through spikes, retreat. */
  function updateWolves(dt, harmless) {
    let events = 0;
    for (const w of wolves) {
      if (!w.active) continue;
      if (w.flash > 0) w.flash -= dt;
      if (w.biteCd > 0) w.biteCd -= dt;
      if (w.chewCd > 0) w.chewCd -= dt;
      const d = dist(w.x, w.y, player.x, player.y);
      const toPlayer = angTo(w.x, w.y, player.x, player.y);
      const { fire, d: fireD } = nearestFire(w.x, w.y);
      const fireLight = fire ? RECIPES[fire.id].light : 0;
      const torchOut = player.tool === TOOL_TORCH;

      // Firelight and a raised torch keep the pack at bay.
      let warded = false;
      if (fire && fireD < fireLight + WOLF.firePad) warded = true;
      if (torchOut && d < WOLF.torchWard) warded = true;

      if (harmless) {
        w.mode = WOLF_STALK;
        continue;
      }
      if (w.mode === WOLF_RETREAT) {
        w.timer -= dt;
        const away = angTo(player.x, player.y, w.x, w.y);
        w.x += Math.cos(away) * WOLF.retreat * dt;
        w.y += Math.sin(away) * WOLF.retreat * dt;
        w.face = away;
        resolveSolids(w, WOLF.r, true);
        if (w.timer <= 0) {
          if (day.night) w.mode = WOLF_STALK;
          else w.active = false; // fled at dawn
        }
        continue;
      }
      if (warded && w.mode !== WOLF_LUNGE) {
        // Pace just outside the light, waiting for a mistake.
        const want = fireLight + WOLF.firePad + 12;
        const dir = fireD < want ? -1 : 1;
        const a = angTo(fire ? fire.x : player.x, fire ? fire.y : player.y, w.x, w.y);
        w.x += Math.cos(a) * dir * WOLF.circle * 0.6 * dt;
        w.y += Math.sin(a) * dir * WOLF.circle * 0.6 * dt;
        w.face = toPlayer;
        resolveSolids(w, WOLF.r, true);
        continue;
      }
      if (w.mode === WOLF_STALK) {
        w.face = toPlayer;
        w.x += Math.cos(toPlayer) * WOLF.stalk * dt;
        w.y += Math.sin(toPlayer) * WOLF.stalk * dt;
        resolveSolids(w, WOLF.r, true);
        // A spike wall in the way gets chewed, not walked around.
        for (const b of buildings) {
          if (!b.active || b.id !== BUILD_SPIKES) continue;
          if (dist(w.x, w.y, b.x, b.y) < RECIPES[b.id].r + WOLF.r + 4) {
            w.mode = WOLF_CHEW; w.timer = WOLF.chewGap; w.chewTarget = b;
          }
        }
        if (d < WOLF.circleR * 1.6) { w.mode = WOLF_CIRCLE; w.timer = 1 + random() * 1.5; }
      } else if (w.mode === WOLF_CIRCLE) {
        w.timer -= dt;
        const tangent = toPlayer + (Math.PI / 2) * w.circleDir;
        w.x += Math.cos(tangent) * WOLF.circle * dt;
        w.y += Math.sin(tangent) * WOLF.circle * dt;
        w.x += Math.cos(toPlayer) * WOLF.stalk * 0.25 * dt;
        w.y += Math.sin(toPlayer) * WOLF.stalk * 0.25 * dt;
        w.face = toPlayer;
        resolveSolids(w, WOLF.r, true);
        if (w.timer <= 0 || d < WOLF.windupR) { w.mode = WOLF_WINDUP; w.timer = WOLF.windupT; }
      } else if (w.mode === WOLF_WINDUP) {
        w.timer -= dt;
        w.face = toPlayer;
        if (w.timer <= 0) {
          w.mode = WOLF_LUNGE; w.timer = WOLF.lungeT;
          w.lx = player.x; w.ly = player.y;
        }
      } else if (w.mode === WOLF_LUNGE) {
        w.timer -= dt;
        const a = angTo(w.x, w.y, w.lx, w.ly);
        w.x += Math.cos(a) * WOLF.lunge * dt;
        w.y += Math.sin(a) * WOLF.lunge * dt;
        w.face = a;
        resolveSolids(w, WOLF.r, true);
        if (d < WOLF.r + PLAYER.radius + 4 && w.biteCd <= 0) {
          w.biteCd = WOLF.biteGap;
          const died = hurtPlayer(WOLF.bite, 'wolves');
          events |= EVT_HURT;
          addPopup('-' + WOLF.bite + ' HP', player.x, player.y - 30, PALETTE.danger);
          if (died) events |= EVT_OVER;
          w.mode = WOLF_RETREAT; w.timer = 1.1;
        } else if (w.timer <= 0) {
          w.mode = WOLF_CIRCLE; w.timer = 0.8 + random() * 1.2;
        }
      } else if (w.mode === WOLF_CHEW) {
        w.timer -= dt;
        const b = w.chewTarget;
        if (!b || !b.active) { w.mode = WOLF_STALK; continue; }
        w.face = angTo(w.x, w.y, b.x, b.y);
        if (w.chewCd <= 0) {
          w.chewCd = WOLF.chewGap;
          b.hp -= 1;
          burst(P_SPARK, b.x, b.y, 4, PALETTE.fibreGold, '#ffffff', 70, 0);
          if (b.hp <= 0) {
            b.active = false;
            addPopup('Spike wall destroyed!', b.x, b.y - 26, PALETTE.danger);
            w.mode = WOLF_STALK;
          }
        }
        if (w.timer <= 0 && b.active) { w.mode = WOLF_STALK; }
      }
    }
    return events;
  }

  function updateDrops(dt) {
    let events = 0;
    for (const d of drops) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) { d.active = false; continue; }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= 0.86;
      d.vy *= 0.86;
      if (dist(d.x, d.y, player.x, player.y) < PLAYER.pickupR) {
        d.active = false;
        inv[d.item] = (inv[d.item] || 0) + d.n;
        addPopup('+' + d.n + ' ' + d.item, player.x, player.y - 26, PALETTE.accent);
        events |= EVT_PICKUP;
      }
    }
    return events;
  }

  function updateParticles(dt) {
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    // Campfire embers rise on their own.
    for (const b of buildings) {
      if (!b.active || !b.lit) continue;
      b.flame += dt;
      if (random() < dt * 14) {
        addParticle(P_EMBER, b.x + (random() - 0.5) * 16, b.y - 6,
          (random() - 0.5) * 12, -26 - random() * 22, 2 + random() * 2,
          0.7 + random() * 0.6, random() < 0.5 ? PALETTE.fireMid : PALETTE.fireCore, -14);
      }
    }
  }

  function updatePopups(dt) {
    for (const p of popups) {
      if (!p.active) continue;
      p.life -= dt;
      p.y -= 22 * dt;
      if (p.life <= 0) p.active = false;
    }
  }

  /**
   * One fixed step. `ctrl` carries movement, aim and one-shot actions for this step:
   * { mx, my, aimX, aimY, swing, roll }. With `harmless` set (the title screen's
   * backdrop) the clock runs but nothing spawns, nothing hungers, nothing bites.
   */
  function step(dt, ctrl, harmless = false) {
    let events = 0;
    if (state.over || state.won) return events;
    state.elapsed += dt;

    // Timers.
    if (player.swing > 0) player.swing -= dt;
    if (player.swingCd > 0) player.swingCd -= dt;
    if (player.rollCd > 0) player.rollCd -= dt;
    if (player.invuln > 0) player.invuln -= dt;
    for (const r of resources) if (r.shake > 0) r.shake -= dt;

    // Movement: roll first (a burst in the facing direction), else walk.
    player.moving = false;
    if (ctrl.roll && player.rollCd <= 0 && player.roll <= 0) {
      player.roll = PLAYER.rollTime;
      player.rollCd = PLAYER.rollCooldown;
      player.invuln = Math.max(player.invuln, PLAYER.rollInvuln);
      events |= EVT_ROLL;
      burst(P_DUST, player.x, player.y + 8, 6, '#cbb98f', '#9c8359', 50, 0);
    }
    if (player.roll > 0) {
      player.roll -= dt;
      player.x += Math.cos(player.face) * PLAYER.rollSpeed * dt;
      player.y += Math.sin(player.face) * PLAYER.rollSpeed * dt;
      player.moving = true;
    } else if (ctrl.mx !== 0 || ctrl.my !== 0) {
      const sp = PLAYER.speed;
      player.x += ctrl.mx * sp * dt;
      player.y += ctrl.my * sp * dt;
      player.face = Math.atan2(ctrl.my, ctrl.mx);
      player.moving = true;
      player.walkPhase += dt * 9;
    }
    resolveSolids(player, PLAYER.radius);
    player.x = clamp(player.x, 40, FIELD.width - 40);
    player.y = clamp(player.y, FIELD.skyHeight + 16, FIELD.height - 16);

    if (ctrl.swing) events |= swingAt(ctrl.aimX, ctrl.aimY);

    // Fire and shelter around the player, for warmth and hunger.
    const { fire, d: fireD } = nearestFire(player.x, player.y);
    state.nearFire = !!fire && fireD < RECIPES[fire.id].warm;
    state.inShelter = false;
    for (const b of buildings) {
      if (b.active && b.id === BUILD_SHELTER && dist(player.x, player.y, b.x, b.y) < RECIPES[b.id].shelterR) {
        state.inShelter = true;
      }
    }

    // Needs: hunger drains with effort, warmth with the night.
    if (!harmless) {
      let drain = NEEDS.hungerIdle;
      if (player.moving) drain = NEEDS.hungerWalk;
      if (player.roll > 0) drain += NEEDS.hungerRoll;
      if (state.inShelter) drain *= NEEDS.shelterHunger;
      player.hunger -= drain * dt;
      if (player.hunger < 0) player.hunger = 0;
      if (state.nearFire) {
        player.warmth = clamp(player.warmth + NEEDS.warmthFire * dt, 0, PLAYER.maxWarmth);
      } else if (day.night) {
        let loss = NEEDS.warmthNight;
        if (player.tool === TOOL_TORCH) loss *= NEEDS.warmthTorch;
        player.warmth = clamp(player.warmth - loss * dt, 0, PLAYER.maxWarmth);
      } else {
        player.warmth = clamp(player.warmth + NEEDS.warmthDay * dt, 0, PLAYER.maxWarmth);
      }
      if (state.inShelter) {
        player.hp = clamp(player.hp + NEEDS.shelterHeal * dt, 0, PLAYER.maxHp);
      }
      if (player.hunger <= 0) {
        player.hp -= NEEDS.starveDps * dt;
        state.warning = 'Starving — eat berries (F)!';
        if (player.hp <= 0) {
          player.hp = 0; state.over = true; state.death = DEATHS.starved;
          events |= EVT_OVER;
        }
      } else if (player.warmth <= 0) {
        player.hp -= NEEDS.freezeDps * dt;
        state.warning = 'Freezing — get to the fire!';
        if (player.hp <= 0) {
          player.hp = 0; state.over = true; state.death = DEATHS.frozen;
          events |= EVT_OVER;
        }
      } else if (player.hp <= NEEDS.lowHp) {
        state.warning = 'Wounded — dodge wolves or rest in a shelter!';
      } else if (player.hunger <= NEEDS.lowHunger) {
        state.warning = 'Hungry — eat berries (F)!';
      } else if (player.warmth <= NEEDS.lowWarmth) {
        state.warning = 'Cold — get to the fire!';
      } else {
        state.warning = '';
      }
    }

    events |= updateDayNight(dt, harmless);
    if (state.won) {
      events |= EVT_WIN;
      return events;
    }
    if (state.over) {
      updateParticles(dt);
      updatePopups(dt);
      return events;
    }
    if (!harmless) events |= updateWolves(dt, harmless);
    else updateWolves(dt, true);
    events |= updateDrops(dt);
    updateParticles(dt);
    updatePopups(dt);
    return events;
  }

  /** How dark the night is right now, 0 (day) to 1 (deep night). */
  function nightAlpha() {
    if (!day.night) {
      // Dusk fades in over the last minutes of daylight.
      if (day.t < DAY.duskAt) return 0;
      return clamp((day.t - DAY.duskAt) / (DAY.day - DAY.duskAt), 0, 1) * 0.55;
    }
    // Night deepens, then pales toward the pre-dawn.
    if (day.t < DAY.day + 6) return 0.55 + ((day.t - DAY.day) / 6) * 0.35;
    if (day.t > DAY.dawnAt) return clamp(0.9 - ((day.t - DAY.dawnAt) / (DAY.length - DAY.dawnAt)) * 0.9, 0, 0.9);
    return 0.9;
  }

  reset();
  return {
    state, reset, step, swingAt, tryBuild, previewBuild, validateBuild, canAfford,
    eatBerry, selectTool, nearestFire, driveWolfOff, hurtPlayer, nightAlpha,
  };
}

