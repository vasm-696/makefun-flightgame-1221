// Boot and the one loop: fixed 1/60 s flight steps, title demo flight behind the
// menu, pause on tab-hide, best score kept locally, and ?shot= scenes for screenshots.
import { BEST_KEY, STEP } from './config.js';
import { createRandom, wrapAngle } from './random.js';
import {
  EVENT_CRASH, EVENT_FINISH, EVENT_HIT, EVENT_LANDED, EVENT_MISS, EVENT_RING, EVENT_TAKEOFF,
  createWorld,
} from './world.js';
import {
  ACT_CAMERA, ACT_CONFIRM, ACT_FLAP, ACT_GEAR, ACT_MISSION_1, ACT_MISSION_2, ACT_MISSION_3,
  ACT_MUTE, ACT_PAUSE, ACT_RESTART, createInput,
} from './input.js';
import { SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}
function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Private windows can refuse storage; the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, scene.cockpit);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/** Gentle autopilot for the title backdrop: circles the island, never lands. */
function demoControls() {
  const plane = world.state.plane;
  if (!plane.airborne) {
    Object.assign(plane, {
      x: -420, y: 330, z: 520, heading: 0.5, pitch: 0.05, roll: -0.4,
      speed: 118, throttle: 0.8, airborne: true, gearDown: false, vspeed: 0,
    });
  }
  const toCentre = Math.atan2(-plane.x, plane.z + 600);
  const rel = wrapAngle(toCentre - plane.heading);
  return {
    roll: Math.max(-0.7, Math.min(0.7, rel * 1.4 - 0.25)),
    pitch: plane.y < 300 ? 0.35 : plane.y > 420 ? -0.3 : 0.02,
    throttle: plane.speed < 112 ? 1 : plane.speed > 132 ? -1 : 0,
    rudder: 0,
    brake: false,
  };
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let cockpit = false;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let warnTimer = 0;

  function announce(message) {
    status.textContent = message;
  }
  function startSortie() {
    world.startMission(world.state.missionIndex);
    screen = SCREEN_PLAY;
    audio.unlock();
    announce(`${world.state.mission.name}. Throttle up with W, rotate at 64 knots.`);
  }
  function endSortie() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(world.state.finished
      ? `Sortie complete, grade ${world.state.grade}, score ${world.state.score}.`
      : `Down. ${world.state.reason} Score ${world.state.score}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (!actions) return;
    audio.unlock();
    const missionPick =
      actions & ACT_MISSION_1 ? 0 : actions & ACT_MISSION_2 ? 1 : actions & ACT_MISSION_3 ? 2 : -1;
    if (missionPick >= 0 && screen !== SCREEN_PLAY) {
      world.startMission(missionPick);
      screen = SCREEN_TITLE;
      announce(`${world.state.mission.name} selected. Press Enter to fly.`);
      return;
    }
    if (actions & ACT_MUTE) {
      const muted = audio.toggleMute();
      world.say(muted ? 'Sound off' : 'Sound on', 1.6);
    }
    if (actions & ACT_CAMERA && screen === SCREEN_PLAY) cockpit = !cockpit;
    if (actions & ACT_GEAR && screen === SCREEN_PLAY) {
      const plane = world.state.plane;
      plane.gearDown = !plane.gearDown;
      world.say(plane.gearDown ? 'Gear down' : 'Gear up', 1.8);
    }
    if (actions & ACT_FLAP && screen === SCREEN_PLAY) {
      const plane = world.state.plane;
      plane.flaps = !plane.flaps;
      world.say(plane.flaps ? 'Flaps out — slower stall, more drag' : 'Flaps in', 1.8);
    }
    if (actions & ACT_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) startSortie();
    else if (actions & ACT_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startSortie();
    else if (actions & ACT_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACT_PAUSE | ACT_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Flying.');
    }
  }

  function react(events) {
    if (events & EVENT_RING) audio.ring(world.state.combo);
    if (events & EVENT_MISS) audio.warn();
    if (events & EVENT_HIT) audio.thud();
    if (events & EVENT_TAKEOFF) announce('Airborne.');
    if (events & EVENT_LANDED) announce('Touchdown.');
    if (events & EVENT_FINISH) {
      audio.fanfare();
      endSortie();
    } else if (events & EVENT_CRASH) {
      audio.thud();
      endSortie();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, 0.25);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      while (accumulator >= STEP) {
        world.step(STEP, demoControls());
        accumulator -= STEP;
      }
      // The demo must never end the title: revive quietly if it clips terrain.
      if (world.state.crashed) world.startMission(world.state.missionIndex);
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        react(world.step(STEP, input.sample(STEP)));
        accumulator -= STEP;
      }
      warnTimer -= STEP;
      if ((world.state.stall || world.state.fuel < 15) && warnTimer <= 0) {
        audio.warn();
        warnTimer = 1.4;
      }
    } else {
      accumulator = 0;
    }
    audio.setEngine(world.state.plane.throttle, screen === SCREEN_PLAY && !world.state.crashed);
    renderer.draw(world.state, screen, best, cockpit);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Skyline Courier. Press Enter to fly, 1 2 3 choose a mission.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
