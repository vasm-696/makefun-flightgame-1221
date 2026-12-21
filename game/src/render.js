// Drawing only: pseudo-3D chase / cockpit view over a projected island, the aircraft
// in frame, lit instruments and a full HUD (altitude, speed, heading, fuel, hull).
import { FONT, MONO, PALETTE, VIEW } from './config.js';
import { RUNWAY, onRunway, terrainHeight } from './world.js';
import { clamp, lerp, wrapAngle } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const FOCAL = 780;
const CX = VIEW.width / 2;
const CY = VIEW.height / 2;

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const A = hexRgb(a);
  const B = hexRgb(b);
  return `rgb(${Math.round(lerp(A[0], B[0], t))},${Math.round(lerp(A[1], B[1], t))},${Math.round(lerp(A[2], B[2], t))})`;
}
function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  let particles = [];
  let clock = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    view.x = (canvas.width - VIEW.width * view.scale) / 2;
    view.y = (canvas.height - VIEW.height * view.scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  function text(value, x, y, size, color, align = 'left', font = FONT, weight = 600) {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  }
  function panel(x, y, w, h, radius = 14) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = PALETTE.panel;
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  function bar(x, y, w, frac, color, label, value) {
    text(label, x, y, 14, PALETTE.muted);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.roundRect(x + 62, y - 7, w, 14, 7); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x + 62, y - 7, Math.max(4, w * clamp(frac, 0, 1)), 14, 7); ctx.fill();
    text(value, x + 70 + w, y, 15, PALETTE.text, 'left', MONO);
  }

  // ---- camera + projection -------------------------------------------------
  function makeCamera(state, cockpit) {
    const p = state.plane;
    const h = p.heading;
    const pitch = cockpit ? p.pitch * 0.92 : p.pitch * 0.42 - 0.055;
    const fh = { x: Math.sin(h), z: -Math.cos(h) };
    const right = { x: Math.cos(h), y: 0, z: Math.sin(h) };
    const fwd = { x: fh.x * Math.cos(pitch), y: Math.sin(pitch), z: fh.z * Math.cos(pitch) };
    const up = {
      x: right.y * fwd.z - right.z * fwd.y,
      y: right.z * fwd.x - right.x * fwd.z,
      z: right.x * fwd.y - right.y * fwd.x,
    };
    const dist = cockpit ? -3 : 52;
    const cam = {
      x: p.x - fh.x * dist,
      y: p.y + (cockpit ? 3.2 : 16),
      z: p.z - fh.z * dist,
    };
    function project(x, y, z) {
      const dx = x - cam.x;
      const dy = y - cam.y;
      const dz = z - cam.z;
      const cz = dx * fwd.x + dy * fwd.y + dz * fwd.z;
      if (cz < 3) return null;
      const cx = dx * right.x + dy * right.y + dz * right.z;
      const cy = dx * up.x + dy * up.y + dz * up.z;
      return { x: CX + (cx / cz) * FOCAL, y: CY - (cy / cz) * FOCAL, z: cz };
    }
    return { project, fh, right, cam };
  }

  function poly(points, fill, stroke, width) {
    if (points.some((pt) => !pt)) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width || 2; ctx.stroke(); }
  }

  // ---- scenery -------------------------------------------------------------
  function drawSky(state) {
    const sky = state.mission.sky;
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    grad.addColorStop(0, sky[0]);
    grad.addColorStop(0.55, sky[1]);
    grad.addColorStop(0.78, sky[2]);
    grad.addColorStop(1, sky[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Sun placed by relative bearing so turning sweeps it across the sky.
    const sunBearing = 2.25;
    const rel = wrapAngle(sunBearing - state.plane.heading);
    if (Math.abs(rel) < 1.2) {
      const sx = CX + Math.tan(rel) * FOCAL;
      const sy = CY - state.mission.sun * 420 + state.plane.pitch * 260;
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
      glow.addColorStop(0, 'rgba(255,236,180,0.95)');
      glow.addColorStop(0.18, 'rgba(255,205,120,0.55)');
      glow.addColorStop(1, 'rgba(255,205,120,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 200, sy - 200, 400, 400);
      ctx.fillStyle = '#fff3cf';
      ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawClouds(state, camera) {
    const p = state.plane;
    for (let i = 0; i < 42; i += 1) {
      const cellX = Math.floor(p.x / 900) + (i % 7) - 3;
      const cellZ = Math.floor(p.z / 900) + Math.floor(i / 7) - 3;
      const wx = cellX * 900 + hash2(cellX, cellZ) * 700;
      const wz = cellZ * 900 + hash2(cellZ, cellX * 3) * 700;
      const wy = 430 + hash2(cellX * 7, cellZ) * 190;
      const pt = camera.project(wx, wy, wz);
      if (!pt || pt.z > 5200) continue;
      const s = clamp(34000 / pt.z, 14, 230);
      ctx.fillStyle = `rgba(255,251,244,${clamp(0.85 - pt.z / 7000, 0.25, 0.8)})`;
      for (const [ox, oy, r] of [[0, 0, 1], [-0.8, 0.18, 0.7], [0.85, 0.15, 0.75], [0.2, -0.3, 0.65]]) {
        ctx.beginPath();
        ctx.ellipse(pt.x + ox * s, pt.y + oy * s * 0.4, s * r, s * r * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function terrainColor(h, wx, wz, dist, fog) {
    let base;
    const field = hash2(Math.floor(wx / 340), Math.floor(wz / 340));
    if (h < 1.5) base = field > 0.6 ? '#357fae' : '#2e6f9e';
    else if (h < 7) base = '#e0c48d';
    else if (h < 46) base = field > 0.78 ? '#c9b458' : field > 0.45 ? '#6fae56' : '#86c263';
    else if (h < 112) base = field > 0.5 ? '#47834a' : '#589452';
    else if (h < 146) base = field > 0.5 ? '#66755e' : '#75826a';
    else base = '#e6ebef';
    return mix(base, fog, clamp(dist / 6200, 0, 0.72));
  }

  function drawTerrain(state, camera) {
    const p = state.plane;
    const rows = [];
    for (let i = 0; i < 27; i += 1) rows.push(-140 + Math.pow(i / 26, 1.65) * 4700);
    const cols = 25;
    const grid = [];
    for (const d of rows) {
      const half = 240 + d * 0.95;
      const row = [];
      for (let c = 0; c < cols; c += 1) {
        const lat = -half + (2 * half * c) / (cols - 1);
        const wx = p.x + camera.fh.x * d + camera.right.x * lat;
        const wz = p.z + camera.fh.z * d + camera.right.z * lat;
        const wy = Math.max(terrainHeight(wx, wz), 0);
        row.push({ pt: camera.project(wx, wy, wz), wx, wz, wy, d });
      }
      grid.push(row);
    }
    for (let r = grid.length - 2; r >= 0; r -= 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const e = grid[r + 1][c + 1];
        const f = grid[r + 1][c];
        if (!a.pt || !b.pt || !e.pt || !f.pt) continue;
        const h = (a.wy + b.wy + e.wy + f.wy) / 4;
        poly([a.pt, b.pt, e.pt, f.pt], terrainColor(h, a.wx, a.wz, Math.max(0, a.d), state.mission.fog));
      }
    }
  }

  function drawRunway(state, camera) {
    const y = RUNWAY.elevation + 0.4;
    const hw = RUNWAY.halfWidth;
    const corners = [
      camera.project(-hw, y, RUNWAY.zNorth), camera.project(hw, y, RUNWAY.zNorth),
      camera.project(hw, y, RUNWAY.zSouth), camera.project(-hw, y, RUNWAY.zSouth),
    ];
    poly(corners, '#3c434c', '#e8eef2', 2);
    // Centreline dashes and threshold bars.
    for (let z = RUNWAY.zNorth + 36; z < RUNWAY.zSouth - 30; z += 62) {
      poly([
        camera.project(-1.6, y + 0.2, z), camera.project(1.6, y + 0.2, z),
        camera.project(1.6, y + 0.2, z + 30), camera.project(-1.6, y + 0.2, z + 30),
      ], '#f4f7f9');
    }
    for (const zEnd of [RUNWAY.zNorth + 14, RUNWAY.zSouth - 14]) {
      for (let i = -3; i <= 3; i += 1) {
        if (i === 0) continue;
        poly([
          camera.project(i * 4.6 - 1.4, y + 0.2, zEnd - 12), camera.project(i * 4.6 + 1.4, y + 0.2, zEnd - 12),
          camera.project(i * 4.6 + 1.4, y + 0.2, zEnd + 12), camera.project(i * 4.6 - 1.4, y + 0.2, zEnd + 12),
        ], '#f4f7f9');
      }
    }
    // Edge lights, lit amber.
    const blink = Math.floor(clock * 1.6) % 2 === 0;
    for (let z = RUNWAY.zNorth; z <= RUNWAY.zSouth; z += 92) {
      for (const sx of [-hw - 4, hw + 4]) {
        const pt = camera.project(sx, y + 1.2, z);
        if (!pt) continue;
        ctx.fillStyle = blink ? '#ffd166' : '#c98f2e';
        ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(260 / pt.z, 1.2, 5), 0, Math.PI * 2); ctx.fill();
      }
    }
    // Hangars and a windsock beside the strip.
    for (const [hx, hz, hue] of [[95, 240, '#8a5a44'], [110, 60, '#5d7d8c'], [-105, -60, '#7d6a4f']]) {
      const base = terrainHeight(hx, hz);
      const a = camera.project(hx - 26, base, hz - 18);
      const b = camera.project(hx + 26, base, hz - 18);
      const c = camera.project(hx + 26, base + 17, hz - 18);
      const d = camera.project(hx - 26, base + 17, hz - 18);
      const roof = camera.project(hx, base + 26, hz - 18);
      poly([a, b, c, d], hue);
      poly([d, c, roof], mix(hue, '#000000', 0.25));
    }
    const sockBase = camera.project(46, RUNWAY.elevation, 330);
    const sockTop = camera.project(46, RUNWAY.elevation + 13, 330);
    if (sockBase && sockTop) {
      ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const wave = Math.sin(clock * 5) * 3;
      poly([
        sockTop,
        { x: sockTop.x + 26, y: sockTop.y + 3 + wave },
        { x: sockTop.x + 26, y: sockTop.y + 11 + wave },
        { x: sockTop.x, y: sockTop.y + 8 },
      ], '#ff8c42');
    }
  }

  function drawTowersAndBalloons(state, camera) {
    for (const tower of state.towers) {
      const base = camera.project(tower.x, tower.base, tower.z);
      const top = camera.project(tower.x, tower.base + tower.height, tower.z);
      if (!base || !top) continue;
      const w = clamp(900 / base.z, 2, 16);
      poly([
        { x: base.x - w, y: base.y }, { x: base.x + w, y: base.y },
        { x: top.x + w * 0.25, y: top.y }, { x: top.x - w * 0.25, y: top.y },
      ], 'rgba(70,80,92,0.92)');
      ctx.strokeStyle = 'rgba(230,238,244,0.75)';
      ctx.lineWidth = Math.max(1, w * 0.16);
      ctx.beginPath();
      ctx.moveTo(top.x - w * 1.7, top.y + w * 0.7);
      ctx.lineTo(top.x + w * 1.7, top.y + w * 0.7);
      ctx.stroke();
      if (Math.floor(clock * 1.3) % 2 === 0) {
        ctx.fillStyle = '#ff5040';
        ctx.beginPath(); ctx.arc(top.x, top.y - 3, clamp(340 / base.z, 1.6, 5), 0, Math.PI * 2); ctx.fill();
      }
    }
    for (const balloon of state.balloons) {
      const pt = camera.project(balloon.x, balloon.y, balloon.z);
      if (!pt) continue;
      const r = clamp(13500 / pt.z, 4, 74);
      const stripes = ['#e4572e', '#f2c14e', '#2e86ab', '#f2c14e', '#e4572e'];
      for (let i = 0; i < stripes.length; i += 1) {
        ctx.fillStyle = stripes[i];
        ctx.beginPath();
        ctx.ellipse(pt.x + (i - 2) * r * 0.36, pt.y, r * 0.38, r, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(pt.x - r * 0.22, pt.y + r * 1.18, r * 0.44, r * 0.34);
      ctx.strokeStyle = 'rgba(40,30,20,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pt.x - r * 0.5, pt.y + r * 0.8); ctx.lineTo(pt.x - r * 0.2, pt.y + r * 1.18);
      ctx.moveTo(pt.x + r * 0.5, pt.y + r * 0.8); ctx.lineTo(pt.x + r * 0.2, pt.y + r * 1.18);
      ctx.stroke();
    }
  }

  function drawTrees(state, camera) {
    const p = state.plane;
    for (let i = 0; i < 130; i += 1) {
      const cellX = Math.floor(p.x / 220) + (i % 13) - 6;
      const cellZ = Math.floor(p.z / 220) + Math.floor(i / 13) - 5;
      const wx = cellX * 220 + hash2(cellX * 3, cellZ) * 190;
      const wz = cellZ * 220 + hash2(cellZ * 5, cellX) * 190;
      const ground = terrainHeight(wx, wz);
      if (ground < 8 || ground > 175 || onRunway(wx, wz) || Math.abs(wx) < 70) continue;
      const base = camera.project(wx, ground, wz);
      const top = camera.project(wx, ground + 17, wz);
      if (!base || !top || base.z > 2600) continue;
      const w = clamp(1500 / base.z, 1, 13);
      poly([
        { x: base.x - w, y: base.y }, { x: base.x + w, y: base.y }, { x: top.x, y: top.y },
      ], mix('#2f6b3a', state.mission.fog, clamp(base.z / 3800, 0, 0.7)));
    }
  }

  function drawRings(state, camera) {
    state.rings.forEach((ring, index) => {
      if (ring.done || ring.missed) return;
      const isNext = index === state.nextRing;
      const side = { x: ring.nz, z: -ring.nx };
      const points = [];
      for (let i = 0; i <= 36; i += 1) {
        const a = (i / 36) * Math.PI * 2;
        const pt = camera.project(
          ring.x + side.x * Math.cos(a) * ring.radius,
          ring.y + Math.sin(a) * ring.radius,
          ring.z + side.z * Math.cos(a) * ring.radius,
        );
        points.push(pt);
      }
      const centre = camera.project(ring.x, ring.y, ring.z);
      ctx.lineCap = 'round';
      for (let i = 0; i < points.length - 1; i += 1) {
        if (!points[i] || !points[i + 1]) continue;
        const depth = points[i].z;
        ctx.strokeStyle = isNext
          ? `rgba(255,201,77,${0.82 + Math.sin(clock * 4) * 0.18})`
          : 'rgba(89,227,255,0.4)';
        ctx.lineWidth = isNext ? clamp(2600 / depth, 2, 15) : clamp(1500 / depth, 1, 7);
        ctx.beginPath();
        ctx.moveTo(points[i].x, points[i].y);
        ctx.lineTo(points[i + 1].x, points[i + 1].y);
        ctx.stroke();
      }
      if (isNext && centre) {
        // Chevrons on the next ring so it reads at a glance when shrunk.
        ctx.fillStyle = PALETTE.gold;
        const s = clamp(9000 / centre.z, 5, 26);
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(centre.x + dir * s * 1.5, centre.y - s * 0.6);
          ctx.lineTo(centre.x + dir * s * 2.1, centre.y);
          ctx.lineTo(centre.x + dir * s * 1.5, centre.y + s * 0.6);
          ctx.closePath();
          ctx.fill();
        }
      }
    });
  }

  // ---- the aircraft ---------------------------------------------------------
  function drawShadow(state, camera) {
    const p = state.plane;
    const ground = Math.max(terrainHeight(p.x, p.z), 0);
    const pt = camera.project(p.x, ground + 0.6, p.z);
    if (!pt) return;
    const height = clamp(p.y - ground, 0, 500);
    ctx.fillStyle = `rgba(8,20,16,${clamp(0.42 - height / 900, 0.05, 0.42)})`;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, clamp(3200 / pt.z, 8, 90), clamp(900 / pt.z, 3, 24), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlane(state, camera) {
    const p = state.plane;
    const centre = camera.project(p.x, p.y, p.z);
    if (!centre) return;
    // Exhaust puffs trail behind when the throttle is open.
    if (p.throttle > 0.25 && Math.random() < 0.55) {
      particles.push({ x: centre.x + (Math.random() - 0.5) * 14, y: centre.y + 16, life: 0.7, r: 3 + Math.random() * 5 });
    }
    particles = particles.filter((pt) => pt.life > 0);
    for (const pt of particles) {
      pt.life -= 1 / 60;
      pt.y += 1.6;
      pt.r += 0.35;
      ctx.fillStyle = `rgba(240,244,246,${pt.life * 0.35})`;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    }

    ctx.save();
    ctx.translate(centre.x, centre.y + 8);
    ctx.rotate(-p.roll * 0.92);
    const s = 1.34;
    ctx.scale(s, s);
    // Main wing with red tips and aileron shading.
    poly([{ x: -118, y: 6 }, { x: -34, y: -8 }, { x: 34, y: -8 }, { x: 118, y: 6 }, { x: 112, y: 17 }, { x: -112, y: 17 }], '#eef3f6');
    poly([{ x: -118, y: 6 }, { x: -92, y: 2 }, { x: -92, y: 15 }, { x: -112, y: 17 }], '#d64541');
    poly([{ x: 118, y: 6 }, { x: 92, y: 2 }, { x: 92, y: 15 }, { x: 112, y: 17 }], '#d64541');
    poly([{ x: -92, y: 12 }, { x: -36, y: 8 }, { x: -36, y: 15 }, { x: -92, y: 15 }], '#c7d3dc');
    poly([{ x: 92, y: 12 }, { x: 36, y: 8 }, { x: 36, y: 15 }, { x: 92, y: 15 }], '#c7d3dc');
    // Tailplane and fin.
    poly([{ x: -46, y: 34 }, { x: 46, y: 34 }, { x: 40, y: 44 }, { x: -40, y: 44 }], '#dfe8ee');
    poly([{ x: -5, y: 38 }, { x: 5, y: 38 }, { x: 4, y: 2 }, { x: -4, y: 2 }], '#d64541');
    // Fuselage, spine stripe and canopy glass.
    ctx.fillStyle = '#f7fafc';
    ctx.beginPath(); ctx.ellipse(0, 8, 21, 46, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d64541';
    ctx.beginPath(); ctx.ellipse(0, 30, 12, 24, 0, 0, Math.PI * 2); ctx.fill();
    const glass = ctx.createLinearGradient(-14, -34, 14, 2);
    glass.addColorStop(0, '#bfe9ff');
    glass.addColorStop(0.5, '#3d7ea6');
    glass.addColorStop(1, '#173d57');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -16, 14.5, 24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-5, -26, 4.5, 11, -0.35, 0, Math.PI * 2); ctx.fill();
    // Propeller disc and spinning blades ahead of the nose.
    ctx.fillStyle = 'rgba(220,232,240,0.2)';
    ctx.beginPath(); ctx.ellipse(0, -44, 44, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,38,46,0.85)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 2; i += 1) {
      const a = p.prop + i * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -40, -44 + Math.sin(a) * 5);
      ctx.lineTo(Math.cos(a) * 40, -44 - Math.sin(a) * 5);
      ctx.stroke();
    }
    ctx.fillStyle = '#2b3540';
    ctx.beginPath(); ctx.arc(0, -44, 6, 0, Math.PI * 2); ctx.fill();
    // Gear legs when down, nav lights blinking.
    if (p.gearDown) {
      ctx.strokeStyle = '#2b3540'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-16, 34); ctx.lineTo(-22, 52);
      ctx.moveTo(16, 34); ctx.lineTo(22, 52);
      ctx.stroke();
      ctx.fillStyle = '#141a20';
      ctx.beginPath(); ctx.ellipse(-23, 55, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(23, 55, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
    }
    const blink = Math.floor(clock * 1.8) % 2 === 0;
    ctx.fillStyle = blink ? '#ff4040' : '#8c2424';
    ctx.beginPath(); ctx.arc(-116, 10, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = blink ? '#35e065' : '#1d7a3c';
    ctx.beginPath(); ctx.arc(116, 10, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function gauge(x, y, r, label, value, frac, color) {
    ctx.fillStyle = '#101c28';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(170,220,255,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i <= 8; i += 1) {
      const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(220,238,250,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7));
      ctx.lineTo(x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2));
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * (r - 10), y + Math.sin(a) * (r - 10));
    ctx.stroke();
    text(value, x, y + r * 0.42, 15, PALETTE.text, 'center', MONO, 700);
    text(label, x, y - r * 0.48, 11, PALETTE.muted, 'center');
  }

  function drawCockpit(state) {
    const p = state.plane;
    // Nose and cowling.
    poly([{ x: CX - 120, y: VIEW.height }, { x: CX - 34, y: 528 }, { x: CX + 34, y: 528 }, { x: CX + 120, y: VIEW.height }], '#d64541');
    poly([{ x: CX - 34, y: 528 }, { x: CX + 34, y: 528 }, { x: CX + 52, y: 580 }, { x: CX - 52, y: 580 }], '#b93734');
    ctx.strokeStyle = 'rgba(25,34,44,0.75)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 2; i += 1) {
      const a = p.prop + i * Math.PI;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(a) * -150, 524 + Math.sin(a) * 16);
      ctx.lineTo(CX + Math.cos(a) * 150, 524 - Math.sin(a) * 16);
      ctx.stroke();
    }
    // Dashboard with lit gauges.
    poly([
      { x: 90, y: VIEW.height }, { x: 150, y: 556 }, { x: 1130, y: 556 }, { x: 1190, y: VIEW.height },
    ], '#16222f', 'rgba(150,210,255,0.5)', 2);
    const altFt = Math.max(0, Math.round((p.y - RUNWAY.elevation) * 3.281));
    const hdg = ((Math.round((p.heading * 180) / Math.PI) % 360) + 360) % 360;
    gauge(300, 640, 58, 'KNOTS', String(Math.round(p.speed)), p.speed / 180, PALETTE.cyan);
    gauge(455, 640, 58, 'ALT FT', String(altFt), altFt / 1600, PALETTE.gold);
    gauge(610, 640, 58, 'HEADING', `${String(hdg).padStart(3, '0')}°`, hdg / 360, PALETTE.green);
    gauge(765, 640, 58, 'FUEL', `${Math.round(state.fuel)}%`, state.fuel / 100, state.fuel < 22 ? PALETTE.red : PALETTE.amber);
    gauge(920, 640, 58, 'HULL', `${Math.round(state.hull)}%`, state.hull / 100, state.hull < 35 ? PALETTE.red : PALETTE.green);
    // Windscreen pillars.
    ctx.strokeStyle = '#101a26';
    ctx.lineWidth = 26;
    ctx.beginPath(); ctx.moveTo(60, VIEW.height); ctx.lineTo(210, 60); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1220, VIEW.height); ctx.lineTo(1070, 60); ctx.stroke();
  }

  // ---- HUD ------------------------------------------------------------------
  function drawCompass(state) {
    const p = state.plane;
    const hdg = ((p.heading * 180) / Math.PI % 360 + 360) % 360;
    panel(CX - 230, 14, 460, 52, 12);
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let d = -60; d <= 60; d += 15) {
      const value = ((Math.round((hdg + d) / 15) * 15) % 360 + 360) % 360;
      const offset = ((value - hdg + 540) % 360) - 180;
      const x = CX + offset * 3.4;
      if (x < CX - 215 || x > CX + 215) continue;
      ctx.strokeStyle = PALETTE.muted;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x, 58); ctx.stroke();
      text(names[value] || String(value), x, 34, names[value] ? 19 : 14,
        value === 0 ? PALETTE.gold : PALETTE.text, 'center', MONO, 700);
    }
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.moveTo(CX - 9, 62); ctx.lineTo(CX + 9, 62); ctx.lineTo(CX, 74);
    ctx.closePath(); ctx.fill();
    text(`HDG ${String(Math.round(hdg)).padStart(3, '0')}°`, CX, 88, 17, PALETTE.text, 'center', MONO, 700);
  }

  function drawHud(state, camera, cockpit) {
    const p = state.plane;
    const altFt = Math.max(0, Math.round((p.y - RUNWAY.elevation) * 3.281));
    const vsi = Math.round(p.vspeed * 196.85);
    drawCompass(state);

    panel(18, 96, 196, 128);
    text('ALTITUDE', 36, 120, 15, PALETTE.muted);
    text(`${altFt.toLocaleString('en-US')} ft`, 36, 152, 36, PALETTE.text, 'left', MONO, 800);
    text(`V/S ${vsi >= 0 ? '+' : ''}${vsi} fpm`, 36, 190, 17, vsi < -700 ? PALETTE.amber : PALETTE.muted, 'left', MONO);

    panel(VIEW.width - 214, 96, 196, 128);
    text('AIRSPEED', VIEW.width - 36, 120, 15, PALETTE.muted, 'right');
    text(`${Math.round(p.speed)} kt`, VIEW.width - 36, 152, 36,
      state.stall ? PALETTE.red : PALETTE.text, 'right', MONO, 800);
    text(p.airborne ? (state.stall ? 'STALL — nose down!' : 'airborne') : 'on the strip',
      VIEW.width - 36, 190, 17, state.stall ? PALETTE.red : PALETTE.muted, 'right');

    // Artificial horizon.
    const hx = 116;
    const hy = 310;
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, 62, 0, Math.PI * 2); ctx.clip();
    ctx.translate(hx, hy);
    ctx.rotate(p.roll);
    const pitchOffset = clamp(p.pitch, -0.5, 0.5) * 90;
    ctx.fillStyle = '#4a90c4';
    ctx.fillRect(-90, -90 + pitchOffset, 180, 90);
    ctx.fillStyle = '#7a5c3e';
    ctx.fillRect(-90, pitchOffset, 180, 90);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-90, pitchOffset); ctx.lineTo(90, pitchOffset); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hx, hy, 62, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hx - 34, hy); ctx.lineTo(hx - 10, hy); ctx.lineTo(hx, hy + 8); ctx.lineTo(hx + 10, hy); ctx.lineTo(hx + 34, hy);
    ctx.stroke();

    // Bottom-left systems and bottom-right score card. In the cockpit the lit
    // dashboard gauges carry these numbers, so the panels step aside.
    if (!cockpit) {
      panel(18, VIEW.height - 166, 330, 138);
      bar(36, VIEW.height - 134, 150, p.throttle, PALETTE.cyan, 'THR', `${Math.round(p.throttle * 100)}%`);
      bar(36, VIEW.height - 102, 150, state.fuel / 100, state.fuel < 22 ? PALETTE.red : PALETTE.amber, 'FUEL', `${Math.round(state.fuel)}%`);
      bar(36, VIEW.height - 70, 150, state.hull / 100, state.hull < 35 ? PALETTE.red : PALETTE.green, 'HULL', `${Math.round(state.hull)}%`);
      text(`GEAR ${p.gearDown ? 'DOWN' : 'UP'} · FLAPS ${p.flaps ? 'OUT' : 'IN'}`,
        36, VIEW.height - 42, 14, PALETTE.muted, 'left', MONO);

      panel(VIEW.width - 348, VIEW.height - 166, 330, 138);
      text(state.mission.name.toUpperCase(), VIEW.width - 36, VIEW.height - 138, 16, PALETTE.gold, 'right');
      text(`SCORE ${state.score.toLocaleString('en-US')}`, VIEW.width - 36, VIEW.height - 104, 30, PALETTE.text, 'right', MONO, 800);
      const mins = Math.floor(state.time / 60);
      const secs = Math.floor(state.time % 60);
      text(`RINGS ${state.ringsHit}/${state.rings.length} · ${mins}:${String(secs).padStart(2, '0')}`,
        VIEW.width - 36, VIEW.height - 68, 19, PALETTE.muted, 'right', MONO);
      text(state.combo > 1 ? `COMBO ×${state.combo}` : 'land home after the last ring',
        VIEW.width - 36, VIEW.height - 42, 14, state.combo > 1 ? PALETTE.gold : PALETTE.muted, 'right');
    }

    drawMinimap(state);
    drawGuide(state, camera);

    if (state.stall && Math.floor(clock * 3) % 2 === 0) {
      text('STALL', CX, 150, 40, PALETTE.red, 'center', FONT, 900);
    }
    if (state.messageTime > 0 && state.message) {
      const w = Math.min(880, 60 + state.message.length * 12.5);
      panel(CX - w / 2, 104, w, 48, 24);
      text(state.message, CX, 129, 22, PALETTE.text, 'center');
    }
    if (!cockpit) {
      text('W/S throttle · arrows / mouse fly · G gear · F flaps · C camera · P pause',
        CX, VIEW.height - 13, 15, 'rgba(240,248,255,0.9)', 'center');
    }
  }

  function drawMinimap(state) {
    const p = state.plane;
    const mx = VIEW.width - 132;
    const my = 330;
    const scale = 0.032;
    ctx.fillStyle = 'rgba(10,26,40,0.78)';
    ctx.beginPath(); ctx.arc(mx, my, 86, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    const plot = (x, z) => [mx + (x - p.x) * scale, my + (z - p.z) * scale];
    // Runway tick.
    const [rx1, ry1] = plot(0, RUNWAY.zNorth);
    const [rx2, ry2] = plot(0, RUNWAY.zSouth);
    ctx.strokeStyle = '#e8eef2';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(rx1, ry1); ctx.lineTo(rx2, ry2); ctx.stroke();
    state.rings.forEach((ring, index) => {
      if (ring.done || ring.missed) return;
      const [x, y] = plot(ring.x, ring.z);
      if (Math.hypot(x - mx, y - my) > 80) return;
      ctx.fillStyle = index === state.nextRing ? PALETTE.gold : PALETTE.cyan;
      ctx.beginPath(); ctx.arc(x, y, index === state.nextRing ? 7 : 4.5, 0, Math.PI * 2); ctx.fill();
    });
    // Own ship arrow, rotated to heading (map north is up).
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(p.heading);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(8, 10); ctx.lineTo(0, 5); ctx.lineTo(-8, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text('N', mx, my - 72, 15, PALETTE.gold, 'center', MONO, 800);
  }

  function drawGuide(state, camera) {
    const p = state.plane;
    const ring = state.rings[state.nextRing];
    const target = ring || { x: 0, y: RUNWAY.elevation + 30, z: -100 };
    const dist = Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z);
    const pt = camera.project(target.x, target.y, target.z);
    const bearing = Math.atan2(target.x - p.x, -(target.z - p.z));
    const rel = wrapAngle(bearing - p.heading);
    let gx = CX;
    let gy = 210;
    if (pt && Math.abs(rel) < 1.1) {
      gx = clamp(pt.x, 260, VIEW.width - 260);
      gy = clamp(pt.y - 86, 176, VIEW.height - 240);
    } else {
      gx = CX + clamp(rel, -1, 1) * 430;
    }
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(clamp(rel, -1.2, 1.2));
    ctx.fillStyle = ring ? PALETTE.gold : PALETTE.green;
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(15, 12); ctx.lineTo(0, 4); ctx.lineTo(-15, 12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ring ? `RING ${state.nextRing + 1} · ${Math.round(dist)} m` : `STRIP · ${Math.round(dist)} m`,
      gx, gy + 34, 17, ring ? PALETTE.gold : PALETTE.green, 'center', MONO, 800);
  }

  // ---- screens ---------------------------------------------------------------
  function drawTitle(state, best) {
    panel(56, 92, 560, 536, 22);
    text('SKYLINE', 96, 158, 64, PALETTE.text, 'left', FONT, 900);
    text('COURIER', 96, 222, 64, PALETTE.gold, 'left', FONT, 900);
    text('Dawn rings over a small island. Take off, thread every',
      96, 272, 20, PALETTE.muted);
    text('gold ring, mind the fuel, and land her home.',
      96, 300, 20, PALETTE.muted);
    // Mission list; the chosen one is lit.
    state.mission && [0, 1, 2].forEach((i) => {
      const y = 352 + i * 62;
      const active = i === state.missionIndex;
      if (active) {
        ctx.fillStyle = 'rgba(255,201,77,0.16)';
        ctx.beginPath(); ctx.roundRect(88, y - 26, 496, 54, 12); ctx.fill();
        ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2; ctx.stroke();
      }
      const names = ['1 · Dawn Rings — 8 rings, calm', '2 · Canyon Courier — 10 rings, crosswind', '3 · Storm Return — 12 rings, gusts at dusk'];
      text(names[i], 108, y, 21, active ? PALETTE.text : PALETTE.muted, 'left', FONT, active ? 800 : 600);
    });
    text('W/S throttle · arrows / mouse fly · Q/E rudder', 96, 556, 18, PALETTE.muted);
    text('G gear · F flaps · B brake · C camera · M mute', 96, 584, 18, PALETTE.muted);
    if (best > 0) text(`Best score ${best.toLocaleString('en-US')}`, 96, 612, 18, PALETTE.cyan, 'left', MONO);
    const pulse = 0.75 + Math.sin(clock * 4) * 0.25;
    ctx.globalAlpha = pulse;
    text('Press ENTER or click to fly', 336, 664, 27, PALETTE.gold, 'center', FONT, 900);
    ctx.globalAlpha = 1;
  }

  function drawOver(state, best) {
    panel(CX - 330, 128, 660, 430, 22);
    if (state.finished) {
      text('SORTIE COMPLETE', CX, 192, 46, PALETTE.green, 'center', FONT, 900);
      text(`Grade ${state.grade}`, CX, 252, 58, PALETTE.gold, 'center', FONT, 900);
    } else {
      text('DOWN IN THE BAY', CX, 192, 46, PALETTE.red, 'center', FONT, 900);
      text(state.reason, CX, 244, 20, PALETTE.muted, 'center');
    }
    const mins = Math.floor(state.time / 60);
    const secs = Math.floor(state.time % 60);
    const lines = [
      `Score  ${state.score.toLocaleString('en-US')}`,
      `Rings  ${state.ringsHit} hit · ${state.ringsMissed} missed of ${state.rings.length}`,
      `Time  ${mins}:${String(secs).padStart(2, '0')}   Fuel left  ${Math.round(state.fuel)}%   Hull  ${Math.round(state.hull)}%`,
      `Best  ${best.toLocaleString('en-US')}`,
    ];
    lines.forEach((line, i) => text(line, CX, 322 + i * 44, 24, PALETTE.text, 'center', MONO, 700));
    const pulse = 0.75 + Math.sin(clock * 4) * 0.25;
    ctx.globalAlpha = pulse;
    text('ENTER to fly again · 1/2/3 change mission', CX, 524, 23, PALETTE.gold, 'center', FONT, 800);
    ctx.globalAlpha = 1;
  }

  function draw(state, screen, best, cockpit) {
    clock += 1 / 60;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d1622';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const camera = makeCamera(state, cockpit && screen !== SCREEN_TITLE);
    drawSky(state);
    drawClouds(state, camera);
    drawTerrain(state, camera);
    drawRunway(state, camera);
    drawTrees(state, camera);
    drawTowersAndBalloons(state, camera);
    drawRings(state, camera);
    drawShadow(state, camera);
    if (cockpit && screen !== SCREEN_TITLE) drawCockpit(state);
    else drawPlane(state, camera);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
    } else if (screen === SCREEN_OVER) {
      drawHud(state, camera, cockpit);
      drawOver(state, best);
    } else {
      drawHud(state, camera, cockpit);
      if (screen === SCREEN_PAUSED) {
        panel(CX - 240, CY - 110, 480, 220, 20);
        text('PAUSED', CX, CY - 42, 48, PALETTE.text, 'center', FONT, 900);
        text('P or ENTER to resume · R restart sortie', CX, CY + 22, 20, PALETTE.muted, 'center');
        text('W/S throttle · arrows fly · G gear · F flaps', CX, CY + 58, 18, PALETTE.muted, 'center');
      }
    }
  }

  return { draw };
}
