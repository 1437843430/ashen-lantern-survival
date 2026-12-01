// Input: keyboard movement and actions, plus the mouse mapped into field coordinates.
// The world reads a plain control object each step; this file never touches the world.

import { FIELD } from './config.js';

export const ACT_CONFIRM = 1;
export const ACT_PAUSE = 2;
export const ACT_EAT = 4;
export const ACT_BUILD = 8;
export const ACT_ROLL = 16;
export const ACT_MUTE = 32;
export const ACT_CANCEL = 64;
export const ACT_TOOL1 = 128;
export const ACT_TOOL2 = 256;
export const ACT_TOOL3 = 512;

const KEY_ACTIONS = {
  Enter: ACT_CONFIRM,
  Space: ACT_CONFIRM,
  KeyP: ACT_PAUSE,
  Escape: ACT_PAUSE,
  KeyF: ACT_EAT,
  KeyB: ACT_BUILD,
  KeyM: ACT_MUTE,
  KeyQ: ACT_CANCEL,
  Digit1: ACT_TOOL1,
  Digit2: ACT_TOOL2,
  Digit3: ACT_TOOL3,
};

/** Space doubles as confirm and as dodge-roll: the game decides by screen. */
const ROLL_KEYS = new Set(['Space']);

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let rollQueued = false;
  let pointer = { x: FIELD.width / 2, y: FIELD.height / 2, down: false, clicked: false };
  let pointerDirty = false;

  function toField(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = FIELD.width / rect.width;
    const scaleY = FIELD.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    held.add(event.code);
    const act = KEY_ACTIONS[event.code];
    if (act !== undefined) actions |= act;
    if (ROLL_KEYS.has(event.code)) rollQueued = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onBlur() {
    held.clear();
  }

  function onPointerMove(event) {
    pointer = { ...toField(event), down: pointer.down, clicked: false };
    pointerDirty = true;
  }

  function onPointerDown(event) {
    const p = toField(event);
    pointer = { ...p, down: true, clicked: true };
    pointerDirty = true;
    event.preventDefault();
  }

  function onPointerUp() {
    pointer = { ...pointer, down: false };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);

  /** Movement direction this frame: -1, 0 or 1 on each axis, normalised diagonally. */
  function direction() {
    let x = 0;
    let y = 0;
    if (held.has('KeyA') || held.has('ArrowLeft')) x -= 1;
    if (held.has('KeyD') || held.has('ArrowRight')) x += 1;
    if (held.has('KeyW') || held.has('ArrowUp')) y -= 1;
    if (held.has('KeyS') || held.has('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  /** Take this frame's queued one-shot actions; the queue empties on read. */
  function takeActions() {
    const out = actions;
    actions = 0;
    const roll = rollQueued;
    rollQueued = false;
    return { actions: out, roll };
  }

  /** Take the pointer state; a click is reported once, then cleared. */
  function takePointer() {
    const out = { x: pointer.x, y: pointer.y, down: pointer.down, clicked: pointer.clicked };
    pointer.clicked = false;
    pointerDirty = false;
    return out;
  }

  function hasPointer() {
    return pointerDirty;
  }

  return { direction, takeActions, takePointer, hasPointer };
}
