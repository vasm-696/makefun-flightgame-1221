// Flight model and mission rules, with no drawing in it: terrain height, the runway,
// a ring course around the island, throttle / pitch / roll physics, stall, wind,
// fuel, hull damage, landing and scoring. step() returns event bits for sound and UI.
import { MISSIONS, PLANE } from './config.js';
import { clamp, lerp, wrapAngle } from './random.js';

export const EVENT_RING = 1;
export const EVENT_CRASH = 2;
export const EVENT_FINISH = 4;
export const EVENT_HIT = 8;
export const EVENT_TAKEOFF = 16;
export const EVENT_LANDED = 32;
export const EVENT_MISS = 64;

export const RUNWAY = { halfWidth: 20, zNorth: -460, zSouth: 460, elevation: 9 };
const KNOT_MS = 0.5144;

/** Island height in metres. Water sits at y=0; the runway corridor is graded flat. */
export function terrainHeight(x, z) {
  const dx = x / 2500;
  const dz = (z + 600) / 3100;
  const island = 134 * Math.exp(-(dx * dx + dz * dz) * 1.35);
  const ridge = 46 * Math.exp(-((x - 950) ** 2) / 900000 - ((z + 1500) ** 2) / 2400000);
  const ridge2 = 38 * Math.exp(-((x + 1150) ** 2) / 1100000 - ((z + 300) ** 2) / 2000000);
  const hills =
    16 * Math.sin(x * 0.0016 + z * 0.0009) +
    11 * Math.sin(z * 0.0023 - x * 0.0011) +
    6 * Math.sin((x + z) * 0.004);
  let h = -7 + island + ridge + ridge2 + hills * clamp(island / 90, 0, 1);
  // Grade the airfield flat so take-off and landing read clearly, and carve a
  // climb-out / approach valley north of the strip so ring 1 is never in a hill.
  const flatX = clamp(1 - Math.max(0, Math.abs(x) - 90) / 260, 0, 1);
  const flatZ = clamp(1 - Math.max(0, Math.abs(z) - 620) / 420, 0, 1);
  const flat = Math.min(flatX, flatZ);
  h = lerp(h, RUNWAY.elevation, flat * flat);
  const valleyX = clamp(1 - Math.max(0, Math.abs(x) - 150) / 420, 0, 1);
  const valleyZ = z < -460 ? clamp(1 - (-460 - z) / 1500, 0, 1) : 0;
  const valley = Math.min(valleyX, valleyZ);
  h = lerp(h, Math.min(h, 46), valley * valley);
  return h;
}

export function onRunway(x, z) {
  return Math.abs(x) <= RUNWAY.halfWidth && z >= RUNWAY.zNorth && z <= RUNWAY.zSouth;
}

function buildCourse(mission, random) {
  const rings = [];
  // First ring dead ahead of the climb-out, so the goal is visible from the strip.
  rings.push({ x: 0, y: 185, z: -1250, radius: mission.ringRadius, nx: 0, nz: -1, done: false, missed: false });
  let angle = -Math.PI / 2;
  for (let i = 1; i < mission.rings; i += 1) {
    angle += (Math.PI * 2) / mission.rings + (random() - 0.5) * 0.22;
    const radius = 1420 + random() * 620;
    const x = Math.cos(angle) * radius;
    const z = -700 + Math.sin(angle) * radius * 1.12;
    const y = clamp(terrainHeight(x, z) + 115 + random() * 130, 130, 365);
    rings.push({ x, y, z, radius: mission.ringRadius, nx: 0, nz: -1, done: false, missed: false });
  }
  for (let i = 0; i < rings.length; i += 1) {
    const prev = i === 0 ? { x: 0, z: 300 } : rings[i - 1];
    const next = rings[i];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    next.nx = dx / len;
    next.nz = dz / len;
  }
  return rings;
}

export function createWorld(random) {
  const towers = [
    { x: 520, z: -980, height: 118 },
    { x: -760, z: -1750, height: 142 },
    { x: 1280, z: -420, height: 104 },
    { x: -420, z: 760, height: 96 },
  ].map((t) => ({ ...t, base: terrainHeight(t.x, t.z) }));
  const balloons = [
    { x: 340, y: 240, z: -1650, phase: 0.4 },
    { x: -980, y: 300, z: -900, phase: 2.1 },
    { x: 900, y: 210, z: 350, phase: 4.0 },
  ];

  const state = {
    missionIndex: 0,
    mission: MISSIONS[0],
    plane: null,
    rings: [],
    towers,
    balloons,
    nextRing: 0,
    score: 0,
    combo: 0,
    ringsHit: 0,
    ringsMissed: 0,
    fuel: PLANE.tank,
    hull: 100,
    time: 0,
    finished: false,
    crashed: false,
    reason: '',
    message: '',
    messageTime: 0,
    stall: false,
    grade: '',
  };

  function resetPlane() {
    state.plane = {
      x: 0, y: RUNWAY.elevation + 2, z: 380,
      heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0, vspeed: 0,
      airborne: false, gearDown: true, flaps: false,
      prop: 0, prevRingSide: null,
    };
  }

  function startMission(index) {
    state.missionIndex = clamp(index, 0, MISSIONS.length - 1);
    state.mission = MISSIONS[state.missionIndex];
    state.rings = buildCourse(state.mission, random);
    state.nextRing = 0;
    state.score = 0;
    state.combo = 0;
    state.ringsHit = 0;
    state.ringsMissed = 0;
    state.fuel = PLANE.tank;
    state.hull = 100;
    state.time = 0;
    state.finished = false;
    state.crashed = false;
    state.reason = '';
    state.grade = '';
    state.message = 'Throttle up with W — rotate at 64 kt with ↑';
    state.messageTime = 6;
    resetPlane();
  }

  function say(text, seconds = 3.5) {
    state.message = text;
    state.messageTime = seconds;
  }

  function crash(reason) {
    if (state.crashed || state.finished) return EVENT_CRASH;
    state.crashed = true;
    state.reason = reason;
    state.plane.throttle = 0;
    return EVENT_CRASH;
  }

  function finish() {
    state.finished = true;
    const fuelBonus = Math.round(state.fuel * 4);
    const hullBonus = Math.round(state.hull * 3);
    const timeBonus = Math.max(0, Math.round(900 - state.time * 2));
    state.score += fuelBonus + hullBonus + timeBonus;
    state.grade =
      state.ringsMissed === 0 && state.hull > 85 ? 'S' :
      state.ringsHit >= state.rings.length - 1 ? 'A' :
      state.ringsHit >= state.rings.length / 2 ? 'B' : 'C';
    say(`Sortie complete — grade ${state.grade}`, 8);
    return EVENT_FINISH;
  }

  function checkRing(plane) {
    const ring = state.rings[state.nextRing];
    if (!ring) return 0;
    const dx = plane.x - ring.x;
    const dy = plane.y - ring.y;
    const dz = plane.z - ring.z;
    const side = dx * ring.nx + dz * ring.nz;
    const radial = Math.hypot(dx - side * ring.nx, dy, dz - side * ring.nz);
    let event = 0;
    const crossed = plane.prevRingSide !== null && plane.prevRingSide < 0 && side >= 0;
    if ((crossed && radial <= ring.radius) || Math.hypot(dx, dy, dz) < ring.radius * 0.5) {
      ring.done = true;
      state.combo += 1;
      state.ringsHit += 1;
      const centreBonus = Math.round(60 * (1 - clamp(radial / ring.radius, 0, 1)));
      const points = 100 + state.combo * 25 + centreBonus;
      state.score += points;
      state.fuel = clamp(state.fuel + 4, 0, PLANE.tank);
      say(`Ring ${state.ringsHit}/${state.rings.length}  +${points}${state.combo > 1 ? `  combo ×${state.combo}` : ''}`);
      state.nextRing += 1;
      plane.prevRingSide = null;
      event = EVENT_RING;
      if (state.nextRing >= state.rings.length) say('All rings! Bring her home to the strip', 6);
    } else if (crossed && radial > ring.radius && Math.abs(side) < 60) {
      ring.missed = true;
      state.ringsMissed += 1;
      state.combo = 0;
      say('Ring missed — no points, next ring lit');
      state.nextRing += 1;
      plane.prevRingSide = null;
      event = EVENT_MISS;
    } else {
      plane.prevRingSide = side;
    }
    return event;
  }

  function step(dt, controls) {
    if (state.crashed || state.finished) return 0;
    let events = 0;
    const plane = state.plane;
    const mission = state.mission;
    state.time += dt;
    if (state.messageTime > 0) state.messageTime -= dt;

    plane.throttle = clamp(plane.throttle + controls.throttle * 0.55 * dt, 0, 1);
    const power = state.fuel > 0 ? plane.throttle : 0;
    if (plane.airborne) state.fuel = clamp(state.fuel - PLANE.fuelBurn * (0.25 + power) * dt, 0, PLANE.tank);
    else if (power > 0) state.fuel = clamp(state.fuel - PLANE.fuelBurn * 0.4 * power * dt, 0, PLANE.tank);

    // Speed: thrust against drag, climbing bleeds speed, diving gains it, brakes bite.
    const flapDrag = plane.flaps ? 7 : 0;
    const gearDrag = plane.gearDown && plane.airborne ? 5 : 0;
    let accel = power * 42 - Math.max(0, plane.speed - 34) * 0.24 - plane.pitch * 30 - flapDrag - gearDrag;
    if (!plane.airborne) accel -= plane.speed * 0.05 + (controls.brake ? 26 : 0);
    if (controls.brake && plane.airborne) accel -= 9;
    plane.speed = clamp(plane.speed + accel * dt, 0, PLANE.maxKnots + 24);
    plane.prop += dt * (4 + power * 46);

    const stallSpeed = PLANE.stallKnots - (plane.flaps ? 9 : 0);
    state.stall = plane.airborne && plane.speed < stallSpeed;

    // Attitude: controls answer faster with airspeed; on the ground pitch waits for rotate.
    const authority = clamp(plane.speed / 90, 0.25, 1.15);
    const pitchTarget = plane.airborne || plane.speed > PLANE.rotateKnots
      ? controls.pitch * PLANE.maxPitch
      : 0;
    plane.pitch = lerp(plane.pitch, pitchTarget, clamp(dt * 2.6 * authority, 0, 1));
    const rollTarget = plane.airborne ? controls.roll * PLANE.maxRoll : 0;
    plane.roll = lerp(plane.roll, rollTarget, clamp(dt * 3.2 * authority, 0, 1));
    if (plane.airborne) {
      plane.heading = wrapAngle(
        plane.heading + Math.sin(plane.roll) * PLANE.turnRate * authority * dt + controls.rudder * 0.16 * dt,
      );
    } else {
      plane.heading = wrapAngle(plane.heading + controls.rudder * clamp(plane.speed / 60, 0, 1) * 0.35 * dt);
    }

    const speedMs = plane.speed * KNOT_MS;
    const gust = mission.gust ? Math.sin(state.time * 0.7) * mission.gust : 0;
    const windX = (mission.wind + gust) * KNOT_MS;
    plane.x += (Math.sin(plane.heading) * speedMs + (plane.airborne ? windX : 0)) * dt;
    plane.z += -Math.cos(plane.heading) * speedMs * dt;

    if (plane.airborne) {
      let vy = Math.sin(plane.pitch) * speedMs * 0.82;
      if (state.stall) vy -= (stallSpeed - plane.speed) * 0.55 + 4;
      if (power === 0) vy -= 2.2; // glide sink with a dead engine
      // Ground effect over the airfield cushions the last metres, so a pilot who
      // flares (nose not pushed down) floats in instead of spearing the strip.
      const aboveField = plane.y - terrainHeight(plane.x, plane.z);
      if (plane.gearDown && aboveField < 30 && Math.abs(plane.x) < 160 && Math.abs(plane.z) < 820 && plane.pitch > -0.12) {
        vy = Math.max(vy, -4.2);
      }
      plane.vspeed = lerp(plane.vspeed, vy, clamp(dt * 2.2, 0, 1));
      plane.y += plane.vspeed * dt;
    } else {
      plane.vspeed = 0;
      plane.y = terrainHeight(plane.x, plane.z) + 2;
      if (plane.speed > PLANE.rotateKnots && plane.pitch > 0.1) {
        plane.airborne = true;
        plane.y += 1.5;
        say('Airborne — follow the gold arrow to ring 1', 4);
        events |= EVENT_TAKEOFF;
      }
    }

    for (const balloon of balloons) {
      balloon.x += Math.sin(state.time * 0.11 + balloon.phase) * 1.6 * dt;
      balloon.y += Math.sin(state.time * 0.5 + balloon.phase) * 1.1 * dt;
      const d = Math.hypot(plane.x - balloon.x, plane.y - balloon.y, plane.z - balloon.z);
      if (plane.airborne && d < 26) {
        state.hull -= 18;
        plane.heading = wrapAngle(plane.heading + 0.5);
        say('Balloon strike! Hull damaged');
        balloon.x += 180;
        events |= EVENT_HIT;
        if (state.hull <= 0) return events | crash('The airframe gave up after too many strikes.');
      }
    }
    for (const tower of towers) {
      const d = Math.hypot(plane.x - tower.x, plane.z - tower.z);
      if (plane.airborne && d < 15 && plane.y < tower.base + tower.height) {
        return events | crash('You clipped a relay tower.');
      }
    }

    if (plane.airborne) events |= checkRing(plane);

    // Ground contact: a gentle touchdown on the strip is a landing, anything else is not.
    const ground = terrainHeight(plane.x, plane.z);
    if (plane.airborne && plane.y <= ground + 2) {
      const gentle = plane.vspeed > -8.5 && Math.abs(plane.roll) < 0.45;
      const onAirfield = Math.abs(plane.x) < 135 && Math.abs(plane.z) < 760;
      if ((onRunway(plane.x, plane.z) || onAirfield) && gentle && plane.gearDown) {
        plane.airborne = false;
        plane.y = RUNWAY.elevation + 2;
        plane.pitch = 0;
        plane.roll = 0;
        events |= EVENT_LANDED;
        if (state.nextRing >= state.rings.length) {
          state.score += 300;
          return events | finish();
        }
        say('Touchdown — brake to a stop to refuel and repair, then go again', 5);
      } else if (onRunway(plane.x, plane.z) && !plane.gearDown) {
        state.hull -= 34;
        plane.airborne = false;
        plane.y = RUNWAY.elevation + 2;
        say('Belly landing! Gear up costs hull — press G next time', 5);
        events |= EVENT_HIT;
        if (state.hull <= 0) return events | crash('The belly landing tore the airframe apart.');
        if (state.nextRing >= state.rings.length) return events | finish();
      } else if (ground < 1) {
        return events | crash('You ditched in the bay. The courier boat sends its regards.');
      } else {
        return events | crash(gentle ? 'You set down in rough country and nosed over.' : 'You flew into the terrain.');
      }
    }

    // Stopped on the strip: the ground crew refuels and patches the hull.
    if (!plane.airborne && onRunway(plane.x, plane.z) && plane.speed < 3 && state.time > 2) {
      if (state.fuel < PLANE.tank - 1 || state.hull < 99) {
        state.fuel = PLANE.tank;
        state.hull = clamp(state.hull + 60, 0, 100);
        say('Refuelled and patched. Throttle up when ready', 4);
      }
    }
    if (state.fuel <= 0 && plane.airborne && state.messageTime <= 0) {
      say('Tank dry — glide for the strip!', 4);
    }
    return events;
  }

  startMission(0);
  return { state, startMission, step, say };
}
