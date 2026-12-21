// Screenshot scenes (?shot=cover|title|cockpit|end): each stages the real world into
// a moment a player actually reaches — climbing toward ring 1, the title over the
// island, the lit cockpit on final, and the grade card after landing home.
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function airborne(world, fields) {
  const plane = world.state.plane;
  Object.assign(plane, {
    airborne: true,
    gearDown: false,
    flaps: false,
    throttle: 0.82,
    speed: 122,
    pitch: 0.1,
    roll: -0.22,
    vspeed: 6,
    heading: 0,
  }, fields);
}

export function stageShot(name, world) {
  const state = world.state;
  if (name === 'title') {
    world.startMission(0);
    airborne(world, { x: -420, y: 330, z: 520, heading: 0.5, roll: -0.42, speed: 118 });
    state.score = 0;
    return { screen: SCREEN_TITLE, best: 2450, cockpit: false };
  }
  if (name === 'cockpit') {
    world.startMission(1);
    // On final approach: gear and flaps out, strip and ring ahead, gauges lit.
    airborne(world, {
      x: 60, y: 210, z: 980, heading: -0.04, pitch: -0.06, roll: 0.08,
      speed: 84, throttle: 0.38, gearDown: true, flaps: true, vspeed: -4,
    });
    state.rings.forEach((ring) => { ring.done = true; });
    state.nextRing = state.rings.length;
    state.ringsHit = state.rings.length;
    state.score = 2610;
    state.combo = 3;
    state.fuel = 46;
    state.hull = 88;
    state.time = 214;
    world.say('Final approach — gear down, flaps out', 9);
    return { screen: SCREEN_PLAY, best: 2450, cockpit: true };
  }
  if (name === 'end') {
    world.startMission(0);
    airborne(world, { x: 0, y: 60, z: 240, heading: 0, pitch: 0, roll: 0, speed: 0, throttle: 0, gearDown: true, vspeed: 0 });
    state.plane.airborne = false;
    state.plane.y = 11;
    state.message = '';
    state.messageTime = 0;
    state.rings.forEach((ring) => { ring.done = true; });
    state.nextRing = state.rings.length;
    state.ringsHit = state.rings.length;
    state.score = 2985;
    state.fuel = 38;
    state.hull = 94;
    state.time = 187;
    state.finished = true;
    state.grade = 'S';
    return { screen: SCREEN_OVER, best: 2985, cockpit: false };
  }
  // Cover: chase view banking toward ring 1, close enough that the hoop fills
  // the frame, with the island, bay and a balloon spread out below.
  world.startMission(0);
  airborne(world, { x: -120, y: 178, z: -760, heading: 0.24, pitch: 0.1, roll: -0.34, speed: 126 });
  state.score = 0;
  state.time = 24;
  state.fuel = 91;
  world.say('Ring 1 ahead — thread the gold hoop', 9);
  return { screen: SCREEN_PLAY, best: 2450, cockpit: false };
}
