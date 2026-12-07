'use strict';

/* Snow Slalom — steer down an endless slope, dodge obstacles, ski through gates. */

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

const W = 760;
const H = 520;
const PLAYER_Y = 400;
const SKIER_W = 26;
const SKIER_H = 34;
const BEST_KEY = 'best-snow-slalom';

const DIFFS = {
  easy: { speed: 150, ramp: 1.0, spacing: 1.0, lives: 4 },
  medium: { speed: 210, ramp: 1.45, spacing: 1.3, lives: 3 },
  hard: { speed: 280, ramp: 1.95, spacing: 1.6, lives: 2 }
};

const OBSTACLE_TYPES = [
  { type: 'tree', w: 46, h: 56, weight: 5 },
  { type: 'rock', w: 42, h: 30, weight: 2 },
  { type: 'snowman', w: 38, h: 48, weight: 1.4 }
];

let state = {
  diff: 'medium',
  cfg: DIFFS.medium,
  status: 'idle',
  score: 0,
  flags: 0,
  best: Number(localStorage.getItem(BEST_KEY)) || 0,
  distance: 0,
  speed: DIFFS.medium.speed,
  x: W / 2,
  vx: 0,
  tilt: 0,
  obstacles: [],
  gates: [],
  snow: [],
  trail: [],
  particles: [],
  keys: { left: false, right: false },
  pointerX: null,
  nextSpawn: 240,
  nextGate: 460,
  flashText: '',
  flashLife: 0,
  runTime: 0,
  lives: 4,
  invulnUntil: 0,
  crashTimer: null
};

let raf = null;
let lastTime = 0;

/* ---------- helpers ---------- */

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function updateStats() {
  $('#score').textContent = state.score;
  $('#lives').textContent = state.lives;
  $('#flags').textContent = state.flags;
  $('#best').textContent = state.best ? state.best : '—';
}

function pickObstacle() {
  const total = OBSTACLE_TYPES.reduce((sum, o) => sum + o.weight, 0);
  let roll = Math.random() * total;
  for (const o of OBSTACLE_TYPES) {
    roll -= o.weight;
    if (roll <= 0) return o;
  }
  return OBSTACLE_TYPES[0];
}

/* ---------- state lifecycle ---------- */

function buildSnow() {
  state.snow = [];
  for (let i = 0; i < 70; i++) {
    state.snow.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 1 + Math.random() * 2.4,
      speed: 26 + Math.random() * 60,
      drift: 6 + Math.random() * 16
    });
  }
}

function init(diff) {
  state.diff = DIFFS[diff] ? diff : 'medium';
  state.cfg = DIFFS[state.diff];
  state.lives = state.cfg.lives;
  state.invulnUntil = 0;
  state.status = 'idle';
  state.score = 0;
  state.flags = 0;
  state.distance = 0;
  state.speed = state.cfg.speed;
  state.x = W / 2;
  state.vx = 0;
  state.tilt = 0;
  state.obstacles = [];
  state.gates = [];
  state.trail = [];
  state.particles = [];
  state.keys.left = false;
  state.keys.right = false;
  state.pointerX = null;
  state.nextSpawn = 240;
  state.nextGate = 460;
  state.flashText = '';
  state.flashLife = 0;
  state.runTime = 0;
  if (state.crashTimer) {
    clearTimeout(state.crashTimer);
    state.crashTimer = null;
  }
  clearTimeout(state.flashTimer);
  buildSnow();
  const message = $('#message');
  message.classList.remove('hidden');
  message.textContent = 'Press ← → (or tap) to start skiing!';
  updateStats();
  draw();
}

function startRun() {
  if (state.status === 'running') return;
  state.status = 'running';
  state.runTime = 0;
  $('#message').classList.add('hidden');
}

/* ---------- spawning ---------- */

function spawnObstacle() {
  const spec = pickObstacle();
  const margin = 34;
  const x = margin + Math.random() * (W - margin * 2);
  // Keep a little breathing room: never place two obstacles on the same line.
  const crowded = state.obstacles.some((o) => Math.abs(o.y - (-70)) < 90 && Math.abs(o.x - x) < 74);
  if (crowded) return;
  state.obstacles.push({
    type: spec.type,
    x,
    y: -70,
    w: spec.w,
    h: spec.h,
    variant: Math.floor(Math.random() * 3),
    sway: Math.random() * Math.PI * 2
  });
}

function spawnGate() {
  const gap = 132;
  const gapX = 120 + Math.random() * (W - 240);
  state.gates.push({ gapX, gap, y: -70, checked: false, wobble: Math.random() * Math.PI * 2 });
}

/* ---------- simulation ---------- */

function gameOver() {
  if (state.status !== 'running') return;
  state.status = 'over';
  const score = state.score;
  if (score > state.best) {
    state.best = score;
    localStorage.setItem(BEST_KEY, String(score));
  }
  for (let i = 0; i < 18; i++) {
    state.particles.push({
      x: state.x + randInt(-18, 18),
      y: PLAYER_Y + randInt(-10, 14),
      vx: randInt(-140, 140),
      vy: randInt(-190, -40),
      r: 2 + Math.random() * 3.5,
      life: 0.9,
      max: 0.9
    });
  }
  updateStats();
  state.crashTimer = setTimeout(() => {
    const message = `You scored <b>${score}</b> points and passed <b>${state.flags}</b> gate${state.flags === 1 ? '' : 's'}!`;
    showModal('🎿 Wipeout!', message);
  }, 650);
}

function update(dt) {
  if (state.status === 'running') {
    state.runTime += dt;
    state.speed = Math.min(640, state.cfg.speed + clamp(state.distance * 0.055 * state.cfg.ramp, 0, 330));
    const step = state.speed * dt;
    state.distance += step;

    // Steering: keyboard takes priority; otherwise follow the pointer.
    let desired = 0;
    if (state.keys.left) desired -= 1;
    if (state.keys.right) desired += 1;
    if (state.pointerX !== null) {
      const dx = state.pointerX - state.x;
      desired = clamp(dx / 46, -1, 1);
    }
    const steerSpeed = 330;
    const targetVx = desired * steerSpeed;
    state.vx += (targetVx - state.vx) * Math.min(1, dt * 9);
    state.x = clamp(state.x + state.vx * dt, 24, W - 24);
    state.tilt = state.vx / steerSpeed;

    // Trail of ski marks.
    if (state.trail.length === 0 || Math.abs(state.trail[state.trail.length - 1].y - (PLAYER_Y + 16)) > 7) {
      state.trail.push({ x: state.x, y: PLAYER_Y + 16, life: 1 });
    }
    state.trail.forEach((t) => {
      t.y += step;
      t.life -= dt * 0.5;
    });
    state.trail = state.trail.filter((t) => t.life > 0 && t.y < H + 20);
    if (state.trail.length > 26) state.trail.shift();

    // Scroll obstacles and gates.
    state.obstacles.forEach((o) => {
      o.y += step;
      o.sway += dt * 2;
    });
    state.gates.forEach((g) => {
      g.y += step;
    });

    // Score + spawn pacing.
    state.score = Math.floor(state.distance / 30) + state.flags * 15;
    updateStats();

    if (state.distance > state.nextSpawn) {
      spawnObstacle();
      state.nextSpawn = state.distance + 180 / state.cfg.spacing + Math.random() * 120;
    }
    if (state.distance > state.nextGate) {
      spawnGate();
      state.nextGate = state.distance + 620 + Math.random() * 200;
    }

    // Gate pass check.
    for (const g of state.gates) {
      if (!g.checked && g.y >= PLAYER_Y - 6) {
        g.checked = true;
        if (Math.abs(state.x - g.gapX) < g.gap / 2 - 12) {
          state.flags++;
          state.flashText = `Gate ${state.flags}!`;
          state.flashLife = 1.1;
          burstParticles(g.gapX, PLAYER_Y - 20);
        } else {
          state.flashText = 'Missed a gate';
          state.flashLife = 0.9;
        }
        updateStats();
      }
    }

    // Collision with obstacles.
    for (const o of state.obstacles) {
      if (o.y < PLAYER_Y - 80 || o.y > PLAYER_Y + 80) continue;
      const hitX = Math.abs(o.x - state.x) < o.w / 2 + SKIER_W / 2 - 5;
      const hitY = Math.abs(o.y - (PLAYER_Y - 4)) < o.h / 2 + SKIER_H / 2 - 8;
      if (hitX && hitY) {
        if (performance.now() < state.invulnUntil) continue;
        if (state.lives > 1) {
          state.lives -= 1;
          state.invulnUntil = performance.now() + 1500;
          state.obstacles = state.obstacles.filter((ob) => Math.abs(ob.y - PLAYER_Y) > 150);
          burstParticles(state.x, PLAYER_Y - 6);
          state.flashText = '❤️ ' + state.lives + ' heart' + (state.lives === 1 ? '' : 's') + ' left!';
          state.flashLife = 1.2;
          updateStats();
          break;
        }
        gameOver();
        break;
      }
    }

    state.obstacles = state.obstacles.filter((o) => o.y < H + 90);
    state.gates = state.gates.filter((g) => g.y < H + 90);
  }

  // Snowflake fall (all states).
  state.snow.forEach((s) => {
    s.y += (s.speed + state.speed * 0.35) * dt;
    s.x += Math.sin(s.y * 0.02 + s.drift) * 10 * dt;
    if (s.y > H + 10) {
      s.y = -10;
      s.x = Math.random() * W;
    }
  });

  state.particles.forEach((p) => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
    p.life -= dt;
  });
  state.particles = state.particles.filter((p) => p.life > 0);

  if (state.flashLife > 0) state.flashLife -= dt;
}

function burstParticles(x, y) {
  for (let i = 0; i < 12; i++) {
    state.particles.push({
      x,
      y,
      vx: randInt(-90, 90),
      vy: randInt(-140, -10),
      r: 2 + Math.random() * 2.5,
      life: 0.75,
      max: 0.75,
      sparkle: true
    });
  }
}

/* ---------- rendering ---------- */

function drawMountains() {
  const offset = (state.distance * 0.04) % 260;

  // Far ridge.
  ctx.fillStyle = '#d5e9f6';
  ctx.beginPath();
  ctx.moveTo(-40, 134);
  for (let i = -1; i < 6; i++) {
    const bx = i * 260 - offset;
    ctx.lineTo(bx + 110, 62);
    ctx.lineTo(bx + 220, 134);
  }
  ctx.lineTo(W + 80, 134);
  ctx.closePath();
  ctx.fill();

  // Near ridge.
  ctx.fillStyle = '#b9d8ee';
  ctx.beginPath();
  ctx.moveTo(-40, 134);
  for (let i = -1; i < 7; i++) {
    const bx = i * 210 - ((offset * 1.6) % 210);
    ctx.lineTo(bx + 90, 52 + (i % 2 === 0 ? 0 : 18));
    ctx.lineTo(bx + 180, 134);
  }
  ctx.lineTo(W + 80, 134);
  ctx.closePath();
  ctx.fill();

  // Snow caps on the near ridge.
  ctx.fillStyle = '#f7fcff';
  for (let i = -1; i < 7; i++) {
    const bx = i * 210 - ((offset * 1.6) % 210);
    const px = bx + 90;
    const py = 52 + (i % 2 === 0 ? 0 : 18);
    if (px < -40 || px > W + 40) continue;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + 16, py + 26);
    ctx.lineTo(px + 6, py + 22);
    ctx.lineTo(px, py + 30);
    ctx.lineTo(px - 6, py + 22);
    ctx.lineTo(px - 16, py + 26);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSlope() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#dff1fb');
  grad.addColorStop(0.35, '#cde9f9');
  grad.addColorStop(1, '#b6ddf3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  drawMountains();

  // Faint ski tracks / slope texture scrolling with distance.
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  const scroll = state.distance % 120;
  for (let y = 140 + scroll; y < H; y += 120) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(W / 2, y + 26, W, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPine(x, y, size, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(40, 92, 72, 0.85)';
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * 0.55, y);
  ctx.lineTo(x - size * 0.55, y);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - size * 1.5);
  ctx.lineTo(x + size * 0.42, y - size * 0.42);
  ctx.lineTo(x - size * 0.42, y - size * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.moveTo(x, y - size * 1.5);
  ctx.lineTo(x + size * 0.16, y - size * 1.14);
  ctx.lineTo(x - size * 0.16, y - size * 1.14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSideForest() {
  const spacing = 96;
  const scroll = state.distance % spacing;
  for (let row = -1; row < H / spacing + 1; row++) {
    const y = row * spacing + scroll;
    if (y < 128) continue;
    drawPine(42, y, 24, 0.92);
    drawPine(W - 44, y + 48, 21, 0.85);
    if (row % 2 === 0) {
      drawPine(88, y + 52, 15, 0.55);
      drawPine(W - 92, y - 20, 14, 0.5);
    }
  }
}

function drawSnowfall() {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (const s of state.snow) {
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTree(o) {
  const { x, y } = o;
  ctx.fillStyle = '#8a5a3b';
  ctx.fillRect(x - 3, y + 8, 6, 12);
  const greens = ['#2f7d5c', '#358a66', '#2c7154'];
  ctx.fillStyle = greens[o.variant % greens.length];
  for (let i = 0; i < 3; i++) {
    const w = 34 - i * 8;
    const yy = y + 12 - i * 12;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, yy);
    ctx.lineTo(x, yy - 18);
    ctx.lineTo(x + w / 2, yy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.moveTo(x - 7, y - 10);
  ctx.lineTo(x, y - 18);
  ctx.lineTo(x + 7, y - 10);
  ctx.closePath();
  ctx.fill();
}

function drawRock(o) {
  const { x, y } = o;
  ctx.fillStyle = '#94a6b3';
  ctx.beginPath();
  ctx.ellipse(x, y + 4, 17, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#aebfcb';
  ctx.beginPath();
  ctx.ellipse(x - 3, y - 2, 12, 8, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(x - 5, y - 6, 8, 4.5, -0.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawSnowman(o) {
  const { x, y } = o;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y + 8, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y - 8, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#38485c';
  ctx.beginPath();
  ctx.arc(x - 3.4, y - 10, 1.4, 0, Math.PI * 2);
  ctx.arc(x + 3.4, y - 10, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff9f43';
  ctx.beginPath();
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x + 7, y - 4);
  ctx.lineTo(x, y - 3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e95d8a';
  ctx.fillRect(x - 10, y - 21, 20, 4);
  ctx.fillRect(x - 6, y - 27, 12, 7);
}

function drawObstacle(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(1.18, 1.18);
  const local = { type: o.type, x: 0, y: 0, variant: o.variant };
  if (o.type === 'tree') drawTree(local);
  else if (o.type === 'rock') drawRock(local);
  else drawSnowman(local);
  ctx.restore();
}

function drawGate(g) {
  const left = g.gapX - g.gap / 2;
  const right = g.gapX + g.gap / 2;
  const passed = g.checked && Math.abs(state.x - g.gapX) < g.gap / 2 - 12;
  [left, right].forEach((px, i) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 2, g.y - 26, 4, 30);
    ctx.fillStyle = i === 0 ? '#ff9f43' : '#f47ba1';
    ctx.beginPath();
    ctx.moveTo(px + 2, g.y - 25);
    ctx.lineTo(px + 26, g.y - 18);
    ctx.lineTo(px + 2, g.y - 11);
    ctx.closePath();
    ctx.fill();
  });
  if (!g.checked) {
    ctx.strokeStyle = 'rgba(255, 159, 67, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(left + 6, g.y - 4);
    ctx.lineTo(right - 6, g.y - 4);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (passed) {
    ctx.fillStyle = 'rgba(255, 214, 102, 0.25)';
    ctx.fillRect(left, g.y - 30, g.gap, 34);
  }
}

function drawTrail() {
  ctx.save();
  ctx.lineCap = 'round';
  for (const t of state.trail) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.5 * t.life})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(t.x - 8, t.y - 4);
    ctx.lineTo(t.x - 6, t.y + 10);
    ctx.moveTo(t.x + 8, t.y - 4);
    ctx.lineTo(t.x + 6, t.y + 10);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSkier() {
  const x = state.x;
  const y = PLAYER_Y;
  ctx.save();
  ctx.translate(x, y);
  if (performance.now() < state.invulnUntil) ctx.globalAlpha = 0.45;
  ctx.rotate(state.tilt * 0.28);
  ctx.scale(1.22, 1.22);

  ctx.fillStyle = 'rgba(58, 96, 130, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 20, 18, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Skis.
  ctx.strokeStyle = '#2f4f6f';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-9, -14);
  ctx.lineTo(-9, 20);
  ctx.moveTo(9, -14);
  ctx.lineTo(9, 20);
  ctx.stroke();
  ctx.strokeStyle = '#5c7d9a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-9, 20);
  ctx.lineTo(-12, 24);
  ctx.moveTo(9, 20);
  ctx.lineTo(12, 24);
  ctx.stroke();

  // Body.
  ctx.fillStyle = '#ff7e67';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-8, -8, 16, 20, 6) : ctx.rect(-8, -8, 16, 20);
  ctx.fill();

  // Arms + poles.
  ctx.strokeStyle = '#33505e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-7, -2);
  ctx.lineTo(-15, 8);
  ctx.moveTo(7, -2);
  ctx.lineTo(15, 8);
  ctx.stroke();
  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-15, 8);
  ctx.lineTo(-18, 24);
  ctx.moveTo(15, 8);
  ctx.lineTo(18, 24);
  ctx.stroke();

  // Head + beanie.
  ctx.fillStyle = '#ffe0bd';
  ctx.beginPath();
  ctx.arc(0, -14, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a90c4';
  ctx.beginPath();
  ctx.arc(0, -17, 7, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -23, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff7e67';
  ctx.beginPath();
  ctx.arc(-3, -25, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33505e';
  ctx.beginPath();
  ctx.arc(-2.6, -13, 1.1, 0, Math.PI * 2);
  ctx.arc(2.6, -13, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParticles() {
  for (const p of state.particles) {
    const alpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.sparkle ? `rgba(255, 214, 102, ${alpha})` : `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFlash() {
  if (state.flashLife <= 0) return;
  const alpha = clamp(state.flashLife, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '800 28px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#2f6d8e';
  ctx.fillText(state.flashText, W / 2, 170);
  ctx.restore();
}

function draw() {
  drawSlope();
  drawSideForest();
  drawSnowfall();
  state.gates.forEach(drawGate);
  drawTrail();
  state.obstacles.forEach(drawObstacle);
  if (state.status !== 'over') drawSkier();
  drawParticles();
  drawFlash();
}

/* ---------- main loop ---------- */

function loop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  update(dt);
  draw();
  raf = requestAnimationFrame(loop);
}

/* ---------- input ---------- */

function pointerXFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  return ((event.clientX - rect.left) / rect.width) * W;
}

function onKeyDown(event) {
  if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
    state.keys.left = true;
    state.pointerX = null;
    startRun();
    event.preventDefault();
  } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
    state.keys.right = true;
    state.pointerX = null;
    startRun();
    event.preventDefault();
  } else if (event.key === ' ' || event.key === 'Enter') {
    startRun();
    event.preventDefault();
  }
}

function onKeyUp(event) {
  if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') state.keys.left = false;
  if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') state.keys.right = false;
}

function onPointerMove(event) {
  state.pointerX = pointerXFromEvent(event);
}

function onPointerDown(event) {
  if (state.status === 'idle' || state.status === 'over') {
    startRun();
  }
  state.pointerX = pointerXFromEvent(event);
}

function onPointerUp() {
  state.pointerX = null;
}

/* ---------- boot ---------- */

function setupCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = '100%';
  canvas.style.aspectRatio = W + ' / ' + H;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerdown', onPointerDown);
window.addEventListener('pointerup', onPointerUp);

initGameFrame({
  title: 'Snow Slalom',
  emoji: '🎿',
  difficulties: [
    { value: 'easy', label: 'Easy · Bunny slope' },
    { value: 'medium', label: 'Medium · Powder run' },
    { value: 'hard', label: 'Hard · Black diamond' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.diff)
});

setupCanvas();
init('easy');
raf = requestAnimationFrame(loop);
