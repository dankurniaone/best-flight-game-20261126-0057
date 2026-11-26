// Keyboard and mouse. Held keys steer the plane; one-shot presses (start,
// pause, restart, mission pick) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// The mouse steers gently: hold the left button and move, and the plane banks
// toward the cursor — a second way to fly for mouse players.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MISSION_1 = 8;
export const ACTION_MISSION_2 = 16;
export const ACTION_MISSION_3 = 32;

const PITCH_UP = new Set(['ArrowUp', 'KeyI']);
const PITCH_DOWN = new Set(['ArrowDown', 'KeyK']);
const ROLL_LEFT = new Set(['ArrowLeft', 'KeyA', 'KeyJ']);
const ROLL_RIGHT = new Set(['ArrowRight', 'KeyD', 'KeyL']);
const THROTTLE_UP = new Set(['KeyW']);
const THROTTLE_DOWN = new Set(['KeyS']);
const RUDDER_LEFT = new Set(['KeyQ']);
const RUDDER_RIGHT = new Set(['KeyE']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const MISSION_KEYS = new Map([
  ['Digit1', ACTION_MISSION_1],
  ['Digit2', ACTION_MISSION_2],
  ['Digit3', ACTION_MISSION_3],
]);

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let mouseX = 0;
  let mouseActive = false;
  let mouseDown = false;

  function onKeyDown(event) {
    if (MISSION_KEYS.has(event.code)) {
      if (!event.repeat) actions |= MISSION_KEYS.get(event.code);
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (
      PITCH_UP.has(event.code) || PITCH_DOWN.has(event.code)
      || ROLL_LEFT.has(event.code) || ROLL_RIGHT.has(event.code)
      || THROTTLE_UP.has(event.code) || THROTTLE_DOWN.has(event.code)
      || RUDDER_LEFT.has(event.code) || RUDDER_RIGHT.has(event.code)
    ) {
      keys.add(event.code);
    } else {
      return;
    }
    event.preventDefault();
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onBlur() {
    keys.clear();
    mouseDown = false;
  }

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = (event.clientX - rect.left) / rect.width - 0.5;
    mouseActive = true;
  });
  canvas.addEventListener('pointerdown', (event) => {
    mouseDown = true;
    mouseActive = true;
    const rect = canvas.getBoundingClientRect();
    mouseX = (event.clientX - rect.left) / rect.width - 0.5;
    if (event.button === 0) actions |= ACTION_CONFIRM;
  });
  canvas.addEventListener('pointerup', () => {
    mouseDown = false;
  });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  const has = (set) => {
    for (const code of set) if (keys.has(code)) return true;
    return false;
  };

  return {
    /** -1..1 pitch (up positive), -1..1 roll (right positive), rudder, throttle delta. */
    controls() {
      let pitch = (has(PITCH_UP) ? 1 : 0) - (has(PITCH_DOWN) ? 1 : 0);
      let roll = (has(ROLL_RIGHT) ? 1 : 0) - (has(ROLL_LEFT) ? 1 : 0);
      if (mouseDown && mouseActive) {
        roll += Math.max(-1, Math.min(1, mouseX * 2.4));
        pitch += 0;
      }
      const rudder = (has(RUDDER_RIGHT) ? 1 : 0) - (has(RUDDER_LEFT) ? 1 : 0);
      const throttleDelta = (has(THROTTLE_UP) ? 1 : 0) - (has(THROTTLE_DOWN) ? 1 : 0);
      return {
        pitch: Math.max(-1, Math.min(1, pitch)),
        roll: Math.max(-1, Math.min(1, roll)),
        rudder,
        throttleDelta,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
