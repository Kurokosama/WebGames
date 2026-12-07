'use strict';

/* Dino Runner — jump the cacti, duck the birds, run forever. */

const W = 760;
const H = 420;
const GROUND = H - 64;
const GRAVITY = 2400;
const JUMP_VY = -790;
const PLAYER_X = 84;
const PLAYER_W = 42;
const BEST_KEY = 'best-dino-runner';

const DIFFS = {
  easy:   { speed: 300, minGap: 360, maxGap: 560, birdAt: 260, ramp: 0.22, lives: 4 },
  medium: { speed: 360, minGap: 320, maxGap: 500, birdAt: 170, ramp: 0.32, lives: 3 },
  hard:   { speed: 430, minGap: 280, maxGap: 440, birdAt: 90,  ramp: 0.45, lives: 2 }
};

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const speedEl = document.getElementById('speed');
const livesEl = document.getElementById('lives');
const messageEl = document.getElementById('message');

let state = null;
let rafId = 0;
let lastTime = 0;

function init(diff) {
  const cfg = DIFFS[diff] || DIFFS.medium;
  const bestRaw = Number(localStorage.getItem(BEST_KEY));
  state = {
    diff,
    cfg,
    status: 'idle',
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : 0,
    distance: 0,
    score: 0,
    speed: cfg.speed,
    lives: cfg.lives,
    invulnUntil: 0,
    obstacles: [],
    clouds: [],
    particles: [],
    nextSpawnAt: 0,
    player: { y: 0, vy: 0, ducking: false },
    runPhase: 0,
    shake: 0,
    overTimer: 0
  };
  for (let i = 0; i < 5; i++) {
    state.clouds.push({ x: Math.random() * W, y: 40 + Math.random() * 120, s: 0.6 + Math.random() * 0.7, v: 8 + Math.random() * 14 });
  }
  updateHud();
  messageEl.textContent = 'Press Space or tap to start — hold ↓ to duck!';
  hideModal();
  cancelAnimationFrame(rafId);
  lastTime = 0;
  rafId = requestAnimationFrame(loop);
}

function updateHud() {
  if (!state) return;
  scoreEl.textContent = state.score;
  bestEl.textContent = state.best || '—';
  speedEl.textContent = (state.speed / state.cfg.speed).toFixed(1) + 'x';
  if (livesEl) livesEl.textContent = state.lives;
}

function startRun() {
  if (!state || state.status === 'running') return;
  if (state.status === 'over') return;
  state.status = 'running';
  state.distance = 0;
  state.score = 0;
  state.speed = state.cfg.speed;
  state.obstacles = [];
  state.particles = [];
  state.player = { y: 0, vy: 0, ducking: false };
  state.nextSpawnAt = 520;
  messageEl.textContent = 'Keep running!';
  updateHud();
}

function jump() {
  if (!state) return;
  if (state.status === 'idle') { startRun(); return; }
  if (state.status !== 'running') return;
  if (state.player.y <= 0.5 && !state.player.ducking) {
    state.player.vy = JUMP_VY;
    state.player.y = 0.1;
  }
}

function setDuck(on) {
  if (!state || state.status !== 'running') return;
  state.player.ducking = on;
}

function playerHeight() {
  return state.player.ducking ? 26 : 46;
}

function spawnObstacle() {
  const cfg = state.cfg;
  const canBird = state.score >= cfg.birdAt;
  if (canBird && Math.random() < 0.28) {
    const high = Math.random() < 0.6;
    state.obstacles.push({
      type: 'bird', x: W + 40, y: high ? GROUND - 66 : GROUND - 36,
      w: 46, h: 30, wing: Math.random() * Math.PI * 2
    });
  } else {
    const count = 1 + Math.floor(Math.random() * 3);
    const tall = Math.random() < 0.4 ? 1.25 : 1;
    const cw = 22 * tall;
    for (let i = 0; i < count; i++) {
      state.obstacles.push({ type: 'cactus', x: W + 40 + i * (cw + 8), y: GROUND, w: cw, h: 54 * tall, variant: i % 3 });
    }
  }
}

function collide() {
  if (performance.now() < state.invulnUntil) return false;
  const p = state.player;
  const ph = playerHeight();
  const px = PLAYER_X;
  const py = GROUND - ph - p.y;
  return state.obstacles.some((o) => {
    const ox = o.x;
    const oy = o.type === 'bird' ? o.y : o.y - o.h;
    const pad = 5;
    return px + PLAYER_W - pad > ox && px + pad < ox + o.w &&
      py + ph - pad > oy && py + pad < oy + o.h;
  });
}

function update(dt) {
  if (!state || state.status !== 'running') {
    if (state) {
      state.runPhase += dt * 3;
      state.clouds.forEach((c) => { c.x -= c.v * dt; if (c.x < -80) { c.x = W + 60; c.y = 40 + Math.random() * 120; } });
    }
    return;
  }
  const p = state.player;

  if (p.y > 0 || p.vy !== 0) {
    p.vy += GRAVITY * (p.ducking && p.vy < 0 ? 1.9 : 1) * dt;
    p.y -= p.vy * dt;
    if (p.y <= 0) { p.y = 0; p.vy = 0; }
  }

  state.distance += state.speed * dt;
  state.score = Math.floor(state.distance / 18);
  state.speed = state.cfg.speed + Math.min(220, state.score * state.cfg.ramp);
  state.runPhase += dt * (8 + state.speed / 120);

  state.clouds.forEach((c) => {
    c.x -= (c.v + state.speed * 0.06) * dt;
    if (c.x < -80) { c.x = W + 60; c.y = 40 + Math.random() * 130; c.s = 0.6 + Math.random() * 0.7; }
  });

  state.obstacles.forEach((o) => { o.x -= state.speed * dt; });
  state.obstacles = state.obstacles.filter((o) => o.x + o.w > -30);
  state.particles.forEach((part) => { part.x += part.vx * dt; part.y += part.vy * dt; part.vy += 900 * dt; part.life -= dt * 1.6; });
  state.particles = state.particles.filter((part) => part.life > 0);

  if (state.distance >= state.nextSpawnAt) {
    spawnObstacle();
    const gapScale = 1 + Math.min(0.55, state.score / 2600);
    state.nextSpawnAt = state.distance + randInt(state.cfg.minGap, state.cfg.maxGap) * gapScale;
  }

  if (collide()) crash();
  updateHud();
}

function crash() {
  if (performance.now() < state.invulnUntil) return;
  if (state.lives > 1) {
    state.lives -= 1;
    state.shake = 10;
    state.invulnUntil = performance.now() + 1400;
    state.obstacles = state.obstacles.filter((o) => o.x > PLAYER_X + 240);
    for (let i = 0; i < 14; i++) {
      state.particles.push({
        x: PLAYER_X + PLAYER_W / 2, y: GROUND - 30,
        vx: (Math.random() - 0.5) * 320, vy: -Math.random() * 380 - 40,
        life: 1, size: 3 + Math.random() * 4, color: i % 3 ? '#8b6b4f' : '#ffb3b3'
      });
    }
    messageEl.textContent = '❤️ Ouch! ' + state.lives + ' heart' + (state.lives === 1 ? '' : 's') + ' left — keep running!';
    updateHud();
    return;
  }
  state.lives = 0;
  state.status = 'over';
  state.shake = 12;
  for (let i = 0; i < 22; i++) {
    state.particles.push({
      x: PLAYER_X + PLAYER_W / 2, y: GROUND - 30,
      vx: (Math.random() - 0.5) * 380, vy: -Math.random() * 420 - 60,
      life: 1, size: 3 + Math.random() * 5, color: i % 3 ? '#8b6b4f' : '#e2c9a0'
    });
  }
  const score = state.score;
  if (score > state.best) {
    state.best = score;
    localStorage.setItem(BEST_KEY, String(score));
  }
  messageEl.textContent = 'Ouch! Watch out for the cactus and birds.';
  updateHud();
  state.overTimer = setTimeout(() => {
    if (!state || state.status !== 'over') return;
    showModal('🦖 Ouch!', `You ran ${score} metres. Best: ${state.best || score}.`, 'Try Again', () => init(state.diff));
  }, 650);
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
  sky.addColorStop(0, '#a9e2ff');
  sky.addColorStop(0.62, '#dff3ff');
  sky.addColorStop(1, '#fff7e8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(255, 214, 120, 0.85)';
  ctx.beginPath();
  ctx.arc(W - 110, 82, 38, 0, Math.PI * 2);
  ctx.fill();

  (state ? state.clouds : []).forEach((c) => {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    const s = c.s;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 16 * s, 0, Math.PI * 2);
    ctx.arc(c.x + 18 * s, c.y - 6 * s, 20 * s, 0, Math.PI * 2);
    ctx.arc(c.x + 40 * s, c.y, 15 * s, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#bfe3d0';
  for (let i = 0; i < 5; i++) {
    const bx = ((i * 210 - (state ? state.distance * 0.06 : 0)) % (W + 300) + W + 300) % (W + 300) - 150;
    ctx.beginPath();
    ctx.moveTo(bx - 110, GROUND);
    ctx.quadraticCurveTo(bx, GROUND - 150, bx + 110, GROUND);
    ctx.fill();
  }
  ctx.fillStyle = '#d6c8a8';
  ctx.fillRect(0, GROUND - 16, W, 16);
  ctx.fillStyle = '#f4e9cf';
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.strokeStyle = 'rgba(160, 132, 92, 0.35)';
  ctx.lineWidth = 3;
  const off = state ? (state.distance % 90) : 0;
  for (let x = -90; x < W + 90; x += 90) {
    ctx.beginPath();
    ctx.moveTo(x - off, GROUND + 20);
    ctx.lineTo(x - off + 34, GROUND + 20);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - off + 12, GROUND + 35);
    ctx.lineTo(x - off + 30, GROUND + 35);
    ctx.stroke();
  }
}

function drawDino() {
  const p = state ? state.player : { y: 0, ducking: false };
  const ducking = p.ducking;
  const bob = state && state.status === 'idle' ? Math.sin(state.runPhase) * 2 : 0;
  const x = PLAYER_X;
  const baseY = GROUND - (ducking ? 26 : 46) - p.y + bob;
  const green = '#69c076';
  const dark = '#3f8f4f';

  ctx.save();
  ctx.translate(x, baseY);
  if (state && state.invulnUntil && performance.now() < state.invulnUntil) ctx.globalAlpha = 0.45;
  if (state && state.status === 'over') ctx.rotate(0.12);

  ctx.fillStyle = green;
  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  if (ducking) {
    roundRect(0, 6, 48, 20, 9);
    ctx.fill(); ctx.stroke();
    roundRect(30, 0, 26, 18, 7);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(49, 7, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#26323a';
    ctx.beginPath(); ctx.arc(50, 7, 2, 0, Math.PI * 2); ctx.fill();
  } else {
    roundRect(2, 14, 34, 30, 12);
    ctx.fill(); ctx.stroke();
    roundRect(22, 0, 24, 22, 9);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2, 20);
    ctx.lineTo(-12, 12);
    ctx.lineTo(-10, 26);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(36, 8, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#26323a';
    ctx.beginPath(); ctx.arc(37, 8, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark;
    ctx.fillRect(35, 18, 11, 3);
    const run = state && state.status === 'running' ? Math.sin(state.runPhase) : 0;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(14, 43);
    ctx.lineTo(14 + run * 6, 52);
    ctx.moveTo(26, 43);
    ctx.lineTo(26 - run * 6, 52);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCactus(o) {
  const x = o.x;
  const y = GROUND - o.h;
  ctx.fillStyle = '#3f8f4f';
  ctx.strokeStyle = '#2f6d3e';
  ctx.lineWidth = 2.5;
  roundRect(x + o.w * 0.3, y, o.w * 0.4, o.h, o.w * 0.2);
  ctx.fill(); ctx.stroke();
  roundRect(x, y + o.h * 0.34, o.w * 0.34, o.h * 0.3, o.w * 0.16);
  ctx.fill(); ctx.stroke();
  roundRect(x + o.w * 0.66, y + o.h * 0.2, o.w * 0.34, o.h * 0.26, o.w * 0.16);
  ctx.fill(); ctx.stroke();
  if (o.variant === 2) {
    ctx.fillStyle = '#ff8fa3';
    ctx.beginPath(); ctx.arc(x + o.w / 2, y + 5, 4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBird(o) {
  const flap = Math.sin((state ? state.distance : 0) / 60 + o.wing) * 0.7;
  ctx.save();
  ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
  ctx.fillStyle = '#5a6f86';
  ctx.strokeStyle = '#3d4d60';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-10, -2);
  ctx.lineTo(-22, -8 - flap * 10);
  ctx.lineTo(-6, -8);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(8, -2);
  ctx.lineTo(20, -10 - flap * 8);
  ctx.lineTo(18, 2);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(12, -2, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ef9f3f';
  ctx.beginPath();
  ctx.moveTo(17, 0); ctx.lineTo(25, 3); ctx.lineTo(17, 5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function draw() {
  ctx.save();
  if (state && state.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawBackground();
  if (state) {
    state.obstacles.forEach((o) => (o.type === 'bird' ? drawBird(o) : drawCactus(o)));
    state.particles.forEach((part) => {
      ctx.globalAlpha = Math.max(0, part.life);
      ctx.fillStyle = part.color || '#8b6b4f';
      ctx.fillRect(part.x, part.y, part.size, part.size);
    });
    ctx.globalAlpha = 1;
  }
  drawDino();

  if (state && state.status === 'idle') {
    ctx.fillStyle = 'rgba(51, 80, 94, 0.82)';
    ctx.font = '700 24px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Press Space or tap to run!', W / 2, 96);
    ctx.font = '600 15px "Baloo 2", sans-serif';
    ctx.fillStyle = 'rgba(51, 80, 94, 0.55)';
    ctx.fillText('Hold ↓ (or the bottom of the screen) to duck', W / 2, 124);
  }
  if (state && state.status === 'over') {
    ctx.fillStyle = 'rgba(51, 80, 94, 0.18)';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function loop(now) {
  if (!state) return;
  const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
  lastTime = now;
  update(dt);
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 40);
  draw();
  rafId = requestAnimationFrame(loop);
}

/* Input */
window.addEventListener('keydown', (event) => {
  if (event.code === 'Space' || event.code === 'ArrowUp') {
    event.preventDefault();
    if (state && state.status === 'over') return;
    jump();
  } else if (event.code === 'ArrowDown') {
    event.preventDefault();
    setDuck(true);
  }
});
window.addEventListener('keyup', (event) => {
  if (event.code === 'ArrowDown') setDuck(false);
});

let pointerDuck = false;
canvas.addEventListener('pointerdown', (event) => {
  if (!state) return;
  const rect = canvas.getBoundingClientRect();
  const y = (event.clientY - rect.top) / rect.height;
  if (state.status === 'idle') { startRun(); return; }
  if (state.status !== 'running') return;
  if (y > 0.72) { pointerDuck = true; setDuck(true); }
  else jump();
});
canvas.addEventListener('pointerup', () => { if (pointerDuck) { pointerDuck = false; setDuck(false); } });
canvas.addEventListener('pointercancel', () => { pointerDuck = false; setDuck(false); });
canvas.addEventListener('pointerleave', () => { if (pointerDuck) { pointerDuck = false; setDuck(false); } });

initGameFrame({
  title: 'Dino Runner',
  emoji: '🦖',
  difficulties: [
    { value: 'easy', label: 'Easy · relaxed' },
    { value: 'medium', label: 'Medium · classic' },
    { value: 'hard', label: 'Hard · speedy' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.diff)
});
init('easy');
