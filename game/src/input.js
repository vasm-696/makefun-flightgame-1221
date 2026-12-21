// Keyboard + mouse flight controls. Held keys steer; one-shot presses queue as action bits.
// Mouse position relative to centre is a gentle stick: right rolls right, up climbs.

export const ACT_CONFIRM = 1;
export const ACT_PAUSE = 2;
export const ACT_CAMERA = 4;
export const ACT_GEAR = 8;
export const ACT_FLAP = 16;
export const ACT_MUTE = 32;
export const ACT_RESTART = 64;
export const ACT_MISSION_1 = 128;
export const ACT_MISSION_2 = 256;
export const ACT_MISSION_3 = 512;

const HELD = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'climb', ArrowDown: 'descend',
  KeyW: 'throttleUp', ShiftLeft: 'throttleUp', ShiftRight: 'throttleUp',
  KeyS: 'throttleDown', ControlLeft: 'throttleDown',
  KeyQ: 'rudderLeft', KeyE: 'rudderRight',
  Space: 'brake', KeyB: 'brake',
};

const PRESSED = {
  Enter: ACT_CONFIRM,
  KeyP: ACT_PAUSE, Escape: ACT_PAUSE,
  KeyC: ACT_CAMERA,
  KeyG: ACT_GEAR,
  KeyF: ACT_FLAP,
  KeyM: ACT_MUTE,
  KeyR: ACT_RESTART,
  Digit1: ACT_MISSION_1,
  Digit2: ACT_MISSION_2,
  Digit3: ACT_MISSION_3,
};

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let mouseX = 0;
  let mouseY = 0;
  let mouseActive = false;
  let mouseTimer = 0;

  window.addEventListener('keydown', (event) => {
    const name = HELD[event.code];
    if (name) {
      held.add(name);
      event.preventDefault();
      return;
    }
    const action = PRESSED[event.code];
    if (action && !event.repeat) {
      actions |= action;
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    const name = HELD[event.code];
    if (name) held.delete(name);
  });
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouseY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    mouseActive = true;
    mouseTimer = 2.5;
  });
  canvas.addEventListener('pointerdown', () => {
    actions |= ACT_CONFIRM;
  });

  return {
    /** Current stick + throttle demands, sampled once per fixed step. */
    sample(dt) {
      if (mouseTimer > 0) mouseTimer -= dt;
      else mouseActive = false;
      const dead = (v) => (Math.abs(v) < 0.14 ? 0 : v);
      let roll = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      let pitch = (held.has('climb') ? 1 : 0) - (held.has('descend') ? 1 : 0);
      if (mouseActive && roll === 0) roll = dead(mouseX) * 0.9;
      if (mouseActive && pitch === 0) pitch = -dead(mouseY) * 0.85;
      return {
        roll,
        pitch,
        throttle: (held.has('throttleUp') ? 1 : 0) - (held.has('throttleDown') ? 1 : 0),
        rudder: (held.has('rudderRight') ? 1 : 0) - (held.has('rudderLeft') ? 1 : 0),
        brake: held.has('brake'),
      };
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
