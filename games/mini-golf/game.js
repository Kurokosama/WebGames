'use strict';

/* Mini Golf — nine handcrafted holes, simple physics, aim-and-click putting. */

const W = 760;
const H = 520;
const R = 7.5;
const FIELD = { left: 26, right: W - 26, top: 26, bottom: H - 26 };
const BEST_KEY = 'best-mini-golf';

const HOLES = [
  { tee: { x: 110, y: 260 }, hole: { x: 640, y: 260 }, par: 2, walls: [], sand: [] },
  { tee: { x: 90, y: 90 }, hole: { x: 670, y: 430 }, par: 3,
    walls: [{ x: 300, y: 100, w: 26, h: 300 }], sand: [{ x: 520, y: 160, r: 54 }] },
  { tee: { x: 380, y: 460 }, hole: { x: 380, y: 80 }, par: 2,
    walls: [{ x: 160, y: 250, w: 200, h: 26 }, { x: 400, y: 250, w: 200, h: 26 }], sand: [] },
  { tee: { x: 90, y: 430 }, hole: { x: 670, y: 90 }, par: 3,
    walls: [{ x: 240, y: 180, w: 26, h: 300 }], sand: [{ x: 430, y: 210, r: 58 }] },
  { tee: { x: 380, y: 460 }, hole: { x: 380, y: 80 }, par: 3,
    walls: [
      { x: 180, y: 330, w: 140, h: 26 }, { x: 440, y: 330, w: 140, h: 26 },
      { x: 180, y: 170, w: 140, h: 26 }, { x: 440, y: 170, w: 140, h: 26 }
    ], sand: [{ x: 380, y: 250, r: 40 }] },
  { tee: { x: 90, y: 260 }, hole: { x: 670, y: 260 }, par: 3,
    walls: [{ x: 330, y: 150, w: 100, h: 220 }], sand: [{ x: 540, y: 400, r: 50 }, { x: 200, y: 120, r: 40 }] },
  { tee: { x: 100, y: 100 }, hole: { x: 660, y: 420 }, par: 3,
    walls: [{ x: 200, y: 80, w: 26, h: 260 }, { x: 420, y: 180, w: 26, h: 240 }],
    sand: [{ x: 330, y: 400, r: 56 }] },
  { tee: { x: 380, y: 460 }, hole: { x: 100, y: 80 }, par: 3,
    walls: [{ x: 180, y: 120, w: 400, h: 26 }, { x: 380, y: 146, w: 26, h: 200 }],
    sand: [{ x: 620, y: 380, r: 46 }] },
  { tee: { x: 100, y: 440 }, hole: { x: 660, y: 80 }, par: 4,
    walls: [{ x: 250, y: 60, w: 26, h: 300 }, { x: 450, y: 160, w: 26, h: 300 }],
    sand: [{ x: 350, y: 430, r: 52 }, { x: 570, y: 250, r: 44 }] }
];

let state = null;
let ctx = null;
let rafId = 0;
let lastTime = 0;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function setupCanvas() {
  const canvas = $('#canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* ---------- physics ---------- */

function inSand(x, y) {
  const hole = HOLES[state.holeIndex];
  return hole.sand.some((s) => Math.hypot(x - s.x, y - s.y) < s.r);
}

function resolveWalls() {
  const ball = state.ball;
  const walls = HOLES[state.holeIndex].walls;
  const colliders = walls.concat([
    { x: FIELD.left - 40, y: FIELD.top - 40, w: 40, h: FIELD.bottom - FIELD.top + 80 },
    { x: FIELD.right, y: FIELD.top - 40, w: 40, h: FIELD.bottom - FIELD.top + 80 },
    { x: FIELD.left - 40, y: FIELD.top - 40, w: FIELD.right - FIELD.left + 80, h: 40 },
    { x: FIELD.left - 40, y: FIELD.bottom, w: FIELD.right - FIELD.left + 80, h: 40 }
  ]);
  for (const wall of colliders) {
    const cx = clamp(ball.x, wall.x, wall.x + wall.w);
    const cy = clamp(ball.y, wall.y, wall.y + wall.h);
    let dx = ball.x - cx;
    let dy = ball.y - cy;
    let dist = Math.hypot(dx, dy);
    if (dist === 0) {
      const left = Math.abs(ball.x - wall.x);
      const right = Math.abs(wall.x + wall.w - ball.x);
      const top = Math.abs(ball.y - wall.y);
      const bottom = Math.abs(wall.y + wall.h - ball.y);
      const min = Math.min(left, right, top, bottom);
      if (min === left) { dx = -1; dy = 0; dist = 1; }
      else if (min === right) { dx = 1; dy = 0; dist = 1; }
      else if (min === top) { dx = 0; dy = -1; dist = 1; }
      else { dx = 0; dy = 1; dist = 1; }
    }
    if (dist < R) {
      const nx = dx / dist;
      const ny = dy / dist;
      const push = R - dist;
      ball.x += nx * push;
      ball.y += ny * push;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= 2 * vn * nx * 0.82;
        ball.vy -= 2 * vn * ny * 0.82;
      }
    }
  }
}

function stepBall(dt) {
  const ball = state.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 6) {
    ball.vx = 0;
    ball.vy = 0;
    state.moving = false;
    return;
  }
  const sand = inSand(ball.x, ball.y);
  const drag = Math.pow(sand ? 0.955 : 0.986, dt * 60);
  ball.vx *= drag;
  ball.vy *= drag;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  resolveWalls();

  const hole = HOLES[state.holeIndex].hole;
  const dist = Math.hypot(ball.x - hole.x, ball.y - hole.y);
  if (dist < 13 && Math.hypot(ball.vx, ball.vy) < 1000) {
    sinkBall();
  }
}

function sinkBall() {
  state.phase = 'sunk';
  state.sinkT = 0;
  state.moving = false;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.scores[state.holeIndex] = state.strokes;
  updateStats();
  const hole = HOLES[state.holeIndex];
  const label = state.strokes === 1 ? '⛳ HOLE IN ONE!' :
    state.strokes <= hole.par ? '⭐ Under par!' : state.strokes === hole.par + 1 ? 'Nice putt!' : 'In the cup!';
  banner(label);
  if (state.strokes === 1) burstParticles(hole.hole.x, hole.hole.y, ['#ffd166', '#7ef0b8', '#ff8fab', '#9bbef0'], 60);
  setTimeout(() => {
    if (!state || state.phase !== 'sunk') return;
    if (state.holeIndex >= HOLES.length - 1) finishCourse();
    else nextHole();
  }, 1050);
}

function shoot(dirX, dirY, power) {
  if (!state || state.phase !== 'aim') return;
  const len = Math.hypot(dirX, dirY) || 1;
  const speed = 220 + power * 1100;
  state.ball.vx = (dirX / len) * speed;
  state.ball.vy = (dirY / len) * speed;
  state.strokes++;
  state.moving = true;
  state.phase = 'rolling';
  state.trail = [];
  updateStats();
  banner('Rolling…');
}

/* ---------- particles ---------- */

function burstParticles(x, y, colors, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 240;
    state.particles.push({
      x, y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 70,
      life: 0.8 + Math.random() * 0.7,
      color: colors[randInt(0, colors.length - 1)],
      size: 3 + Math.random() * 5
    });
  }
}

/* ---------- drawing ---------- */

function drawCourse() {
  const grad = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 460);
  grad.addColorStop(0, '#8fd6a4');
  grad.addColorStop(1, '#4fae74');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 190; i++) {
    const x = (i * 83 + 47) % W;
    const y = (i * 137 + 71) % H;
    ctx.fillStyle = i % 2 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(31, 104, 62, 0.07)';
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top);
  ctx.strokeStyle = 'rgba(31, 104, 62, 0.22)';
  ctx.lineWidth = 9;
  ctx.strokeRect(FIELD.left - 4, FIELD.top - 4, FIELD.right - FIELD.left + 8, FIELD.bottom - FIELD.top + 8);

  for (const s of HOLES[state.holeIndex].sand) {
    ctx.fillStyle = '#f2dfa8';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(199, 168, 100, 0.35)';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(i * 2.4) * s.r * 0.5, s.y + Math.sin(i * 2.4) * s.r * 0.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawWalls() {
  for (const wall of HOLES[state.holeIndex].walls) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(wall.x + 4, wall.y + 6, wall.w, wall.h, 9);
    else ctx.rect(wall.x + 4, wall.y + 6, wall.w, wall.h);
    ctx.fill();

    ctx.fillStyle = '#b5763f';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 9);
    else ctx.rect(wall.x, wall.y, wall.w, wall.h);
    ctx.fill();

    ctx.fillStyle = '#d79a5c';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(wall.x + 3, wall.y + 3, wall.w - 6, wall.h - 6, 7);
    else ctx.rect(wall.x + 3, wall.y + 3, wall.w - 6, wall.h - 6);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    const horizontal = wall.w > wall.h;
    if (horizontal) {
      ctx.beginPath();
      ctx.moveTo(wall.x + 8, wall.y + 7);
      ctx.lineTo(wall.x + wall.w - 8, wall.y + 7);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(wall.x + 7, wall.y + 8);
      ctx.lineTo(wall.x + 7, wall.y + wall.h - 8);
      ctx.stroke();
    }
  }
}

function drawHole() {
  const hole = HOLES[state.holeIndex].hole;
  const t = performance.now() / 1000;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(hole.x, hole.y + 5, 18, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  const cup = ctx.createRadialGradient(hole.x, hole.y - 2, 2, hole.x, hole.y, 13);
  cup.addColorStop(0, '#183a27');
  cup.addColorStop(1, '#0c2417');
  ctx.fillStyle = cup;
  ctx.beginPath();
  ctx.arc(hole.x, hole.y, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(hole.x, hole.y, 13, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#f7f3ea';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hole.x, hole.y - 10);
  ctx.lineTo(hole.x, hole.y - 58);
  ctx.stroke();

  const wave = Math.sin(t * 5) * 4;
  ctx.fillStyle = '#ff6b6b';
  ctx.beginPath();
  ctx.moveTo(hole.x + 1, hole.y - 58);
  ctx.lineTo(hole.x + 34 + wave, hole.y - 49);
  ctx.lineTo(hole.x + 1, hole.y - 40);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f7f3ea';
  ctx.beginPath();
  ctx.arc(hole.x, hole.y - 58, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawBall() {
  const ball = state.ball;
  if (state.phase === 'sunk') {
    const k = Math.max(0, 1 - state.sinkT * 2.4);
    ctx.save();
    ctx.globalAlpha = k;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, Math.max(1, R * k), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 2, ball.y + 4, R, R * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createRadialGradient(ball.x - 2, ball.y - 3, 1, ball.x, ball.y, R + 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#d6e2e6');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (state.moving && state.trail) {
    state.trail.forEach((p, i) => {
      ctx.globalAlpha = (i / state.trail.length) * 0.25;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, R * 0.8, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
}

function drawAim() {
  if (state.phase !== 'aim' || !state.aim.active) return;
  const ball = state.ball;
  const dx = state.aim.x - ball.x;
  const dy = state.aim.y - ball.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const power = clamp(dist / 280, 0.08, 1);
  const length = 60 + power * 200;

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 3;
  ctx.setLineDash([2, 9]);
  ctx.beginPath();
  ctx.moveTo(ball.x + nx * (R + 6), ball.y + ny * (R + 6));
  ctx.lineTo(ball.x + nx * length, ball.y + ny * length);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = power > 0.8 ? '#ff6b6b' : '#ffd166';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, R + 8, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(ball.x, ball.y, R + 13, 0, Math.PI * 2 * power);
  ctx.strokeStyle = power > 0.8 ? '#ff6b6b' : '#7ef0b8';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

function drawParticles() {
  state.particles.forEach((p) => {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  });
  ctx.globalAlpha = 1;
}

function draw() {
  drawCourse();
  drawWalls();
  drawHole();
  drawParticles();
  drawBall();
  drawAim();
}

/* ---------- loop ---------- */

function loop(now) {
  const dt = Math.min(0.033, (now - lastTime) / 1000 || 0.016);
  lastTime = now;
  if (state.phase === 'rolling') {
    stepBall(dt);
    state.trail.push({ x: state.ball.x, y: state.ball.y });
    if (state.trail.length > 10) state.trail.shift();
    if (!state.moving) {
      state.phase = 'aim';
      banner('Nice shot — aim and click to putt again!');
    }
  }
  if (state.phase === 'sunk') state.sinkT += dt;
  state.particles.forEach((p) => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
    p.life -= dt;
  });
  state.particles = state.particles.filter((p) => p.life > 0);
  draw();
  rafId = requestAnimationFrame(loop);
}

/* ---------- flow ---------- */

function banner(text) {
  $('#banner').textContent = text;
}

function updateStats() {
  const hole = HOLES[state.holeIndex];
  $('#hole').textContent = (state.holeIndex + 1) + ' / ' + HOLES.length;
  $('#par').textContent = String(hole.par);
  $('#strokes').textContent = String(state.strokes);
  const done = state.scores.filter((s) => typeof s === 'number').reduce((a, b) => a + b, 0);
  const current = state.phase === 'sunk' ? 0 : state.strokes;
  $('#total').textContent = String(done + current);
  $('#best').textContent = state.best === null ? '—' : String(state.best);
}

function loadHole(index) {
  const hole = HOLES[index];
  state.holeIndex = index;
  state.strokes = 0;
  state.phase = 'aim';
  state.sinkT = 0;
  state.moving = false;
  state.trail = [];
  state.particles = [];
  state.ball = { x: hole.tee.x, y: hole.tee.y, vx: 0, vy: 0 };
  state.aim = { x: hole.tee.x, y: hole.tee.y, active: false };
  updateStats();
  banner('Hole ' + (index + 1) + ' · par ' + hole.par + ' — aim and click to putt!');
}

function nextHole() {
  loadHole(state.holeIndex + 1);
}

function finishCourse() {
  const total = state.scores.reduce((a, b) => a + b, 0);
  const par = HOLES.reduce((a, h) => a + h.par, 0);
  const diff = total - par;
  if (state.best === null || total < state.best) {
    state.best = total;
    localStorage.setItem(BEST_KEY, String(total));
  }
  state.phase = 'done';
  updateStats();
  const verdict = diff <= -3 ? '🏆 Amazing! Way under par!' :
    diff < 0 ? '🌟 Under par — brilliant round!' :
    diff === 0 ? '👏 Right on par — great golf!' :
    diff <= 4 ? '😊 Solid round — nearly par!' : '🙂 A fun round — the course was tricky!';
  showModal('🏌️ Round complete!', verdict + ' You took ' + total + ' strokes (par ' + par + ', ' + (diff >= 0 ? '+' : '') + diff + '). Best round: ' + state.best + '.', 'Play Again', () => init(state.diff));
}

/* ---------- input ---------- */

function pointerPosition(ev) {
  const canvas = $('#canvas');
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * W,
    y: ((ev.clientY - rect.top) / rect.height) * H
  };
}

function onMove(ev) {
  if (!state || state.phase !== 'aim') return;
  const p = pointerPosition(ev);
  state.aim.x = p.x;
  state.aim.y = p.y;
  state.aim.active = true;
}

function onClick(ev) {
  if (!state || state.phase !== 'aim') return;
  const p = pointerPosition(ev);
  const dx = p.x - state.ball.x;
  const dy = p.y - state.ball.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 10) return;
  shoot(dx, dy, clamp(dist / 280, 0.12, 1));
  state.aim.active = false;
}

function init(diff) {
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  cancelAnimationFrame(rafId);
  state = {
    diff: diff || 'easy',
    holeIndex: 0,
    strokes: 0,
    scores: [],
    particles: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0 },
    aim: { x: 0, y: 0, active: false },
    phase: 'aim',
    moving: false,
    sinkT: 0,
    trail: [],
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null
  };
  setupCanvas();
  hideModal();
  loadHole(0);
  lastTime = performance.now();
  rafId = requestAnimationFrame(loop);
}

initGameFrame({
  title: 'Mini Golf',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) init(state.diff); }
});

$('#canvas').addEventListener('pointermove', onMove);
$('#canvas').addEventListener('pointerdown', onClick);

init('easy');
