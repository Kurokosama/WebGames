/* ============================================================
   Hurdles — a canvas sprint. Alternate step keys to build
   speed, jump over the hurdles and beat the stadium clock.
   ============================================================ */
'use strict';

const BEST_KEY = 'best-hurdles';
const W = 900;
const H = 420;
const GROUND_Y = 330;
const RUNNER_X = 280;
const PX_PER_M = 26;

const DIFFS = {
  easy:   { distance: 60,  hurdles: 4, target: 10.5, maxSpeed: 9.6,  accel: 1.15, jump: 5.0,  gravity: 14.0, mult: 1.0 },
  medium: { distance: 80,  hurdles: 5, target: 11.8, maxSpeed: 10.6, accel: 1.20, jump: 5.2,  gravity: 14.0, mult: 1.1 },
  hard:   { distance: 100, hurdles: 6, target: 13.0, maxSpeed: 11.6, accel: 1.25, jump: 5.45, gravity: 14.5, mult: 1.2 }
};

const state = {
  difficulty: 'easy',
  status: 'idle',         // idle | running | finished
  dist: 0,
  speed: 0,
  y: 0,
  vy: 0,
  time: 0,
  stumbles: 0,
  jumps: 0,
  lastSide: null,
  stride: 0,
  hurdles: [],
  best: 0,
  raf: 0,
  lastTs: 0,
  shake: 0,
  particles: []
};

const cfg = () => DIFFS[state.difficulty] || DIFFS.easy;
let ctx = null;

function readBest() {
  try {
    const n = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) {
    return 0;
  }
}

function saveBest(value) {
  try {
    localStorage.setItem(BEST_KEY, String(value));
  } catch (e) { /* storage unavailable */ }
}

/* ---------------- Canvas setup ---------------- */
function setupCanvas() {
  const canvas = document.getElementById('track');
  if (!canvas) return null;
  const c = canvas.getContext('2d');
  if (!c) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  return c;
}

/* ---------------- Hud ---------------- */
function setHint(text, urgent) {
  const el = document.getElementById('race-hint');
  if (!el) return;
  el.textContent = text;
  el.className = 'race-hint' + (urgent ? ' urgent' : '');
}

function updateHud() {
  const d = document.getElementById('dist');
  const s = document.getElementById('speed');
  const t = document.getElementById('time');
  const b = document.getElementById('best');
  if (d) d.textContent = String(Math.min(cfg().distance, Math.floor(state.dist)));
  if (s) s.textContent = state.speed.toFixed(1);
  if (t) t.textContent = state.time.toFixed(1);
  if (b) b.textContent = String(state.best);
}

/* ---------------- Race lifecycle ---------------- */
function buildHurdles() {
  const c = cfg();
  const list = [];
  const first = 9;
  const gap = (c.distance - first - 6) / (c.hurdles + 1);
  for (let i = 0; i < c.hurdles; i++) {
    list.push({
      x: first + gap * (i + 1),
      passed: false,
      hit: false
    });
  }
  return list;
}

function startRace() {
  cancelAnimationFrame(state.raf);
  const c = cfg();
  state.status = 'running';
  state.dist = 0;
  state.speed = 0;
  state.y = 0;
  state.vy = 0;
  state.time = 0;
  state.stumbles = 0;
  state.jumps = 0;
  state.lastSide = null;
  state.stride = 0;
  state.shake = 0;
  state.particles = [];
  state.hurdles = buildHurdles();
  state.best = readBest();
  setHint('Alternate STEP ◀ / STEP ▶ to sprint — jump the hurdles!', false);
  hideModal();
  updateHud();
  draw();
  state.lastTs = 0;
  state.raf = requestAnimationFrame(loop);
}

function finishRace() {
  state.status = 'finished';
  cancelAnimationFrame(state.raf);
  const c = cfg();
  state.dist = c.distance;
  const bonus = Math.max(0, Math.round((c.target - state.time) * 150));
  const score = Math.max(100, Math.round((2000 + bonus) * c.mult));
  if (score > state.best) {
    state.best = score;
    saveBest(state.best);
  }
  updateHud();
  draw();
  const title = score >= 2800 ? '🏆 Hurdle Hero!' : score >= 2000 ? '🎉 Great Run!' : '🏁 Good Race!';
  const text = 'You ran ' + c.distance + 'm in ' + state.time.toFixed(2) + 's with ' + state.stumbles +
    ' stumble' + (state.stumbles === 1 ? '' : 's') + ' and ' + state.jumps + ' jumps. Score: ' + score +
    '. Best: ' + state.best + '.';
  showModal(title, text, 'Race Again', () => startRace());
  if (score >= 2000) burstConfetti();
}

/* ---------------- Input ---------------- */
function pressStep(side) {
  if (state.status === 'idle' || state.status === 'finished') startRace();
  if (state.status !== 'running') return;
  const c = cfg();
  const boost = state.lastSide && state.lastSide !== side ? c.accel : c.accel * 0.22;
  state.speed = Math.min(c.maxSpeed, state.speed + boost);
  state.lastSide = side;
  state.stride += 0.55;
}

function jump() {
  if (state.status === 'idle' || state.status === 'finished') startRace();
  if (state.status !== 'running') return;
  if (state.y > 0.001) return;
  state.vy = cfg().jump;
  state.jumps += 1;
  addParticles(RUNNER_X, GROUND_Y - 6, '#ffe08a', 6);
}

function stumble() {
  state.speed *= 0.28;
  state.stumbles += 1;
  state.time += 0.35;
  state.shake = 0.35;
  addParticles(RUNNER_X + 30, GROUND_Y - 30, '#ff8f6b', 14);
  setHint('Ouch! You clipped a hurdle — speed up again!', true);
}

/* ---------------- Particles ---------------- */
function addParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: x,
      y: y,
      vx: (Math.random() - 0.35) * 220,
      vy: -(80 + Math.random() * 180),
      life: 0.5 + Math.random() * 0.35,
      size: 2 + Math.random() * 3,
      color: color
    });
  }
}

function updateParticles(dt) {
  state.particles = state.particles.filter((p) => p.life > 0);
  state.particles.forEach((p) => {
    p.life -= dt;
    p.vy += 620 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  });
}

/* ---------------- Physics ---------------- */
function update(dt) {
  if (state.status !== 'running') return;
  const c = cfg();
  state.time += dt;
  const prevDist = state.dist;
  state.speed = Math.max(0, state.speed - 0.45 * dt);
  state.dist = Math.min(c.distance, state.dist + state.speed * dt);
  state.stride += state.speed * dt * 2.4;
  state.shake = Math.max(0, state.shake - dt);

  if (state.y > 0 || state.vy > 0) {
    state.vy -= c.gravity * dt;
    state.y = Math.max(0, state.y + state.vy * dt);
    if (state.y === 0 && state.vy < 0) state.vy = 0;
  }

  state.hurdles.forEach((h) => {
    if (h.passed) return;
    if (prevDist < h.x && state.dist >= h.x) {
      h.passed = true;
      if (state.y < 0.35) {
        h.hit = true;
        stumble();
      }
    } else if (state.dist > h.x) {
      h.passed = true;
    }
  });

  updateParticles(dt);
  updateHud();

  if (state.dist >= c.distance) finishRace();
}

function loop(ts) {
  if (state.status !== 'running') return;
  if (!state.lastTs) state.lastTs = ts;
  const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
  state.lastTs = ts;
  update(dt);
  draw();
  if (state.status === 'running') state.raf = requestAnimationFrame(loop);
}

/* ---------------- Drawing ---------------- */
function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, 210);
  sky.addColorStop(0, '#a6d9f7');
  sky.addColorStop(0.7, '#d5eefb');
  sky.addColorStop(1, '#eef8ff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 210);

  ctx.fillStyle = '#ffe08a';
  ctx.beginPath();
  ctx.arc(760, 66, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  [[130, 62, 26], [196, 46, 20], [600, 78, 22], [520, 44, 16]].forEach(([x, y, r]) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.arc(x + r * 0.9, y + 4, r * 0.72, 0, Math.PI * 2);
    ctx.arc(x - r * 0.9, y + 6, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawStands() {
  ctx.fillStyle = '#b7c9de';
  ctx.fillRect(0, 150, W, 60);
  ctx.fillStyle = '#9db3cb';
  ctx.fillRect(0, 150, W, 10);

  const colors = ['#ff9c6e', '#ffd774', '#8fd3ff', '#c7b3ff', '#86e8c0', '#ffa8dc'];
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 60; i++) {
      const x = 8 + i * 15 + (row % 2) * 6;
      const y = 163 + row * 15 + Math.sin(i * 1.7 + row) * 2;
      ctx.fillStyle = colors[(i + row) % colors.length];
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = '#cfe3f2';
  ctx.fillRect(0, 206, W, 8);
}

function drawTrack() {
  const track = ctx.createLinearGradient(0, 214, 0, H);
  track.addColorStop(0, '#ec9a5e');
  track.addColorStop(1, '#d9773f');
  ctx.fillStyle = track;
  ctx.fillRect(0, 214, W, H - 214);

  [252, 292, GROUND_Y, 372].forEach((y) => {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  });

  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, 214, W, 6);
}

function screenXFor(metres) {
  return RUNNER_X + (metres - state.dist) * PX_PER_M;
}

function drawFinish() {
  const fx = screenXFor(cfg().distance);
  if (fx < -40 || fx > W + 40) return;
  const size = 14;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#2f3b4c' : '#ffffff';
      ctx.fillRect(fx + col * size, 214 + row * size, size, size);
    }
  }
  ctx.fillStyle = '#2f3b4c';
  ctx.fillRect(fx - 4, 208, 4, H - 208);
}

function drawHurdles() {
  state.hurdles.forEach((h) => {
    const x = screenXFor(h.x);
    if (x < -60 || x > W + 60) return;
    const top = GROUND_Y - 58;
    ctx.fillStyle = h.hit ? '#c9c2bb' : '#f7f3ec';
    ctx.fillRect(x - 3, top, 6, 58);
    ctx.fillRect(x + 45, top, 6, 58);

    ctx.fillStyle = '#e2574c';
    ctx.fillRect(x - 8, top, 64, 11);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) ctx.fillRect(x - 8 + i * 16 + 8, top, 8, 11);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(x - 8, top + 11, 64, 3);

    ctx.fillStyle = '#8a5a3b';
    ctx.fillRect(x - 8, GROUND_Y - 4, 64, 5);
  });
}

function drawRunner() {
  const bob = state.status === 'running' ? Math.sin(state.stride * 2.2) * 3 : 0;
  const ground = GROUND_Y + bob;
  const jumpPx = state.y * 78;
  const baseY = ground - jumpPx;
  const swing = Math.sin(state.stride * 2.6);

  ctx.fillStyle = 'rgba(51, 80, 94, 0.22)';
  ctx.beginPath();
  ctx.ellipse(RUNNER_X, GROUND_Y + 8, 30 - jumpPx * 0.12, 8 - jumpPx * 0.04, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.strokeStyle = '#2f3b4c';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  const legLift = jumpPx > 4 ? 16 : swing * 15;
  ctx.beginPath();
  ctx.moveTo(RUNNER_X - 6, baseY - 26);
  ctx.lineTo(RUNNER_X - 10 - legLift, baseY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(RUNNER_X + 6, baseY - 26);
  ctx.lineTo(RUNNER_X + 10 + legLift, baseY - (jumpPx > 4 ? 4 : 0));
  ctx.stroke();

  // Shorts + body
  ctx.fillStyle = '#3b6fd4';
  ctx.fillRect(RUNNER_X - 13, baseY - 46, 26, 22);
  ctx.fillStyle = '#ff8f6b';
  ctx.beginPath();
  ctx.roundRect(RUNNER_X - 14, baseY - 76, 28, 34, 8);
  ctx.fill();

  // Arms
  ctx.strokeStyle = '#f2b28e';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(RUNNER_X - 12, baseY - 68);
  ctx.lineTo(RUNNER_X - 26 - swing * 12, baseY - 50);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(RUNNER_X + 12, baseY - 68);
  ctx.lineTo(RUNNER_X + 26 + swing * 12, baseY - 52);
  ctx.stroke();

  // Head
  ctx.fillStyle = '#f2b28e';
  ctx.beginPath();
  ctx.arc(RUNNER_X, baseY - 90, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a3327';
  ctx.beginPath();
  ctx.arc(RUNNER_X, baseY - 95, 14, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  ctx.fillStyle = '#2f3b4c';
  ctx.beginPath();
  ctx.arc(RUNNER_X + 5, baseY - 90, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Cap
  ctx.fillStyle = '#2ecc9a';
  ctx.beginPath();
  ctx.arc(RUNNER_X, baseY - 99, 14, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(RUNNER_X, baseY - 100, 18, 4);
}

function drawParticles() {
  state.particles.forEach((p) => {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  });
  ctx.globalAlpha = 1;
}

function drawDistanceBadge() {
  ctx.fillStyle = 'rgba(47, 59, 76, 0.72)';
  ctx.beginPath();
  ctx.roundRect(20, 20, 210, 40, 20);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px "Baloo 2", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(Math.min(cfg().distance, Math.floor(state.dist)) + ' / ' + cfg().distance + ' m', 36, 41);
}

function draw() {
  if (!ctx) return;
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake * 18, (Math.random() - 0.5) * state.shake * 12);
  }
  drawSky();
  drawStands();
  drawTrack();
  drawHurdles();
  drawFinish();
  drawRunner();
  drawParticles();
  drawDistanceBadge();
  ctx.restore();
}

/* ---------------- Wiring ---------------- */
ctx = setupCanvas();

const startBtn = document.getElementById('start-btn');
if (startBtn) startBtn.addEventListener('click', () => startRace());

const stepLeft = document.getElementById('step-left');
if (stepLeft) stepLeft.addEventListener('pointerdown', (ev) => { ev.preventDefault(); pressStep('L'); });
const stepRight = document.getElementById('step-right');
if (stepRight) stepRight.addEventListener('pointerdown', (ev) => { ev.preventDefault(); pressStep('R'); });
const jumpBtn = document.getElementById('jump-btn');
if (jumpBtn) jumpBtn.addEventListener('pointerdown', (ev) => { ev.preventDefault(); jump(); });

window.addEventListener('keydown', (ev) => {
  const k = ev.key ? ev.key.toLowerCase() : '';
  if (k === 'arrowleft' || k === 'a') { ev.preventDefault(); if (!ev.repeat) pressStep('L'); }
  else if (k === 'arrowright' || k === 'd') { ev.preventDefault(); if (!ev.repeat) pressStep('R'); }
  else if (k === ' ' || k === 'arrowup' || k === 'w') { ev.preventDefault(); if (!ev.repeat) jump(); }
});

function init(difficulty) {
  cancelAnimationFrame(state.raf);
  state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
  state.status = 'idle';
  state.dist = 0;
  state.speed = 0;
  state.y = 0;
  state.vy = 0;
  state.time = 0;
  state.stumbles = 0;
  state.jumps = 0;
  state.lastSide = null;
  state.stride = 0;
  state.shake = 0;
  state.particles = [];
  state.hurdles = buildHurdles();
  state.best = readBest();
  hideModal();
  setHint('Press Start Race — then alternate STEP ◀ and STEP ▶ to sprint!', false);
  updateHud();
  if (ctx) draw();
}

initGameFrame({
  title: 'Hurdles',
  emoji: '🏇',
  difficulties: [
    { value: 'easy', label: 'Easy 60m' },
    { value: 'medium', label: 'Medium 80m' },
    { value: 'hard', label: 'Hard 100m' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.difficulty)
});

init('easy');
