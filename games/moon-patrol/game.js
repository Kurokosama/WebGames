'use strict';

/* Moon Patrol — roll across the moon, jump craters and blast whatever rolls back. */

const W = 700;
const H = 480;
const GROUND_Y = 404;
const BUGGY_X = 148;
const BEST_KEY = 'best-moon-patrol';

const DIFFS = {
  easy:   { speed: 158, gravity: 1150, jumpV: -520, spawnEvery: 1.45, levelMeters: 1400 },
  medium: { speed: 190, gravity: 1250, jumpV: -545, spawnEvery: 1.16, levelMeters: 1100 },
  hard:   { speed: 226, gravity: 1350, jumpV: -565, spawnEvery: 0.92, levelMeters: 850 }
};

let state = null;
let canvas = null;
let ctx = null;
let raf = 0;
let stars = [];
let padHeld = { jump: false, fire: false };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function meters() { return Math.floor(state.distance / 10); }

function readBest() {
  try { const raw = localStorage.getItem(BEST_KEY); return raw ? Number(raw) || 0 : 0; } catch (e) { return 0; }
}
function saveBest(val) {
  try { localStorage.setItem(BEST_KEY, String(val)); } catch (e) { /* ignore */ }
}

function setMessage(text, life) {
  state.message = text || '';
  state.messageT = life === undefined ? 1.4 : life;
  const el = document.getElementById('message');
  if (el) el.textContent = state.message;
}

function updateStats() {
  const scoreEl = document.getElementById('score');
  const livesEl = document.getElementById('lives');
  const levelEl = document.getElementById('level');
  const bestEl = document.getElementById('best');
  if (scoreEl) scoreEl.textContent = meters() + ' m';
  if (livesEl) livesEl.textContent = '❤️'.repeat(Math.max(0, state.lives)) || '—';
  if (levelEl) levelEl.textContent = String(state.level);
  if (bestEl) bestEl.textContent = state.best ? state.best + ' m' : '—';
}

function makeStars() {
  stars = [];
  for (let i = 0; i < 70; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * 260, r: Math.random() * 1.6 + 0.4, p: Math.random() * Math.PI * 2, depth: 0.2 + Math.random() * 0.6 });
  }
}

function init(diff) {
  state = {
    diff: diff || 'medium',
    cfg: DIFFS[diff] || DIFFS.medium,
    status: 'playing',
    distance: 0,
    lives: 3,
    level: 1,
    best: readBest(),
    speed: (DIFFS[diff] || DIFFS.medium).speed,
    buggy: { y: GROUND_Y, vy: 0, onGround: true, bob: 0 },
    obstacles: [],
    bullets: [],
    particles: [],
    spawnTimer: 1.2,
    ufoTimer: 4.5,
    shootCooldown: 0,
    invuln: 0,
    flash: '',
    flashT: 0,
    message: 'Hold on to your moon buggy!',
    messageT: 1.8,
    keys: { jump: false, fire: false },
    t: 0,
    opacity: 1
  };
  canvas = document.getElementById('canvas');
  if (canvas) { canvas.width = W; canvas.height = H; ctx = canvas.getContext('2d'); }
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
  updateStats();
  draw();
  raf = requestAnimationFrame(loop);
}

function jump() {
  if (!state || state.status !== 'playing' || !state.buggy.onGround) return;
  state.buggy.vy = state.cfg.jumpV;
  state.buggy.onGround = false;
  for (let i = 0; i < 8; i++) puff(BUGGY_X + 6, GROUND_Y, '#c9d8e4', 1);
}

function fire() {
  if (!state || state.status !== 'playing' || state.shootCooldown > 0) return;
  state.shootCooldown = 0.26;
  state.bullets.push({ x: BUGGY_X + 64, y: state.buggy.y - 12, vx: 620 });
  puff(BUGGY_X + 66, state.buggy.y + 8, '#ffd166', 3);
}

function spawnObstacle() {
  const roll = Math.random();
  if (roll < 0.42) {
    const w = 30 + Math.random() * 20;
    state.obstacles.push({ type: 'rock', x: W + 60, w: w, h: 26 + w * 0.35, hit: false });
  } else if (roll < 0.86) {
    const w = 62 + Math.random() * 46;
    state.obstacles.push({ type: 'crater', x: W + 60, w: w, hit: false });
  } else {
    state.obstacles.push({ type: 'rock', x: W + 60, w: 44, h: 40, hit: false });
  }
}

function spawnUfo() {
  state.obstacles.push({ type: 'ufo', x: W + 70, w: 46, h: 24, baseY: 200 + Math.random() * 70, phase: Math.random() * Math.PI * 2, hit: false });
}

function puff(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
    const sp = 40 + Math.random() * 120;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.3 + Math.random() * 0.4, max: 0.7, color: color, r: 1.6 + Math.random() * 2.6 });
  }
}

function crash() {
  if (state.invuln > 0 || state.status !== 'playing') return;
  state.lives -= 1;
  state.invuln = 2.1;
  state.flash = '💥 CRASH!';
  state.flashT = 1.3;
  puff(BUGGY_X + 20, GROUND_Y - 16, '#ff7e67', 26);
  puff(BUGGY_X + 20, GROUND_Y - 16, '#ffd166', 12);
  state.buggy.y = GROUND_Y;
  state.buggy.vy = 0;
  state.buggy.onGround = true;
  state.obstacles = [];
  state.spawnTimer = 1.9;
  updateStats();
  if (state.lives <= 0) gameOver();
  else setMessage('Ouch! ' + state.lives + ' lives left.', 1.5);
}

function gameOver() {
  state.status = 'over';
  state.flash = '';
  const m = meters();
  if (m > state.best) { state.best = m; saveBest(m); }
  updateStats();
  burstConfetti && burstConfetti(28);
  setTimeout(function () {
    if (typeof showModal === 'function') {
      showModal('🌔 Patrol Over!', 'You rode ' + m + ' m and reached level ' + state.level + '. Best: ' + state.best + ' m.', 'Try Again', function () { init(state.diff); });
    }
  }, 650);
}

function update(dt) {
  state.t += dt;
  if (state.messageT > 0) state.messageT -= dt;
  if (state.flashT > 0) state.flashT -= dt;
  if (state.invuln > 0) state.invuln -= dt;
  if (state.shootCooldown > 0) state.shootCooldown -= dt;

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) { state.particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt;
  }

  if (state.status !== 'playing') return;

  if (state.keys.jump || padHeld.jump) { jump(); state.keys.jump = false; }
  if (state.keys.fire || padHeld.fire) { fire(); state.keys.fire = false; }

  state.distance += state.speed * dt;
  if (meters() >= state.level * (state.cfg.levelMeters / 10)) {
    state.level += 1;
    state.speed += 18;
    setMessage('Level ' + state.level + ' — faster!', 1.6);
    updateStats();
  }

  // Buggy physics.
  const b = state.buggy;
  if (!b.onGround) {
    b.vy += state.cfg.gravity * dt;
    b.y += b.vy * dt;
    if (b.y >= GROUND_Y) {
      b.y = GROUND_Y; b.vy = 0; b.onGround = true;
      const center = BUGGY_X + 28;
      for (const ob of state.obstacles) {
        if (ob.type === 'crater' && !ob.hit && center > ob.x + 10 && center < ob.x + ob.w - 10) { ob.hit = true; crash(); break; }
      }
    }
  }
  b.bob += dt * (b.onGround ? 9 : 0);

  // Obstacles.
  for (let i = state.obstacles.length - 1; i >= 0; i--) {
    const ob = state.obstacles[i];
    ob.x -= state.speed * dt;
    if (ob.type === 'ufo') {
      ob.x -= state.speed * 0.35 * dt;
      ob.phase += dt * 2.4;
      if (ob.x < -120) { state.obstacles.splice(i, 1); continue; }
    } else if (ob.x + ob.w < -40) { state.obstacles.splice(i, 1); continue; }

    if (ob.type === 'rock' && !ob.hit && state.status === 'playing') {
      const bx1 = BUGGY_X + 8, bx2 = BUGGY_X + 54;
      const by2 = state.buggy.y + 8;
      const rockTop = GROUND_Y - ob.h;
      if (ob.x < bx2 && ob.x + ob.w > bx1 && by2 > rockTop + 6) {
        state.obstacles.splice(i, 1);
        crash();
        continue;
      }
    }
    if (ob.type === 'ufo' && !ob.hit) {
      const ux = ob.x, uy = ob.baseY + Math.sin(ob.phase) * 18;
      if (ux < BUGGY_X + 56 && ux + ob.w > BUGGY_X) crash();
    }
  }

  // Bullets.
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const bullet = state.bullets[i];
    bullet.x += bullet.vx * dt;
    if (bullet.x > W + 20) { state.bullets.splice(i, 1); continue; }
    let hitSomething = false;
    for (let j = state.obstacles.length - 1; j >= 0; j--) {
      const ob = state.obstacles[j];
      if (ob.hit) continue;
      if (ob.type === 'ufo') {
        const uy = ob.baseY + Math.sin(ob.phase) * 18;
        if (bullet.x > ob.x && bullet.x < ob.x + ob.w && bullet.y > uy - 16 && bullet.y < uy + 16) {
          state.obstacles.splice(j, 1);
          state.distance += 320;
          state.flash = '+32 m'; state.flashT = 0.8;
          puff(ob.x + 20, uy, '#ff8a6b', 16);
          hitSomething = true;
          break;
        }
      } else if (ob.type === 'rock') {
        const rockTop = GROUND_Y - ob.h;
        if (bullet.x > ob.x && bullet.x < ob.x + ob.w && bullet.y > rockTop && bullet.y < GROUND_Y) {
          state.obstacles.splice(j, 1);
          state.distance += 140;
          puff(ob.x + ob.w / 2, rockTop + 8, '#c9d8e4', 12);
          hitSomething = true;
          break;
        }
      }
    }
    if (hitSomething) state.bullets.splice(i, 1);
  }

  // Spawns.
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnObstacle();
    state.spawnTimer = state.cfg.spawnEvery * (0.75 + Math.random() * 0.7);
  }
  state.ufoTimer -= dt;
  if (state.ufoTimer <= 0) {
    spawnUfo();
    state.ufoTimer = 6 + Math.random() * 6;
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, '#120c2e');
  g.addColorStop(0.6, '#241b46');
  g.addColorStop(1, '#3b2a5e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const scroll = state.distance * 0.12;
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    const x = ((s.x - scroll * s.depth) % W + W) % W;
    const a = 0.3 + 0.6 * Math.abs(Math.sin(state.t * 2 + s.p));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#fff7dd';
    ctx.beginPath();
    ctx.arc(x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Earth.
  ctx.fillStyle = '#7cc8ff';
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(600, 92, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#79c98f';
  ctx.beginPath();
  ctx.ellipse(590, 82, 14, 9, 0.5, 0, Math.PI * 2);
  ctx.ellipse(614, 104, 9, 7, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Parallax moon mountains.
  const shift = (state.distance * 0.35) % 900;
  ctx.fillStyle = '#2e2450';
  ctx.beginPath();
  ctx.moveTo(-shift, GROUND_Y);
  const peaks = [0, 90, 160, 260, 340, 430, 520, 620, 700, 800, 900];
  for (let i = 0; i < peaks.length; i++) {
    const base = peaks[i] - shift;
    ctx.lineTo(base + 45, GROUND_Y - 60 - (i % 3) * 26);
    ctx.lineTo(base + 90, GROUND_Y);
  }
  ctx.lineTo(W + 100, GROUND_Y);
  ctx.closePath();
  ctx.fill();
}

function drawGround() {
  const g = ctx.createLinearGradient(0, GROUND_Y, 0, H);
  g.addColorStop(0, '#5a5470');
  g.addColorStop(1, '#3d3852');
  ctx.fillStyle = g;
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  // Craters on the ground.
  const shift = state.distance % 220;
  ctx.fillStyle = 'rgba(30, 24, 48, 0.5)';
  for (let x = -shift; x < W + 200; x += 110) {
    ctx.beginPath();
    ctx.ellipse(x + 30, GROUND_Y + 30, 28, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(0, GROUND_Y, W, 3);

  for (const ob of state.obstacles) {
    if (ob.type === 'crater') {
      ctx.fillStyle = '#1b1531';
      ctx.beginPath();
      ctx.ellipse(ob.x + ob.w / 2, GROUND_Y, ob.w / 2, 16, 0, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
}

function drawObstacles() {
  for (const ob of state.obstacles) {
    if (ob.type === 'rock') {
      const top = GROUND_Y - ob.h;
      const g = ctx.createLinearGradient(ob.x, top, ob.x, GROUND_Y);
      g.addColorStop(0, '#a9b4c6');
      g.addColorStop(1, '#5f6a7d');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ob.x, GROUND_Y);
      ctx.lineTo(ob.x + ob.w * 0.18, GROUND_Y - ob.h * 0.72);
      ctx.lineTo(ob.x + ob.w * 0.5, GROUND_Y - ob.h);
      ctx.lineTo(ob.x + ob.w * 0.8, GROUND_Y - ob.h * 0.6);
      ctx.lineTo(ob.x + ob.w, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 24, 48, 0.4)';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (ob.type === 'ufo') {
      const y = ob.baseY + Math.sin(ob.phase) * 18;
      ctx.fillStyle = 'rgba(124, 246, 216, 0.18)';
      ctx.beginPath();
      ctx.ellipse(ob.x + 23, y + 8, 30, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createLinearGradient(ob.x, y - 14, ob.x, y + 12);
      g.addColorStop(0, '#9fe8ff');
      g.addColorStop(1, '#4a90c4');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(ob.x + 23, y, 23, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.beginPath();
      ctx.arc(ob.x + 23, y - 7, 10, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(ob.x + 10 + i * 13, y + 3, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawBullets() {
  ctx.fillStyle = '#ffe9a8';
  ctx.shadowColor = '#ffd166';
  ctx.shadowBlur = 10;
  for (const b of state.bullets) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

function drawBuggy() {
  const b = state.buggy;
  const y = b.y;
  ctx.save();
  ctx.translate(BUGGY_X + 28, y);
  ctx.rotate(clamp(b.vy / 2200, -0.16, 0.16));
  ctx.translate(-28, 0);
  if (state.invuln > 0 && Math.floor(state.t * 12) % 2 === 0) ctx.globalAlpha = 0.45;

  // Wheels.
  ctx.fillStyle = '#2b2547';
  ctx.beginPath();
  ctx.arc(12, 2, 11, 0, Math.PI * 2);
  ctx.arc(44, 2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8d97ab';
  ctx.beginPath();
  ctx.arc(12, 2, 4.2, 0, Math.PI * 2);
  ctx.arc(44, 2, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // Chassis.
  const g = ctx.createLinearGradient(0, -26, 0, 6);
  g.addColorStop(0, '#ffd166');
  g.addColorStop(1, '#e0a800');
  ctx.fillStyle = g;
  roundRect(-2, -26, 58, 26, 8);
  ctx.fill();
  ctx.strokeStyle = '#8a6a00';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Buggy body.
  ctx.fillStyle = '#ff8a6b';
  roundRect(6, -40, 26, 16, 6);
  ctx.fill();
  // Lights.
  ctx.fillStyle = '#fff7dd';
  roundRect(48, -22, 7, 7, 3);
  ctx.fill();
  // Astronaut.
  ctx.fillStyle = '#f4f8ff';
  ctx.beginPath();
  ctx.arc(22, -46, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33505e';
  ctx.beginPath();
  ctx.arc(22, -46, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7cf6d8';
  ctx.beginPath();
  ctx.arc(22, -46, 5, 0, Math.PI * 2);
  ctx.fill();
  // Antenna.
  ctx.strokeStyle = '#c9d8e4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, -40);
  ctx.lineTo(4, -58);
  ctx.stroke();
  ctx.fillStyle = '#ff7e67';
  ctx.beginPath();
  ctx.arc(4, -58, 3, 0, Math.PI * 2);
  ctx.fill();

  // Exhaust when in the air.
  if (!b.onGround) {
    ctx.fillStyle = 'rgba(201, 216, 228, 0.6)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(-6 - i * 7, 2, 4 - i, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawParticles() {
  for (const p of state.particles) {
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.5 + a * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function draw() {
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  drawSky();
  drawGround();
  drawObstacles();
  drawBullets();
  drawBuggy();
  drawParticles();

  ctx.textAlign = 'center';
  if (state.flashT > 0 && state.flash) {
    ctx.globalAlpha = Math.min(1, state.flashT * 1.6);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '800 34px "Baloo 2", system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12;
    ctx.fillText(state.flash, W / 2, 160);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
  if (state.messageT > 0 && state.message) {
    ctx.globalAlpha = Math.min(1, state.messageT * 1.4);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '700 24px "Baloo 2", system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 10;
    ctx.fillText(state.message, W / 2, 96);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
}

let lastTime = 0;
function loop(now) {
  const t = now || 0;
  const dt = lastTime ? Math.min(0.05, (t - lastTime) / 1000) : 0;
  lastTime = t;
  update(dt);
  draw();
  raf = requestAnimationFrame(loop);
}

function onKeyDown(e) {
  if (!state) return;
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') { state.keys.jump = true; e.preventDefault && e.preventDefault(); }
  if (e.key === 'ArrowRight' || e.key === 'f' || e.key === 'F' || e.key === 'Shift') { state.keys.fire = true; e.preventDefault && e.preventDefault(); }
}
function onKeyUp() { /* one-shot actions */ }

function bindPad(id, side) {
  const el = document.getElementById(id);
  if (!el) return;
  const down = function (e) { padHeld[side] = true; if (e && e.preventDefault) e.preventDefault(); };
  const up = function () { padHeld[side] = false; state.keys[side] = true; };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', function () { padHeld[side] = false; });
  el.addEventListener('pointercancel', function () { padHeld[side] = false; });
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
}
canvas = document.getElementById('canvas');
if (canvas) { canvas.width = W; canvas.height = H; ctx = canvas.getContext('2d'); }
makeStars();
bindPad('pad-jump', 'jump');
bindPad('pad-fire', 'fire');

initGameFrame({
  title: 'Moon Patrol',
  emoji: '🌔',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: init,
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
