// Ashen Lantern — drawing only. The world's state and the current screen go in,
// pixels come out. The island terrain is painted once to an offscreen canvas at boot;
// everything that moves is drawn fresh each frame, Y-sorted so nearer things overlap
// farther ones. Night is a dark veil with holes of warm light punched through it.

import {
  BUILD_BEACON,
  BUILD_FIRE,
  BUILD_SHELTER,
  BUILD_SPIKES,
  DAY,
  FIELD,
  FONT,
  ISLAND,
  PALETTE,
  PLAYER,
  POND,
  BOAT,
  RECIPES,
  RES_BUSH,
  RES_GRASS,
  RES_ROCK,
  RES_TREE,
  SCORE,
  TOOL_AXE,
  TOOL_SPEAR,
  TOOL_TORCH,
  TOOLS,
  UI_FONT,
  islandDist,
  pondDist,
  shorePoint,
} from './config.js';
import { P_DUST, P_EMBER, P_LEAF, P_SPARK, WOLF_LUNGE, WOLF_WINDUP } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_BUILD = 'build';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(hexA, hexB, t) {
  const a = hexRgb(hexA);
  const b = hexRgb(hexB);
  return `rgb(${Math.round(lerp(a[0], b[0], t))}, ${Math.round(lerp(a[1], b[1], t))}, ${Math.round(lerp(a[2], b[2], t))})`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Text that only rebuilds when its number changes, so a frame allocates nothing. */
function cachedNum(prefix, suffix = '') {
  let value = -1;
  let text = '';
  return (next) => {
    if (next !== value) {
      value = next;
      text = prefix + next + suffix;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const dark = document.createElement('canvas');
  dark.width = FIELD.width;
  dark.height = FIELD.height;
  const dctx = dark.getContext('2d');

  const hpLabel = cachedNum('', '/100');
  const hungerLabel = cachedNum('', '/100');
  const warmthLabel = cachedNum('', '/100');
  const dayLabel = cachedNum('Day ', ' / 5');
  const scoreLabel = cachedNum('Score ', '');
  const woodLabel = cachedNum('', '');
  const stoneLabel = cachedNum('', '');
  const fibreLabel = cachedNum('', '');
  const berryLabel = cachedNum('', '');

  // ---- terrain, painted once -------------------------------------------
  const terrain = document.createElement('canvas');
  terrain.width = FIELD.width;
  terrain.height = FIELD.height;

  // Clouds drift; stars and flowers are fixed.
  const clouds = [];
  const stars = [];
  const flowers = [];
  const speckles = [];
  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 7; i += 1) {
    clouds.push({ x: rnd() * FIELD.width, y: 18 + rnd() * 62, s: 0.7 + rnd() * 0.9, v: 4 + rnd() * 5 });
  }
  for (let i = 0; i < 90; i += 1) {
    stars.push({ x: rnd() * FIELD.width, y: rnd() * 150, r: 0.6 + rnd() * 1.3, p: rnd() * 6.28 });
  }
  for (let i = 0; i < 46; i += 1) {
    flowers.push({ x: 0, y: 0, c: ['#e8e36a', '#e58bb1', '#f2f2f2'][i % 3] });
  }
  for (let i = 0; i < 260; i += 1) {
    speckles.push({ x: 0, y: 0 });
  }

  function scatterOnGrass(list, count) {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < 800) {
      guard += 1;
      const a = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd()) * 0.86;
      const x = ISLAND.cx + Math.cos(a) * ISLAND.rx * rad;
      const y = ISLAND.cy + Math.sin(a) * ISLAND.ry * rad;
      if (islandDist(x, y) > 0.9 || pondDist(x, y) < 1.1) continue;
      list[placed].x = x;
      list[placed].y = y;
      placed += 1;
    }
    return placed;
  }
  scatterOnGrass(flowers, flowers.length);
  scatterOnGrass(speckles, speckles.length);
  paintTerrain(terrain.getContext('2d'));

  function paintTerrain(g) {
    // Sea.
    const sea = g.createLinearGradient(0, 0, 0, FIELD.height);
    sea.addColorStop(0, PALETTE.seaMid);
    sea.addColorStop(1, PALETTE.seaDeep);
    g.fillStyle = sea;
    g.fillRect(0, 0, FIELD.width, FIELD.height);
    // Soft wave rings.
    g.strokeStyle = 'rgba(217, 238, 233, 0.16)';
    g.lineWidth = 3;
    for (let i = 0; i < 9; i += 1) {
      const a = rnd() * Math.PI * 2;
      const rx = 130 + rnd() * 420;
      const ry = 60 + rnd() * 190;
      g.beginPath();
      g.ellipse(640 + Math.cos(a) * rx, 400 + Math.sin(a) * ry, 46 + rnd() * 60, 10 + rnd() * 8, 0, 0, Math.PI * 2);
      g.stroke();
    }
    // Sand ring, then grass.
    g.fillStyle = PALETTE.sandOuter;
    g.beginPath();
    g.ellipse(ISLAND.cx, ISLAND.cy, ISLAND.rx, ISLAND.ry, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PALETTE.sandInner;
    g.beginPath();
    g.ellipse(ISLAND.cx, ISLAND.cy, ISLAND.rx - 16, ISLAND.ry - 13, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PALETTE.grass;
    g.beginPath();
    g.ellipse(ISLAND.cx, ISLAND.cy, ISLAND.rx - ISLAND.beach, ISLAND.ry - ISLAND.beach * 0.7, 0, 0, Math.PI * 2);
    g.fill();
    // Grass shading: warm centre, darker edge.
    const warm = g.createRadialGradient(ISLAND.cx, ISLAND.cy - 30, 60, ISLAND.cx, ISLAND.cy, 480);
    warm.addColorStop(0, 'rgba(109, 154, 84, 0.55)');
    warm.addColorStop(1, 'rgba(74, 117, 61, 0.0)');
    g.fillStyle = warm;
    g.beginPath();
    g.ellipse(ISLAND.cx, ISLAND.cy, ISLAND.rx - ISLAND.beach, ISLAND.ry - ISLAND.beach * 0.7, 0, 0, Math.PI * 2);
    g.fill();
    // Footpaths: centre crossroads to pond, beach and trees.
    g.strokeStyle = PALETTE.path;
    g.lineWidth = 15;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(640, 400);
    g.lineTo(330, 510);
    g.moveTo(640, 400);
    g.lineTo(1000, 545);
    g.moveTo(640, 400);
    g.lineTo(640, 210);
    g.moveTo(640, 400);
    g.lineTo(880, 300);
    g.stroke();
    g.strokeStyle = PALETTE.pathEdge;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(640, 400);
    g.lineTo(330, 510);
    g.moveTo(640, 400);
    g.lineTo(1000, 545);
    g.stroke();
    // Pond.
    const pond = g.createRadialGradient(POND.cx, POND.cy, 8, POND.cx, POND.cy, 96);
    pond.addColorStop(0, PALETTE.pondShallow);
    pond.addColorStop(1, PALETTE.pondDeep);
    g.fillStyle = pond;
    g.beginPath();
    g.ellipse(POND.cx, POND.cy, POND.rx, POND.ry, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(217, 238, 233, 0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(POND.cx, POND.cy, POND.rx - 12, POND.ry - 10, 0, 0.3, 2.4);
    g.stroke();
    // Rowboat.
    g.save();
    g.translate(BOAT.x, BOAT.y);
    g.rotate(BOAT.angle);
    g.fillStyle = '#7a5230';
    g.beginPath();
    g.ellipse(0, 0, 34, 13, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5d3d22';
    g.fillRect(-26, -3, 52, 6);
    g.fillStyle = '#8a6240';
    g.fillRect(-8, -9, 16, 18);
    g.restore();
    return true;
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }

  function text(str, x, y, size, color, align = 'left', font = UI_FONT) {
    ctx.font = `${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function skyColors(t) {
    // t: seconds into the day. Returns [top, bottom] for the sky gradient.
    if (t < 8) return [PALETTE.skyDawnTop, PALETTE.skyDawnBot];
    if (t < DAY.duskAt) return [PALETTE.skyDayTop, PALETTE.skyDayBot];
    if (t < DAY.day) return [PALETTE.skyDuskTop, PALETTE.skyDuskBot];
    return [PALETTE.skyNightTop, PALETTE.skyNightBot];
  }

  function drawSky(state, elapsed) {
    const t = state.day.t;
    const [top, bot] = skyColors(t);
    const g = ctx.createLinearGradient(0, 0, 0, FIELD.skyHeight + 30);
    g.addColorStop(0, top);
    g.addColorStop(1, bot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FIELD.width, FIELD.skyHeight + 30);
    // Sun by day, moon by night, arcing across the sky band.
    const frac = t / DAY.length;
    const sx = 90 + frac * (FIELD.width - 180);
    const sy = 96 - Math.sin(frac * Math.PI) * 62;
    if (!state.day.night) {
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(sx, sy, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 233, 168, 0.25)';
      ctx.beginPath();
      ctx.arc(sx, sy, 30, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#e8ecf4';
      ctx.beginPath();
      ctx.arc(sx, sy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.skyNightTop;
      ctx.beginPath();
      ctx.arc(sx + 6, sy - 4, 12, 0, Math.PI * 2);
      ctx.fill();
      for (const s of stars) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + 0.4 * Math.abs(Math.sin(elapsed * 0.7 + s.p))})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Clouds drift slowly.
    ctx.fillStyle = state.day.night ? 'rgba(120, 130, 160, 0.25)' : 'rgba(255, 255, 255, 0.85)';
    for (const c of clouds) {
      const cx = ((c.x + elapsed * c.v) % (FIELD.width + 220)) - 110;
      ctx.beginPath();
      ctx.ellipse(cx, c.y, 52 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 34 * c.s, c.y + 4, 36 * c.s, 10 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFlowersAndSpeckles() {
    for (const s of speckles) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const f of flowers) {
      ctx.fillStyle = f.c;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a5a20';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawResource(r, elapsed) {
    const shake = r.shake > 0 ? Math.sin(elapsed * 40) * 2 * r.shake : 0;
    if (r.kind === RES_TREE) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.beginPath();
      ctx.ellipse(r.x, r.y + 8, 22, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.trunk;
      ctx.fillRect(r.x - 4, r.y - 6, 8, 16);
      ctx.fillStyle = PALETTE.pineDark;
      ctx.beginPath();
      ctx.moveTo(r.x + shake - 20, r.y - 2);
      ctx.lineTo(r.x + shake, r.y - 44);
      ctx.lineTo(r.x + shake + 20, r.y - 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.pine;
      ctx.beginPath();
      ctx.moveTo(r.x + shake - 16, r.y - 14);
      ctx.lineTo(r.x + shake, r.y - 50);
      ctx.lineTo(r.x + shake + 16, r.y - 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.pineLight;
      ctx.beginPath();
      ctx.moveTo(r.x + shake - 10, r.y - 26);
      ctx.lineTo(r.x + shake, r.y - 52);
      ctx.lineTo(r.x + shake + 10, r.y - 26);
      ctx.closePath();
      ctx.fill();
      if (r.hp < r.maxHp) {
        ctx.fillStyle = PALETTE.barTrack;
        ctx.fillRect(r.x - 14, r.y - 58, 28, 4);
        ctx.fillStyle = PALETTE.good;
        ctx.fillRect(r.x - 14, r.y - 58, 28 * (r.hp / r.maxHp), 4);
      }
    } else if (r.kind === RES_ROCK) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.beginPath();
      ctx.ellipse(r.x, r.y + 8, 20, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.rockDark;
      ctx.beginPath();
      ctx.moveTo(r.x - 18, r.y + 8);
      ctx.lineTo(r.x - 12, r.y - 12);
      ctx.lineTo(r.x + 8, r.y - 16);
      ctx.lineTo(r.x + 18, r.y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.rock;
      ctx.beginPath();
      ctx.moveTo(r.x - 13, r.y + 8);
      ctx.lineTo(r.x - 9, r.y - 9);
      ctx.lineTo(r.x + 7, r.y - 12);
      ctx.lineTo(r.x + 13, r.y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.rockLight;
      ctx.beginPath();
      ctx.moveTo(r.x - 6, r.y - 8);
      ctx.lineTo(r.x + 2, r.y - 11);
      ctx.lineTo(r.x + 8, r.y - 2);
      ctx.lineTo(r.x - 2, r.y + 2);
      ctx.closePath();
      ctx.fill();
    } else if (r.kind === RES_BUSH) {
      ctx.fillStyle = PALETTE.bush;
      ctx.beginPath();
      ctx.arc(r.x - 8, r.y, 10, 0, Math.PI * 2);
      ctx.arc(r.x + 8, r.y, 10, 0, Math.PI * 2);
      ctx.arc(r.x, r.y - 8, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.bushLight;
      ctx.beginPath();
      ctx.arc(r.x - 4, r.y - 6, 7, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 + 0.6;
        ctx.fillStyle = i % 2 ? PALETTE.berry : PALETTE.berryBright;
        ctx.beginPath();
        ctx.arc(r.x + Math.cos(a) * 8, r.y + Math.sin(a) * 6 - 2, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Fibre tuft: golden grass blades.
      ctx.strokeStyle = PALETTE.fibreGold;
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.moveTo(r.x + i * 4, r.y + 6);
        ctx.quadraticCurveTo(r.x + i * 5, r.y - 6, r.x + i * 7, r.y - 12);
        ctx.stroke();
      }
    }
  }

  function drawDrop(d) {
    const bob = Math.sin(d.life * 6) * 1.5;
    ctx.save();
    ctx.translate(d.x, d.y + bob);
    if (d.item === 'wood') {
      ctx.fillStyle = '#8a6240';
      ctx.fillRect(-8, -3, 16, 6);
      ctx.fillStyle = '#a97c50';
      ctx.fillRect(-8, -3, 16, 2);
    } else if (d.item === 'stone') {
      ctx.fillStyle = PALETTE.rock;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.rockLight;
      ctx.beginPath();
      ctx.arc(-2, -2, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.item === 'berries') {
      ctx.fillStyle = PALETTE.berry;
      ctx.beginPath();
      ctx.arc(-3, 0, 3.4, 0, Math.PI * 2);
      ctx.arc(3, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = PALETTE.fibreGold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, 4);
      ctx.lineTo(0, -6);
      ctx.lineTo(6, 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBuilding(b, elapsed) {
    const r = RECIPES[b.id];
    if (b.id === BUILD_FIRE || b.id === BUILD_BEACON) {
      const flick = 1 + Math.sin(elapsed * 9 + b.flame) * 0.12 + Math.sin(elapsed * 23 + b.flame * 2) * 0.06;
      // Stone ring.
      ctx.fillStyle = PALETTE.rockDark;
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(b.x + Math.cos(a) * 17, b.y + Math.sin(a) * 10, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Logs.
      ctx.strokeStyle = '#5d3d22';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(b.x - 12, b.y + 4);
      ctx.lineTo(b.x + 12, b.y - 4);
      ctx.moveTo(b.x - 12, b.y - 4);
      ctx.lineTo(b.x + 12, b.y + 4);
      ctx.stroke();
      // Flame.
      const h = (b.id === BUILD_BEACON ? 34 : 24) * flick;
      ctx.fillStyle = PALETTE.fireOuter;
      ctx.beginPath();
      ctx.moveTo(b.x - 9, b.y + 2);
      ctx.quadraticCurveTo(b.x - 12, b.y - h * 0.6, b.x, b.y - h);
      ctx.quadraticCurveTo(b.x + 12, b.y - h * 0.6, b.x + 9, b.y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.fireMid;
      ctx.beginPath();
      ctx.moveTo(b.x - 6, b.y + 2);
      ctx.quadraticCurveTo(b.x - 7, b.y - h * 0.45, b.x, b.y - h * 0.66);
      ctx.quadraticCurveTo(b.x + 7, b.y - h * 0.45, b.x + 6, b.y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.fireCore;
      ctx.beginPath();
      ctx.arc(b.x, b.y - 4, 4.5 * flick, 0, Math.PI * 2);
      ctx.fill();
      if (b.id === BUILD_BEACON) {
        ctx.strokeStyle = '#6b4a26';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(b.x - 16, b.y + 16);
        ctx.lineTo(b.x - 16, b.y - 26);
        ctx.moveTo(b.x + 16, b.y + 16);
        ctx.lineTo(b.x + 16, b.y - 26);
        ctx.stroke();
      }
    } else if (b.id === BUILD_SHELTER) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + 10, 34, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a6b42';
      ctx.beginPath();
      ctx.moveTo(b.x - 30, b.y + 10);
      ctx.lineTo(b.x, b.y - 30);
      ctx.lineTo(b.x + 30, b.y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a9855a';
      ctx.beginPath();
      ctx.moveTo(b.x - 22, b.y + 10);
      ctx.lineTo(b.x, b.y - 22);
      ctx.lineTo(b.x + 22, b.y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#4a3421';
      ctx.beginPath();
      ctx.moveTo(b.x - 10, b.y + 10);
      ctx.lineTo(b.x, b.y - 12);
      ctx.lineTo(b.x + 10, b.y + 10);
      ctx.closePath();
      ctx.fill();
    } else {
      // Spike wall: a row of sharpened stakes.
      ctx.fillStyle = '#7a5230';
      for (let i = -2; i <= 2; i += 1) {
        const sx = b.x + i * 12;
        ctx.beginPath();
        ctx.moveTo(sx - 5, b.y + 12);
        ctx.lineTo(sx, b.y - 16);
        ctx.lineTo(sx + 5, b.y + 12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#a9855a';
      ctx.fillRect(b.x - 28, b.y + 4, 56, 4);
    }
    if (b.hp < b.maxHp) {
      ctx.fillStyle = PALETTE.barTrack;
      ctx.fillRect(b.x - 18, b.y - r.r - 16, 36, 4);
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(b.x - 18, b.y - r.r - 16, 36 * (b.hp / b.maxHp), 4);
    }
  }

  function drawWolf(w, elapsed) {
    const crouch = w.mode === WOLF_WINDUP ? 3 : w.mode === WOLF_LUNGE ? -2 : 0;
    const flash = w.flash > 0;
    ctx.save();
    ctx.translate(w.x, w.y + crouch);
    ctx.rotate(Math.sin(elapsed * 2 + w.x) * 0.03);
    // Body: low, dark, with a raised hackle ridge.
    ctx.fillStyle = flash ? '#5a6a8a' : PALETTE.wolfFur;
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = flash ? '#6a7a9a' : PALETTE.wolfBack;
    ctx.beginPath();
    ctx.ellipse(-2, -5, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head toward its facing.
    const hx = Math.cos(w.face) * 18;
    const hy = Math.sin(w.face) * 8;
    ctx.fillStyle = flash ? '#5a6a8a' : PALETTE.wolfFur;
    ctx.beginPath();
    ctx.arc(hx, hy - 4, 8, 0, Math.PI * 2);
    ctx.fill();
    // Ears.
    ctx.beginPath();
    ctx.moveTo(hx - 5, hy - 9);
    ctx.lineTo(hx - 3, hy - 16);
    ctx.lineTo(hx + 1, hy - 9);
    ctx.moveTo(hx + 3, hy - 9);
    ctx.lineTo(hx + 6, hy - 15);
    ctx.lineTo(hx + 8, hy - 8);
    ctx.fill();
    // Tail.
    ctx.strokeStyle = flash ? '#5a6a8a' : PALETTE.wolfFur;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-18, -2);
    ctx.quadraticCurveTo(-28, -6 + Math.sin(elapsed * 5) * 3, -30, 2);
    ctx.stroke();
    ctx.restore();
    if (w.mode === WOLF_WINDUP) {
      text('!', w.x, w.y - 30, 22, PALETTE.danger, 'center', FONT);
    }
  }

  /** Glowing amber eyes, drawn after the night veil so they shine through the dark. */
  function drawWolfEyes(w) {
    const crouch = w.mode === WOLF_WINDUP ? 3 : w.mode === WOLF_LUNGE ? -2 : 0;
    const hx = w.x + Math.cos(w.face) * 18;
    const hy = w.y + crouch + Math.sin(w.face) * 8 - 4;
    const eg = ctx.createRadialGradient(hx + 3, hy - 1, 0, hx + 3, hy - 1, 18);
    eg.addColorStop(0, PALETTE.wolfEyeGlow);
    eg.addColorStop(1, 'rgba(255, 170, 34, 0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(hx + 3, hy - 1, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.wolfEye;
    ctx.beginPath();
    ctx.arc(hx + 1, hy - 1, 2, 0, Math.PI * 2);
    ctx.arc(hx + 5, hy - 1, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlayer(p, state, elapsed) {
    const bob = p.moving ? Math.sin(p.walkPhase) * 2 : Math.sin(elapsed * 2) * 1;
    const blink = p.invuln > 0 && Math.floor(elapsed * 12) % 2 === 0;
    if (blink) return;
    ctx.save();
    ctx.translate(p.x, p.y + bob * 0.4);
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 12 - bob * 0.4, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak.
    ctx.fillStyle = PALETTE.cloak;
    ctx.beginPath();
    ctx.moveTo(-11, 12);
    ctx.quadraticCurveTo(-13, -6, -6, -10);
    ctx.lineTo(6, -10);
    ctx.quadraticCurveTo(13, -6, 11, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.cloakLight;
    ctx.beginPath();
    ctx.moveTo(-6, 10);
    ctx.lineTo(-3, -8);
    ctx.lineTo(3, -8);
    ctx.lineTo(6, 10);
    ctx.closePath();
    ctx.fill();
    // Scarf.
    ctx.fillStyle = PALETTE.scarf;
    ctx.fillRect(-7, -8, 14, 4);
    // Head.
    ctx.fillStyle = PALETTE.skin;
    ctx.beginPath();
    ctx.arc(0, -14, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.hair;
    ctx.beginPath();
    ctx.arc(0, -16, 8, Math.PI, Math.PI * 2);
    ctx.fill();
    // Lantern swings at her side.
    const swing = Math.sin(elapsed * 2.2) * 0.14 + (p.moving ? Math.sin(p.walkPhase) * 0.1 : 0);
    const lx = 14 + Math.sin(swing) * 4;
    const ly = 2 + Math.cos(swing) * 2;
    ctx.strokeStyle = '#3a2c18';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, -4);
    ctx.lineTo(lx, ly - 4);
    ctx.stroke();
    ctx.fillStyle = '#2c2113';
    ctx.fillRect(lx - 4, ly - 4, 8, 10);
    ctx.fillStyle = PALETTE.lantern;
    ctx.fillRect(lx - 2, ly - 2, 4, 6);
    // Tool swing arc.
    if (p.swing > 0) {
      const prog = 1 - p.swing / PLAYER.swingTime;
      const a0 = p.face - 1.1 + prog * 2.2;
      ctx.strokeStyle = 'rgba(245, 236, 217, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 30, a0 - 0.4, a0 + 0.4);
      ctx.stroke();
    }
    ctx.restore();
    // Roll cooldown pip under the player.
    if (p.rollCd > 0) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(p.x - 12, p.y + 18, 24, 3);
      ctx.fillStyle = PALETTE.accent;
      ctx.fillRect(p.x - 12, p.y + 18, 24 * (1 - p.rollCd / PLAYER.rollCooldown), 3);
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      const a = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === P_EMBER) {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (p.kind === P_LEAF) {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.6);
        ctx.globalAlpha = 1;
      } else if (p.kind === P_SPARK) {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a * 0.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    for (const p of state.popups) {
      if (!p.active) continue;
      ctx.globalAlpha = clamp(p.life, 0, 1);
      text(p.text, p.x, p.y, 17, p.color, 'center', FONT);
      ctx.globalAlpha = 1;
    }
  }

  /** The night veil: darkness with warm holes where the lights are. */
  function drawNight(state, nightA) {
    if (nightA <= 0.01) return;
    dctx.clearRect(0, 0, FIELD.width, FIELD.height);
    dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = `rgba(7, 12, 28, ${0.72 * nightA})`;
    dctx.fillRect(0, 0, FIELD.width, FIELD.height);
    dctx.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r) => {
      const g = dctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(0, 0, 0, 1)');
      g.addColorStop(0.65, 'rgba(0, 0, 0, 0.85)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = g;
      dctx.beginPath();
      dctx.arc(x, y, r, 0, Math.PI * 2);
      dctx.fill();
    };
    const p = state.player;
    hole(p.x, p.y, p.tool === TOOL_TORCH ? PLAYER.torchLightR : PLAYER.lanternR);
    for (const b of state.buildings) {
      if (!b.active || !b.lit) continue;
      hole(b.x, b.y, RECIPES[b.id].light);
    }
    ctx.drawImage(dark, 0, 0);
    // Warm bloom around each flame, drawn additively over the dark.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of state.buildings) {
      if (!b.active || !b.lit) continue;
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, RECIPES[b.id].light * 0.7);
      g.addColorStop(0, 'rgba(255, 155, 46, 0.20)');
      g.addColorStop(1, 'rgba(255, 155, 46, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, RECIPES[b.id].light * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function bar(x, y, w, h, frac, color, label, icon) {
    ctx.fillStyle = PALETTE.hudBg;
    roundRectPath(ctx, x - 6, y - 6, w + 12, h + 12, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = PALETTE.barTrack;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, w * clamp(frac, 0, 1)), h);
    text(icon, x - 2, y + h - 2, 15, PALETTE.text, 'right');
    text(label, x + w - 4, y + h - 2, 13, '#ffffff', 'right');
  }

  function drawHud(state, muted) {
    const p = state.player;
    const top = 16;
    // Left: the three survival bars.
    bar(44, top, 210, 15, p.hp / PLAYER.maxHp, PALETTE.hpBar, hpLabel(Math.round(p.hp)), '♥');
    bar(44, top + 26, 210, 15, p.hunger / PLAYER.maxHunger, PALETTE.hungerBar, hungerLabel(Math.round(p.hunger)), '◐');
    bar(44, top + 52, 210, 15, p.warmth / PLAYER.maxWarmth, PALETTE.warmthBar, warmthLabel(Math.round(p.warmth)), '♦');
    if (state.nearFire) {
      ctx.fillStyle = PALETTE.accent;
      roundRectPath(ctx, 38, top + 76, 92, 20, 10);
      ctx.fill();
      text('Warm Fire', 84, top + 90, 13, '#201409', 'center');
    }
    // Centre: day dial, day count, phase, score.
    ctx.fillStyle = PALETTE.hudBg;
    roundRectPath(ctx, FIELD.width / 2 - 130, 10, 260, 56, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    const cx = FIELD.width / 2 - 96;
    const cy = 38;
    ctx.fillStyle = PALETTE.barTrack;
    ctx.beginPath();
    ctx.arc(cx, cy, 19, 0, Math.PI * 2);
    ctx.fill();
    const dayFrac = state.day.t / DAY.length;
    ctx.fillStyle = state.day.night ? '#3a4a6a' : PALETTE.accent;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 19, -Math.PI / 2, -Math.PI / 2 + dayFrac * Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
    text(dayLabel(Math.min(state.day.num, DAY.goal)) + (state.day.num > DAY.goal ? '+' : ''), cx + 30, 32, 22, PALETTE.text, 'left', FONT);
    text((state.day.night ? 'Night' : 'Day') + '  ·  ' + scoreLabel(state.score), cx + 30, 54, 14, PALETTE.muted, 'left');
    // Right: roll, sound, pause hints.
    ctx.fillStyle = PALETTE.hudBg;
    roundRectPath(ctx, FIELD.width - 218, 10, 208, 56, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudBorder;
    ctx.stroke();
    const rollReady = p.rollCd <= 0;
    ctx.fillStyle = rollReady ? PALETTE.good : 'rgba(255, 255, 255, 0.16)';
    roundRectPath(ctx, FIELD.width - 206, 22, 92, 30, 7);
    ctx.fill();
    text(rollReady ? 'Roll [Space]' : 'Roll …', FIELD.width - 160, 42, 14, '#12200f', 'center');
    text((muted ? '[M] Muted' : '[M] Sound'), FIELD.width - 52, 34, 13, PALETTE.text, 'center');
    text('[P] Pause', FIELD.width - 52, 52, 13, PALETTE.muted, 'center');
    // Warning banner.
    if (state.warning) {
      ctx.font = `15px ${UI_FONT}`;
      const w = ctx.measureText(state.warning).width + 56;
      roundRectPath(ctx, FIELD.width / 2 - w / 2, 74, w, 26, 8);
      ctx.fillStyle = 'rgba(120, 30, 20, 0.85)';
      ctx.fill();
      text('⚠  ' + state.warning, FIELD.width / 2, 92, 15, '#ffe1d6', 'center');
    }
    drawDock(state);
  }

  function slot(x, y, w, h, selected) {
    ctx.fillStyle = PALETTE.slotBg;
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = selected ? PALETTE.slotSel : PALETTE.hudBorder;
    ctx.lineWidth = selected ? 2.5 : 1;
    ctx.stroke();
  }

  function drawDock(state) {
    const p = state.player;
    const y = FIELD.height - 66;
    const w = 58;
    const gap = 6;
    const total = w * 9 + gap * 8;
    let x = (FIELD.width - total) / 2;
    // Equipped tool medallion.
    slot(x, y, w, 56, true);
    text(TOOLS[p.tool].name, x + w / 2, y + 44, 12, PALETTE.accent, 'center');
    text(p.tool === TOOL_AXE ? '🪓' : p.tool === TOOL_SPEAR ? '➶' : '🔥', x + w / 2, y + 26, 20, PALETTE.text, 'center');
    x += w + gap;
    // Resource slots.
    const res = [
      ['Wood', woodLabel(state.inv.wood), '🪵'],
      ['Stone', stoneLabel(state.inv.stone), '🪨'],
      ['Fibre', fibreLabel(state.inv.fibre), '🌾'],
      ['Berry', berryLabel(state.inv.berries), '🍒'],
    ];
    for (const [name, count, icon] of res) {
      slot(x, y, w, 56, false);
      text(icon, x + w / 2, y + 24, 19, PALETTE.text, 'center');
      text(name, x + w / 2, y + 42, 11, PALETTE.muted, 'center');
      text(count, x + w - 8, y + 20, 14, PALETTE.text, 'right');
      x += w + gap;
    }
    // Tool slots 1/2/3 + build.
    for (let i = 0; i < 3; i += 1) {
      slot(x, y, w, 56, p.tool === i);
      text(String(i + 1), x + 10, y + 18, 11, PALETTE.muted, 'left');
      text(TOOLS[i].name, x + w / 2, y + 44, 12, p.tool === i ? PALETTE.accent : PALETTE.text, 'center');
      text(i === 0 ? '🪓' : i === 1 ? '➶' : '🔥', x + w / 2, y + 30, 18, PALETTE.text, 'center');
      x += w + gap;
    }
    slot(x, y, w, 56, false);
    text('B', x + 10, y + 18, 11, PALETTE.muted, 'left');
    text('Build', x + w / 2, y + 44, 12, PALETTE.text, 'center');
    text('🔨', x + w / 2, y + 30, 18, PALETTE.text, 'center');
    text('WASD Move · Click/J Tool · F Eat Berry · B Build', FIELD.width - 16, FIELD.height - 10, 12, 'rgba(245, 236, 217, 0.75)', 'right');
  }

  function panel(title, lines, prompt, accent) {
    const width = 640;
    const height = 150 + lines.length * 32;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    ctx.fillStyle = 'rgba(20, 16, 13, 0.88)';
    roundRectPath(ctx, x, y, width, height, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(title, FIELD.width / 2, y + 66, 46, PALETTE.text, 'center', FONT);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      text(line.text, FIELD.width / 2, y + 112 + i * 32, line.size || 19, line.color || PALETTE.muted, 'center', line.font || UI_FONT);
    }
    if (prompt) text(prompt, FIELD.width / 2, y + height - 30, 21, accent || PALETTE.accent, 'center', FONT);
  }

  function drawBuildMenu(state) {
    ctx.fillStyle = 'rgba(8, 10, 20, 0.45)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const width = 700;
    const x = (FIELD.width - width) / 2;
    const y = 150;
    ctx.fillStyle = 'rgba(20, 16, 13, 0.92)';
    roundRectPath(ctx, x, y, width, 340, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    text('Build', FIELD.width / 2, y + 52, 36, PALETTE.text, 'center', FONT);
    text('Click a recipe, then click the island to place it. Esc closes.', FIELD.width / 2, y + 82, 15, PALETTE.muted, 'center');
    let rowY = y + 108;
    for (const r of RECIPES) {
      const afford = state.inv.wood >= r.wood && state.inv.stone >= r.stone && state.inv.fibre >= r.fibre;
      const sel = state.buildSel === r.id;
      ctx.fillStyle = sel ? 'rgba(240, 184, 76, 0.16)' : 'rgba(255, 255, 255, 0.04)';
      roundRectPath(ctx, x + 24, rowY, width - 48, 48, 8);
      ctx.fill();
      ctx.strokeStyle = sel ? PALETTE.slotSel : 'rgba(168, 137, 82, 0.5)';
      ctx.lineWidth = sel ? 2 : 1;
      ctx.stroke();
      text(`[${r.key}] ${r.name}`, x + 44, rowY + 30, 19, afford ? PALETTE.text : PALETTE.muted, 'left', FONT);
      text(r.desc, x + 280, rowY + 30, 14, PALETTE.muted, 'left');
      const cost = `${r.wood}🪵 ${r.stone}🪨 ${r.fibre}🌾`;
      text(cost, x + width - 44, rowY + 30, 15, afford ? PALETTE.accent : PALETTE.danger, 'right');
      rowY += 56;
    }
    text('Wood ' + state.inv.wood + ' · Stone ' + state.inv.stone + ' · Fibre ' + state.inv.fibre, FIELD.width / 2, y + 312, 15, PALETTE.text, 'center');
  }

  /** Paint one frame: sky, island, entities, night, HUD, then the screen's panel.
   * `nightA` (0..1) is the world's darkness value, supplied by the caller. */
  function draw(state, screen, best, muted, nightA) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const elapsed = state.elapsed;
    ctx.drawImage(terrain, 0, 0);
    drawSky(state, elapsed);
    drawFlowersAndSpeckles();

    // Y-sorted entities: resources, drops, buildings, wolves, player.
    const items = [];
    for (const r of state.resources) if (r.active && r.regrow === 0) items.push({ y: r.y, kind: 'res', r });
    for (const d of state.drops) if (d.active) items.push({ y: d.y, kind: 'drop', d });
    for (const b of state.buildings) if (b.active) items.push({ y: b.y, kind: 'build', b });
    for (const w of state.wolves) if (w.active) items.push({ y: w.y, kind: 'wolf', w });
    items.push({ y: state.player.y, kind: 'player' });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      if (it.kind === 'res') drawResource(it.r, elapsed);
      else if (it.kind === 'drop') drawDrop(it.d);
      else if (it.kind === 'build') drawBuilding(it.b, elapsed);
      else if (it.kind === 'wolf') drawWolf(it.w, elapsed);
      else drawPlayer(state.player, state, elapsed);
    }
    drawParticles(state);

    // Night veil + firelight, then the wolves' eyes shining through the dark.
    drawNight(state, nightA);
    for (const w of state.wolves) if (w.active) drawWolfEyes(w);

    if (screen === SCREEN_TITLE) {
      panel('Ashen Lantern', [
        { text: 'Shipwrecked on Ember Isle — survive 5 days and light the Beacon.', size: 19, color: PALETTE.accent, font: FONT },
        { text: 'Gather wood, stone, berries and fibre by day; keep the fire lit by night.' },
        { text: 'WASD / Arrows move · Click / J use tool · 1 Hatchet · 2 Spear · 3 Torch' },
        { text: 'F eat berry · B build menu · Space dodge-roll · P pause · M mute' },
        { text: 'Best survival: Day ' + Math.max(best, 0), color: PALETTE.good },
      ], 'Click or press Space to begin');
      return;
    }
    drawHud(state, muted);
    if (screen === SCREEN_BUILD) {
      drawBuildMenu(state);
      if (state.buildGhost) {
        const g = state.buildGhost;
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = g.ok ? PALETTE.good : PALETTE.danger;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(g.x, g.y, RECIPES[g.id].r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (screen === SCREEN_PAUSED) {
      panel('Paused', [
        { text: 'The island waits for you.' },
        { text: 'Day ' + state.day.num + ' · Score ' + state.score },
      ], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      panel('Lost on Ember Isle', [
        { text: state.death, size: 20, color: PALETTE.accent, font: FONT },
        { text: 'Days survived: ' + state.day.num },
        { text: 'Structures built: ' + state.built + '   ·   Shade wolves driven off: ' + state.wolvesDriven },
        { text: 'Final score: ' + state.score, size: 22, color: PALETTE.accent, font: FONT },
        { text: 'Best survival: Day ' + Math.max(best, 0), color: PALETTE.good },
      ], 'Press Space or click to sail again');
    } else if (screen === SCREEN_WIN) {
      panel('Rescued at Dawn', [
        { text: 'The Beacon was seen. A ship turns toward Ember Isle.', size: 20, color: PALETTE.accent, font: FONT },
        { text: 'Days survived: ' + state.day.num + '   ·   Final score: ' + state.score },
        { text: 'Wren goes home — with a lantern still burning.', color: PALETTE.muted },
      ], 'Press Space or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}


