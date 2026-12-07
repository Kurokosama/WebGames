/* Dirt Bike — Kids Game Land */
'use strict';

const W = 900;
const H = 500;
const BASE_Y = 380;
const TRACK_STEP = 8;
const TRACK_LEN = 200000;
const WHEEL_R = 17;
const GRAVITY = 1500;
const BEST_KEY = 'best-dirt-bike';

const DIFFS = {
  easy: { max: 430, amp: 58, label: 'Easy · Rolling Hills' },
  medium: { max: 500, amp: 76, label: 'Medium · Big Air' },
  hard: { max: 580, amp: 94, label: 'Hard · Wild Ramps' }
};

let state = null;
let ctx = null;
let rafId = 0;
let lastTs = 0;
let lastDiff = 'easy';
let keys = { throttle: false, brake: false, left: false, right: false };
let touch = { throttle: false, left: false, right: false };
let uiWired = false;

/* ---------- Seeded random ---------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Terrain ---------- */
function buildTrack(cfg, seed) {
  const rand = mulberry32(seed);
  const count = Math.floor(TRACK_LEN / TRACK_STEP) + 4;
  const heights = new Float32Array(count);
  const coins = [];
  const bumps = [];
  let x = 460;
  while (x < TRACK_LEN - 900) {
    const roll = rand();
    if (roll < 0.18) {
      x += 260 + rand() * 360;
      continue;
    }
    const kicker = roll > 0.72;
    const w = kicker ? 62 + rand() * 52 : 140 + rand() * 160;
    const amp = kicker ? cfg.amp * (1.15 + rand() * 0.5) : cfg.amp * (0.4 + rand() * 0.6);
    bumps.push({ x: x + w * 0.5, w: w, amp: amp });
    const coinCount = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < coinCount; i++) {
      const cx = x + w * 0.5 + (i - coinCount / 2) * 44;
      coins.push({ x: cx, y: 0, got: false });
    }
    x += w * 0.62 + 120 + rand() * 220;
  }
  for (let i = 0; i < bumps.length; i++) {
    const b = bumps[i];
    const start = Math.max(0, Math.floor((b.x - b.w * 1.6) / TRACK_STEP));
    const end = Math.min(count - 1, Math.ceil((b.x + b.w * 1.6) / TRACK_STEP));
    for (let j = start; j <= end; j++) {
      const dx = (j * TRACK_STEP - b.x) / b.w;
      heights[j] += b.amp * Math.exp(-dx * dx * 2.1);
      if (j === start && dx < -1) heights[j] = heights[j];
    }
  }
  for (let i = 0; i < heights.length; i++) {
    heights[i] = BASE_Y - heights[i];
  }
  for (let i = 0; i < coins.length; i++) {
    coins[i].y = terrainAtIn(heights, coins[i].x) - 74 - (i % 3) * 8;
  }
  return { heights: heights, coins: coins };
}

function terrainAtIn(heights, x) {
  const pos = Math.min(heights.length - 2, Math.max(0, x / TRACK_STEP));
  const i = Math.floor(pos);
  const f = pos - i;
  return heights[i] * (1 - f) + heights[i + 1] * f;
}

function terrainAt(x) {
  return terrainAtIn(state.track.heights, x);
}

function slopeAt(x) {
  const d = 10;
  return (terrainAt(x + d) - terrainAt(x - d)) / (d * 2);
}

/* ---------- State ---------- */
function makeBike() {
  return {
    x: 300,
    y: terrainAt(300) - WHEEL_R,
    vy: 0,
    angle: 0,
    speed: 200,
    grounded: true,
    airTime: 0,
    lives: 3,
    crashTimer: 0,
    distance: 0,
    coins: 0,
    invuln: 0
  };
}

function init(diff) {
  lastDiff = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[lastDiff];
  const track = buildTrack(cfg, Date.now() % 100000);
  state = {
    diffKey: lastDiff,
    cfg: cfg,
    track: track,
    bike: null,
    camX: 0,
    camY: 60,
    shake: 0,
    flash: 0,
    over: false,
    dust: [],
    popups: [],
    time: 0
  };
  state.bike = makeBike();
  state.camX = state.bike.x - 250;
  state.camY = state.bike.y - 330;
  const canvas = $('#canvas');
  if (canvas) {
    ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
  }
  if (!uiWired) {
    wireControls();
    uiWired = true;
  }
  saveBest(0, true);
  updateHud();
  setMessage('Hold the throttle and hit those ramps!');
  draw();
  if (!rafId) {
    lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }
}

function setMessage(text) {
  const el = $('#message');
  if (el) el.textContent = text;
}

function updateHud() {
  if (!state) return;
  const b = state.bike;
  const dEl = $('#distance');
  if (dEl) dEl.textContent = Math.floor(b.distance) + ' m';
  const lEl = $('#lives');
  if (lEl) lEl.textContent = b.lives > 0 ? '❤️'.repeat(b.lives) : '💔';
  const cEl = $('#coins');
  if (cEl) cEl.textContent = String(b.coins);
}

function saveBest(distance, initMode) {
  let best = 0;
  try {
    best = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
    if (distance > best) {
      best = Math.floor(distance);
      localStorage.setItem(BEST_KEY, String(best));
    }
  } catch (e) { /* ignore */ }
  const el = $('#best');
  if (el) el.textContent = best ? best + ' m' : '—';
  return best;
}

/* ---------- Crash & game over ---------- */
function crash() {
  if (!state || state.over || state.bike.crashTimer > 0) return;
  const b = state.bike;
  b.lives -= 1;
  b.crashTimer = 1.5;
  state.shake = 1;
  state.flash = 0.6;
  state.dust.length = 0;
  for (let i = 0; i < 22; i++) {
    addDust(b.x - 20, b.y + 10, 1.4);
  }
  if (b.lives <= 0) {
    gameOver();
  } else {
    setMessage('Ouch! ' + b.lives + ' ' + (b.lives === 1 ? 'life' : 'lives') + ' left — shake it off!');
  }
  updateHud();
}

function gameOver() {
  const b = state.bike;
  state.over = true;
  const best = saveBest(b.distance, false);
  showModal(
    '😵 Out of Lives!',
    'You rode ' + Math.floor(b.distance) + ' m and grabbed ' + b.coins + ' coins. Best: ' + best + ' m.',
    'Ride Again',
    () => init(lastDiff)
  );
}

function respawn() {
  const b = state.bike;
  b.x += 40;
  b.y = terrainAt(b.x) - WHEEL_R;
  b.vy = 0;
  b.angle = Math.atan(slopeAt(b.x));
  b.speed = 180;
  b.grounded = true;
  b.invuln = 1;
  b.crashTimer = 0;
  setMessage('Back on the bike! Go go go!');
}

/* ---------- Dust ---------- */
function addDust(x, y, power) {
  if (!state) return;
  state.dust.push({
    x: x + (Math.random() - 0.5) * 12,
    y: y + (Math.random() - 0.5) * 10,
    vx: -40 - Math.random() * 90 * power,
    vy: -20 - Math.random() * 60,
    size: 3 + Math.random() * 6,
    life: 0.5 + Math.random() * 0.5,
    maxLife: 0.9
  });
}

/* ---------- Update ---------- */
function updateBike(dt) {
  const b = state.bike;
  const cfg = state.cfg;

  if (b.crashTimer > 0) {
    b.crashTimer -= dt;
    if (b.crashTimer <= 0) respawn();
    return;
  }
  b.invuln = Math.max(0, b.invuln - dt);

  const throttling = keys.throttle || touch.throttle;
  const braking = keys.brake;
  if (throttling) {
    b.speed = Math.min(cfg.max, b.speed + 300 * dt);
  } else {
    b.speed = Math.max(150, b.speed - 55 * dt);
  }
  if (braking) b.speed = Math.max(120, b.speed - 380 * dt);

  b.x += b.speed * dt;
  if (b.x > TRACK_LEN - 1200) {
    b.x = TRACK_LEN - 1200;
    b.speed = 0;
  }
  b.distance = Math.max(b.distance, (b.x - 300) / 30);

  const groundTop = terrainAt(b.x) - WHEEL_R;

  if (b.grounded) {
    b.angle = Math.atan(slopeAt(b.x));
    if (groundTop > b.y + 2.5) {
      b.grounded = false;
      const rampSlope = slopeAt(b.x - 20);
      b.vy = rampSlope * b.speed;
      b.airTime = 0;
    } else {
      b.y = groundTop;
      b.vy = 0;
    }
    if (b.speed > 200 && Math.random() < 0.5) {
      addDust(b.x - 26, terrainAt(b.x) - 4, 0.55);
    }
  }

  if (!b.grounded) {
    b.airTime += dt;
    const lean = (keys.left || touch.left ? -1 : 0) + (keys.right || touch.right ? 1 : 0);
    b.angle += lean * 5.6 * dt;
    b.vy += GRAVITY * dt;
    b.y += b.vy * dt;
    const landingY = terrainAt(b.x) - WHEEL_R;
    if (b.y >= landingY) {
      const slope = slopeAt(b.x);
      const slopeAngle = Math.atan(slope);
      let diff = b.angle - slopeAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const ok = Math.abs(diff) < 1.0 && Math.abs(b.angle) < 2.0;
      b.y = landingY;
      b.grounded = true;
      b.vy = 0;
      b.angle = slopeAngle;
      if (!ok) {
        crash();
        return;
      }
      if (b.airTime > 0.75) {
        state.popups.push({ text: 'NICE AIR!', x: b.x, y: b.y - 84, t: 1.1 });
        setMessage('Sweet landing! Keep it pinned!');
      }
    }
  }

  // coins
  for (let i = 0; i < state.track.coins.length; i++) {
    const c = state.track.coins[i];
    if (c.got) continue;
    if (Math.abs(c.x - b.x) < 36 && Math.abs(c.y - (b.y - 8)) < 56) {
      c.got = true;
      b.coins += 1;
      updateHud();
      for (let k = 0; k < 7; k++) {
        state.popups.push({ text: '+1', x: c.x + (Math.random() - 0.5) * 20, y: c.y, t: 0.6, coin: true });
        break;
      }
    }
  }

  // popups
  for (let i = state.popups.length - 1; i >= 0; i--) {
    state.popups[i].t -= dt;
    state.popups[i].y -= 30 * dt;
    if (state.popups[i].t <= 0) state.popups.splice(i, 1);
  }

  // camera
  const targetX = b.x - 250;
  const targetY = b.y - 330;
  state.camX += (targetX - state.camX) * Math.min(1, dt * 9);
  state.camY += (targetY - state.camY) * Math.min(1, dt * 4);
}

function updateDust(dt) {
  for (let i = state.dust.length - 1; i >= 0; i--) {
    const p = state.dust[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy += 60 * dt;
    if (p.life <= 0) state.dust.splice(i, 1);
  }
}

/* ---------- Drawing ---------- */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#7ec8e3');
  sky.addColorStop(0.45, '#bfe6ef');
  sky.addColorStop(1, '#f7e3bd');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = 0.9;
  const sun = ctx.createRadialGradient(W - 150, 96, 10, W - 150, 96, 120);
  sun.addColorStop(0, 'rgba(255, 244, 190, 1)');
  sun.addColorStop(0.4, 'rgba(255, 226, 140, 0.75)');
  sun.addColorStop(1, 'rgba(255, 226, 140, 0)');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(W - 150, 96, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe27a';
  ctx.beginPath();
  ctx.arc(W - 150, 96, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // clouds
  const cloudBase = state.camX * 0.12;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 210 - cloudBase) % 1150 + 1150) % 1150 - 120;
    const cy = 46 + (i % 3) * 38;
    const s = 0.8 + (i % 3) * 0.25;
    ctx.beginPath();
    ctx.arc(cx, cy, 26 * s, 0, Math.PI * 2);
    ctx.arc(cx + 30 * s, cy - 10 * s, 22 * s, 0, Math.PI * 2);
    ctx.arc(cx + 56 * s, cy + 2 * s, 20 * s, 0, Math.PI * 2);
    ctx.arc(cx + 26 * s, cy + 10 * s, 24 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMesas() {
  const off = state.camX * 0.22;
  ctx.save();
  ctx.fillStyle = '#d9a97c';
  for (let i = 0; i < 7; i++) {
    const shape = [[0, 0], [40, -64], [96, -64], [150, -20], [190, 0]];
    const bx = ((i * 260 - off) % 1300 + 1300) % 1300 - 200;
    const by = 300 + ((i * 37) % 40);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    for (let j = 0; j < shape.length; j++) ctx.lineTo(bx + shape[j][0], by + shape[j][1]);
    ctx.lineTo(bx + 190, H);
    ctx.lineTo(bx, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.fillStyle = 'rgba(196, 132, 88, 0.45)';
  for (let i = 0; i < 6; i++) {
    const bx = ((i * 310 - state.camX * 0.42) % 1500 + 1500) % 1500 - 240;
    ctx.beginPath();
    ctx.moveTo(bx, 330);
    ctx.quadraticCurveTo(bx + 80, 265, bx + 190, 330);
    ctx.lineTo(bx + 190, H);
    ctx.lineTo(bx, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawTrack() {
  const points = [];
  const startX = Math.floor(state.camX / TRACK_STEP) * TRACK_STEP;
  for (let sx = -40; sx <= W + 40; sx += 10) {
    const wx = startX + sx;
    const y = terrainAt(wx) - state.camY;
    points.push([sx, y]);
  }
  // dirt body
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.lineTo(W + 60, H + 80);
  ctx.lineTo(-60, H + 80);
  ctx.closePath();
  const dirt = ctx.createLinearGradient(0, 200, 0, H + 80);
  dirt.addColorStop(0, '#b9793f');
  dirt.addColorStop(1, '#7d4a24');
  ctx.fillStyle = dirt;
  ctx.fill();

  // top grass edge
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1] + 2);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1] + 2);
  ctx.strokeStyle = '#8fbf4f';
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#b7e26a';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // dirt speckles
  ctx.save();
  ctx.fillStyle = 'rgba(90, 52, 24, 0.35)';
  for (let i = 0; i < 40; i++) {
    const wx = ((i * 137 + 53) % 3200);
    const sx = wx - (state.camX % 3200);
    if (sx < -20 || sx > W + 20) continue;
    const y = terrainAt(state.camX + sx) - state.camY;
    ctx.beginPath();
    ctx.arc(sx, y + 38 + (i % 5) * 22, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCoins() {
  const t = state.time;
  for (let i = 0; i < state.track.coins.length; i++) {
    const c = state.track.coins[i];
    if (c.got) continue;
    const sx = c.x - state.camX;
    if (sx < -40 || sx > W + 40) continue;
    const sy = c.y - state.camY + Math.sin(t * 3 + i) * 4;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.shadowColor = 'rgba(255, 210, 60, 0.9)';
    ctx.shadowBlur = 14;
    const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, 14);
    g.addColorStop(0, '#fff6b8');
    g.addColorStop(0.6, '#ffd23e');
    g.addColorStop(1, '#e09b18');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#b97b10';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-4, -5, 3.6, 2.2, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawBike() {
  const b = state.bike;
  if (b.crashTimer > 0.9) return;
  const sx = b.x - state.camX;
  const sy = b.y - state.camY;

  // draw order is already in wrapper
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(b.angle);
  ctx.globalAlpha = b.invuln > 0 && Math.floor(state.time * 14) % 2 === 0 ? 0.45 : 1;

  // wheels
  const wheels = [[-30, -2], [34, -2]];
  for (let i = 0; i < wheels.length; i++) {
    const wx = wheels[i][0];
    const wy = wheels[i][1];
    ctx.fillStyle = '#2b2b33';
    ctx.beginPath();
    ctx.arc(wx, wy, WHEEL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#63636f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wx, wy, WHEEL_R - 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#cfcfd8';
    ctx.lineWidth = 2;
    for (let s = 0; s < 5; s++) {
      const a = state.time * 22 + s * (Math.PI * 2 / 5);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + Math.cos(a) * (WHEEL_R - 5), wy + Math.sin(a) * (WHEEL_R - 5));
      ctx.stroke();
    }
    ctx.fillStyle = '#9ca3af';
    ctx.beginPath();
    ctx.arc(wx, wy, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // frame
  ctx.strokeStyle = '#e8483f';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-30, -14);
  ctx.lineTo(-6, -26);
  ctx.lineTo(22, -24);
  ctx.lineTo(34, -14);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, -22);
  ctx.lineTo(-2, -2);
  ctx.stroke();
  // engine
  ctx.fillStyle = '#4b4b57';
  roundRect(-16, -18, 24, 14, 4);
  ctx.fill();

  // seat
  ctx.fillStyle = '#23232c';
  roundRect(-26, -32, 30, 8, 4);
  ctx.fill();
  // handlebar
  ctx.strokeStyle = '#cfd4dc';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(24, -26);
  ctx.lineTo(34, -42);
  ctx.lineTo(44, -40);
  ctx.stroke();

  // rider
  ctx.save();
  ctx.translate(-2, -34);
  ctx.rotate(0.18);
  // legs
  ctx.strokeStyle = '#2f4a75';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.lineTo(9, 14);
  ctx.lineTo(-2, 20);
  ctx.stroke();
  // body
  ctx.fillStyle = '#3b6fb6';
  roundRect(-11, -18, 22, 22, 9);
  ctx.fill();
  // arm
  ctx.strokeStyle = '#3b6fb6';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(4, -10);
  ctx.lineTo(22, -2);
  ctx.lineTo(30, -8);
  ctx.stroke();
  // helmet
  ctx.fillStyle = '#f5f7fb';
  ctx.beginPath();
  ctx.arc(4, -24, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c9ad6';
  ctx.beginPath();
  ctx.arc(5, -24, 12, -0.4, 1.6);
  ctx.lineTo(4, -24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#22303f';
  ctx.beginPath();
  ctx.arc(11, -22, 3.4, 0, Math.PI * 2);
  ctx.fill();
  // helmet stripe
  ctx.strokeStyle = '#e8483f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(4, -24, 12, 2.4, 3.6);
  ctx.stroke();
  ctx.restore();

  // exhaust flame
  if ((keys.throttle || touch.throttle) && Math.random() < 0.6) {
    ctx.fillStyle = 'rgba(255, 190, 80, 0.7)';
    ctx.beginPath();
    ctx.ellipse(-26, -12, 9 + Math.random() * 5, 4, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDust() {
  for (let i = 0; i < state.dust.length; i++) {
    const p = state.dust[i];
    const a = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = a * 0.6;
    ctx.fillStyle = '#d8b98a';
    ctx.beginPath();
    ctx.arc(p.x - state.camX, p.y - state.camY, p.size * (1.5 - a * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPopups() {
  for (let i = 0; i < state.popups.length; i++) {
    const p = state.popups[i];
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.t * 1.6));
    ctx.font = '800 22px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(30, 40, 60, 0.45)';
    ctx.fillStyle = p.coin ? '#ffe066' : '#fff8d8';
    const sx = p.x - state.camX;
    const sy = p.y - state.camY;
    ctx.strokeText(p.text, sx, sy);
    ctx.fillText(p.text, sx, sy);
    ctx.restore();
  }
}

function drawSpeedMeter() {
  const b = state.bike;
  const ratio = Math.max(0, Math.min(1, (b.speed - 120) / (state.cfg.max - 120)));
  const cx = W - 74;
  const cy = H - 62;
  ctx.save();
  ctx.fillStyle = 'rgba(28, 34, 46, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, 34, Math.PI * 0.85, Math.PI * 0.85 + Math.PI * 1.3 * ratio);
  ctx.strokeStyle = ratio > 0.75 ? '#ff7e67' : '#9be37a';
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '800 20px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(b.speed / 5)), cx, cy + 6);
  ctx.font = '600 10px "Baloo 2", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('km/h', cx, cy + 20);
  ctx.restore();
}

function draw() {
  if (!ctx || !state) return;
  ctx.save();
  if (state.shake > 0) {
    const s = state.shake * 10;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawSky();
  drawMesas();
  drawTrack();
  drawCoins();
  drawBike();
  drawDust();
  drawPopups();
  ctx.restore();
  drawSpeedMeter();
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255, 244, 220, ' + state.flash * 0.55 + ')';
    ctx.fillRect(0, 0, W, H);
    state.flash = Math.max(0, state.flash - 0.02);
  }
}

/* ---------- Loop ---------- */
function loop(ts) {
  if (!state) return;
  const dt = lastTs ? Math.min(0.045, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;
  if (!state.over) {
    state.time += dt;
    state.shake = Math.max(0, state.shake - dt * 2.2);
    updateBike(dt);
    updateDust(dt);
    updateHud();
  } else {
    state.time += dt;
    updateDust(dt);
  }
  draw();
  rafId = requestAnimationFrame(loop);
}

/* ---------- Controls ---------- */
function wireControls() {
  const throttle = $('#throttle-btn');
  const leanBack = $('#lean-back-btn');
  const leanFwd = $('#lean-fwd-btn');

  function bindHold(el, on, off) {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('pressed');
      on();
    });
    const release = () => { el.classList.remove('pressed'); off(); };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);
  }

  bindHold(throttle, () => { touch.throttle = true; }, () => { touch.throttle = false; });
  bindHold(leanBack, () => { touch.left = true; }, () => { touch.left = false; });
  bindHold(leanFwd, () => { touch.right = true; }, () => { touch.right = false; });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === ' ') { e.preventDefault(); keys.throttle = true; }
    else if (e.key === 'ArrowDown') { e.preventDefault(); keys.brake = true; }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); keys.left = true; }
    else if (e.key === 'ArrowRight') { e.preventDefault(); keys.right = true; }
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowUp' || e.key === ' ') { keys.throttle = false; }
    else if (e.key === 'ArrowDown') { keys.brake = false; }
    else if (e.key === 'ArrowLeft') { keys.left = false; }
    else if (e.key === 'ArrowRight') { keys.right = false; }
  });
}

initGameFrame({
  title: 'Dirt Bike',
  emoji: '🏍️',
  difficulties: [
    { value: 'easy', label: DIFFS.easy.label },
    { value: 'medium', label: DIFFS.medium.label },
    { value: 'hard', label: DIFFS.hard.label }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(lastDiff)
});

init('easy');
