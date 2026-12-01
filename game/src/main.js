// Ashen Lantern — boot and the one loop. Input is read every frame, the world
// advances in fixed 1/60 s steps, and the renderer paints what is there. The game
// moves between six screens: title, play, build menu, paused, game over, rescued.
//
// ?seed=N fixes the island layout. ?shot=start|play|night|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.

import { BEST_DAYS_KEY, BEST_SCORE_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVT_CHOP,
  EVT_CRAFT,
  EVT_DAWN,
  EVT_EAT,
  EVT_GROWL,
  EVT_HURT,
  EVT_OVER,
  EVT_PICK,
  EVT_PICKUP,
  EVT_ROCK,
  EVT_ROLL,
  EVT_SWING,
  EVT_WIN,
  EVT_WOLF_HIT,
  createWorld,
} from './world.js';
import {
  ACT_BUILD,
  ACT_CANCEL,
  ACT_CONFIRM,
  ACT_EAT,
  ACT_MUTE,
  ACT_PAUSE,
  ACT_TOOL1,
  ACT_TOOL2,
  ACT_TOOL3,
  createInput,
} from './input.js';
import { createAudio } from './audio.js';
import {
  SCREEN_BUILD,
  SCREEN_OVER,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
  SCREEN_WIN,
  createRenderer,
} from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
/** Build-menu geometry, mirrored from the renderer's menu layout. */
const MENU = { x: 290, y: 150, width: 700, rowY: 258, rowH: 48, rowStep: 56 };

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
const state = world.state;

function readBest(key) {
  try {
    return Number.parseInt(window.localStorage.getItem(key) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(state, scene.screen, scene.best, false, world.nightAlpha());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let bestDays = readBest(BEST_DAYS_KEY);
  let bestScore = readBest(BEST_SCORE_KEY);
  let muted = false;
  let accumulator = 0;
  let last = performance.now();
  let pointer = { x: 640, y: 360, down: false, clicked: false };
  let swingQueued = false;
  let rollQueued = false;
  let aimX = 640;
  let aimY = 300;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    swingQueued = false;
    rollQueued = false;
    screen = SCREEN_PLAY;
    announce('Playing. Survive 5 days and light the Beacon.');
  }

  function finishRun() {
    if (state.score > bestScore) {
      bestScore = state.score;
      saveBest(BEST_SCORE_KEY, bestScore);
    }
    if (state.day.num > bestDays) {
      bestDays = state.day.num;
      saveBest(BEST_DAYS_KEY, bestDays);
    }
  }

  function playEvents(events) {
    if (events & EVT_CHOP) audio.chop();
    if (events & EVT_ROCK) audio.rock();
    if (events & EVT_PICK) audio.pluck();
    if (events & EVT_PICKUP) audio.pickup();
    if (events & EVT_CRAFT) audio.craft();
    if (events & EVT_EAT) audio.eat();
    if (events & EVT_GROWL) audio.growl();
    if (events & EVT_WOLF_HIT) audio.yelp();
    if (events & EVT_HURT) audio.hurt();
    if (events & EVT_ROLL) audio.roll();
    if (events & EVT_SWING) audio.swing();
    if (events & EVT_DAWN) audio.dawn();
    if (events & EVT_WIN) audio.win();
  }

  /** A click on the build menu: a recipe row, or a spot on the island. */
  function handleBuildClick(px, py) {
    if (px >= MENU.x + 24 && px <= MENU.x + MENU.width - 24) {
      for (let i = 0; i < 4; i += 1) {
        const top = MENU.rowY + i * MENU.rowStep;
        if (py >= top && py <= top + MENU.rowH) {
          state.buildSel = i;
          audio.pickup();
          return;
        }
      }
    }
    // Anywhere else: try to raise the selected building there.
    const err = world.previewBuild(state.buildSel, px, py);
    if (err === '') {
      if (world.tryBuild(state.buildSel, px, py)) playEvents(EVT_CRAFT);
    } else {
      announce(err);
    }
  }

  function handleActions() {
    const { actions, roll } = input.takeActions();
    if (roll) rollQueued = true;
    const p = input.takePointer();
    pointer = p;
    aimX = p.x;
    aimY = p.y;
    if (p.clicked) swingQueued = true;

    if (actions & ACT_MUTE) {
      muted = audio.setMuted(!muted);
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACT_TOOL1) world.selectTool(0);
    if (actions & ACT_TOOL2) world.selectTool(1);
    if (actions & ACT_TOOL3) world.selectTool(2);
    if (actions & ACT_EAT) {
      if (screen === SCREEN_PLAY && world.eatBerry()) playEvents(EVT_EAT);
    }

    if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN) {
      if (actions & ACT_CONFIRM || p.clicked) {
        audio.ensure();
        startGame();
      }
      return;
    }
    if (screen === SCREEN_PAUSED) {
      if (actions & (ACT_PAUSE | ACT_CONFIRM) || p.clicked) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (screen === SCREEN_BUILD) {
      if (actions & (ACT_CANCEL | ACT_PAUSE | ACT_BUILD)) {
        screen = SCREEN_PLAY;
        state.buildOpen = false;
        announce('Playing.');
      } else if (p.clicked) {
        handleBuildClick(p.x, p.y);
      }
      return;
    }
    // SCREEN_PLAY
    if (actions & ACT_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACT_BUILD) {
      screen = SCREEN_BUILD;
      state.buildOpen = true;
      announce('Build menu. Pick a recipe, then click the island.');
    }
  }

  function stepGame() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, aimX: 0, aimY: 0, swing: false, roll: false }, true);
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const dir = input.direction();
    const ctrl = {
      mx: dir.x,
      my: dir.y,
      aimX,
      aimY,
      swing: swingQueued,
      roll: rollQueued,
    };
    swingQueued = false;
    rollQueued = false;
    const events = world.step(STEP, ctrl, false);
    playEvents(events);
    audio.crackle(STEP, state.nearFire);
    if (events & EVT_OVER) {
      finishRun();
      screen = SCREEN_OVER;
      announce(`Game over. ${state.death} Score ${state.score}. Best day ${bestDays}.`);
    } else if (events & EVT_WIN) {
      finishRun();
      screen = SCREEN_WIN;
      announce(`Rescued! Final score ${state.score}.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_BUILD)) {
      stepGame();
      accumulator -= STEP;
    }
    if (screen !== SCREEN_TITLE && screen !== SCREEN_PLAY && screen !== SCREEN_BUILD) accumulator = 0;
    renderer.draw(state, screen, bestDays, muted, world.nightAlpha());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ashen Lantern. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
