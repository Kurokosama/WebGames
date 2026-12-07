'use strict';

/* Kaboom! — catch the Mad Bomber's bombs before they smash your buckets. */

const W = 640;
const H = 520;
const BEST_KEY = 'best-kaboom';

const BUCKET_W = 96;
const BUCKET_H = 52;
const BUCKET_GAP = 14;
const BUCKET_Y = 448;
const BOMBER_Y = 62;
const MOVE_SPEED = 430;
const BOMB_R = 11;

const DIFFS = {
  easy:   { bomberSpeed: 74,  dropEvery: 1.55, fallBase: 150, fallRamp: 22 },
  medium: { bomberSpeed: 98,  dropEvery: 1.22, fallBase: 185, fallRamp: 27 },
  hard:   { bomberSpeed: 124, dropEvery: 0.96, fallBase: 215, fallRamp: 33 }
};

let state = null;
let canvas = null;
let ctx = null;
let stars = [];
let padHeld = { left: false, right: false };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function readBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? Number(raw) || 0 : 0;
  } catch (e) { return 0; }
}

function saveBest(val) {
  try { localStorage.setItem(BEST_KEY, String(val)); } catch (e) { /* ignore */ }
}

function setMessage(text, life) {
  state.message = text || '';
  state.messageT = life === undefined ? 1.1 : life;
}

function updateStats() {
  const scoreEl = document.getElementById('score');
  const levelEl = document.getElementById('level');
  const bucketsEl = document.getElementById('buckets');
  const bestEl = document.getElementById('best');
  if (scoreEl) scoreEl.textContent = String(state.score);
  if (levelEl) levelEl.textContent = String(state.level);
  if (bucketsEl) bucketsEl.textContent = String(state.buckets);
  if (bestEl) bestEl.textContent = state.best ? String(state.best) : '—';
}

function makeStars() {
  stars = [];
  for (let i = 0; i < 60; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * 290, r: Math.random() * 1.7 + 0.4, p: Math.random() * Math.PI * 2 });
  }
}

function init(diff) {
  state = {
    diff: diff || 'medium',
    cfg: DIFFS[diff] || DIFFS.medium,
    status: 'playing',
    score: 0,
    level: 1,
    catches: 0,
    buckets: 3,
    best: readBest(),
    playerX: (W - (BUCKET_W * 3 + BUCKET_GAP * 2)) / 2,
    bomberX: W / 2,
    bomberDir: 1,
    dropTimer: 1.1,
    keys: { left: false, right: false },
    bombs: [],
    particles: [],
    flashes: [],
    message: 'Catch the bombs!',
    messageT: 1.6,
    bombFace: 0,
    boomT: 0,
    t: 0
  };
  canvas = document.getElementById('canvas');
  if (canvas) {
    canvas.width = W;
    canvas.height = H;
    ctx = canvas.getContext('2d');
  }
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
  updateStats();
  draw(0);
  raf = requestAnimationFrame(loop);
}

let raf = 0;

function rowWidth() {
  return state.buckets * BUCKET_W + Math.max(0, state.buckets - 1) * BUCKET_GAP;
}

function bucketLeft(index) {
  return state.playerX + index * (BUCKET_W + BUCKET_GAP);
}

function maxPlayerX() {
  return W - 16 - rowWidth();
}

function dropBomb() {
  state.bombs.push({ x: state.bomberX + (Math.random() - 0.5) * 18, y: BOMBER_Y + 26, rot: Math.random() * 0.4, vy: 0 });
  state.bombFace = 0.25;
}

function catchBomb(bomb) {
  state.score += 10;
  state.catches += 1;
  state.flashes.push({ x: bomb.x, y: BUCKET_Y - 24, text: '+10', life: 0.75, max: 0.75 });
  puff(bomb.x, BUCKET_Y - 6, '#ffd166', 10);
  if (state.catches % 10 === 0) {
    state.level += 1;
    setMessage('Level ' + state.level + '!', 1.4);
    burstConfetti && burstConfetti(18);
  }
  updateStats();
}

function missBomb(bomb) {
  state.buckets -= 1;
  state.flashes.push({ x: bomb.x, y: BUCKET_Y - 20, text: '💥', life: 0.8, max: 0.8 });
  puff(bomb.x, BUCKET_Y + 12, '#ff7e67', 18);
  state.playerX = clamp(state.playerX, 0, Math.max(0, maxPlayerX()));
  updateStats();
  if (state.buckets <= 0) gameOver();
  else setMessage('A bucket broke!', 1.2);
}

function gameOver() {
  state.status = 'over';
  state.message = '';
  if (state.score > state.best) {
    state.best = state.score;
    saveBest(state.score);
  }
  updateStats();
  burstConfetti && burstConfetti(30);
  setTimeout(function () {
    if (typeof showModal === 'function') {
      showModal('💥 Kaboom!', 'You scored ' + state.score + ' and reached level ' + state.level + '. Best: ' + state.best + '.', 'Play Again', function () { init(state.diff); });
    }
  }, 700);
}

function puff(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 150;
    state.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, life: 0.5 + Math.random() * 0.4, max: 0.9, color: color, r: 2 + Math.random() * 3 });
  }
}

function update(dt) {
  state.t += dt;
  if (state.messageT > 0) state.messageT -= dt;
  if (state.bombFace > 0) state.bombFace -= dt;

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) { state.particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
  }
  for (let i = state.flashes.length - 1; i >= 0; i--) {
    const f = state.flashes[i];
    f.life -= dt;
    if (f.life <= 0) state.flashes.splice(i, 1);
    f.y -= 26 * dt;
  }

  if (state.status !== 'playing') return;

  const dir = (state.keys.left || padHeld.left ? -1 : 0) + (state.keys.right || padHeld.right ? 1 : 0);
  state.playerX = clamp(state.playerX + dir * MOVE_SPEED * dt, 0, Math.max(0, maxPlayerX()));

  const mildSpeed = (state.cfg.bomberSpeed + (state.level - 1) * 10);
  state.bomberX += state.bomberDir * mildSpeed * dt;
  if (state.bomberX > W - 54) { state.bomberX = W - 54; state.bomberDir = -1; }
  if (state.bomberX < 54) { state.bomberX = 54; state.bomberDir = 1; }

  state.dropTimer -= dt;
  if (state.dropTimer <= 0) {
    dropBomb();
    const interval = Math.max(0.34, state.cfg.dropEvery - (state.level - 1) * 0.08);
    state.dropTimer = interval + Math.random() * 0.45;
  }

  const fallSpeed = state.cfg.fallBase + (state.level - 1) * state.cfg.fallRamp;
  for (let i = state.bombs.length - 1; i >= 0; i--) {
    const bomb = state.bombs[i];
    bomb.y += fallSpeed * dt;
    bomb.rot += dt * 3.4;
    if (bomb.y + BOMB_R >= BUCKET_Y) {
      let caught = false;
      for (let b = 0; b < state.buckets; b++) {
        const left = bucketLeft(b);
        if (bomb.x > left + 6 && bomb.x < left + BUCKET_W - 6) { caught = true; break; }
      }
      state.bombs.splice(i, 1);
      if (caught) catchBomb(bomb);
      else missBomb(bomb);
    }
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

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#241b46');
  g.addColorStop(0.55, '#33235e');
  g.addColorStop(1, '#4a2b4f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    const a = 0.35 + 0.55 * Math.abs(Math.sin(state.t * 1.7 + s.p));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const mg = ctx.createRadialGradient(W - 96, 86, 6, W - 96, 86, 70);
  mg.addColorStop(0, 'rgba(255, 240, 190, 0.95)');
  mg.addColorStop(0.45, 'rgba(255, 230, 160, 0.35)');
  mg.addColorStop(1, 'rgba(255, 230, 160, 0)');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(W - 96, 86, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff1c4';
  ctx.beginPath();
  ctx.arc(W - 96, 82, 26, 0, Math.PI * 2);
  ctx.fill();

  // City silhouette.
  ctx.fillStyle = '#211838';
  const buildings = [26, 40, 18, 52, 30, 44, 22, 38, 56, 28, 46, 34, 20, 40, 30];
  let bx = 0;
  for (let i = 0; i < buildings.length; i++) {
    const bw = 26 + (i % 4) * 8;
    const bh = buildings[i] + (i % 3) * 14;
    ctx.fillRect(bx, H - 34 - bh, bw, bh + 34);
    // Lit windows.
    ctx.fillStyle = 'rgba(255, 209, 102, 0.5)';
    for (let wy = H - 40 - bh; wy < H - 50; wy += 15) {
      for (let wx = bx + 6; wx < bx + bw - 6; wx += 12) {
        if ((wx + wy) % 3 === 0) ctx.fillRect(wx, wy, 4, 5);
      }
    }
    ctx.fillStyle = '#211838';
    bx += bw + 8;
  }
  ctx.fillStyle = '#171027';
  ctx.fillRect(0, H - 34, W, 34);
}

function drawBomber() {
  const bob = Math.sin(state.t * 3.2) * 3;
  const x = state.bomberX;
  const y = BOMBER_Y + bob;
  const face = state.bombFace > 0 ? 1 : 0;
  ctx.save();
  ctx.translate(x, y);
  // Cape.
  ctx.fillStyle = '#8b2f4a';
  ctx.beginPath();
  ctx.ellipse(-6, 10, 22, 26, 0.18, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.fillStyle = '#b5543e';
  roundRect(-16, -6, 32, 34, 10);
  ctx.fill();
  // Buttons.
  ctx.fillStyle = '#ffd166';
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 2 + i * 9, 2.2, 0, Math.PI * 2); ctx.fill(); }
  // Head.
  ctx.fillStyle = '#f0b98d';
  ctx.beginPath();
  ctx.arc(0, -20, 16, 0, Math.PI * 2);
  ctx.fill();
  // Cap.
  ctx.fillStyle = '#3d2b56';
  ctx.beginPath();
  ctx.arc(0, -22, 16, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-18, -23, 36, 4);
  // Eyes (angry when face).
  ctx.fillStyle = '#241b46';
  ctx.beginPath();
  ctx.arc(-5.5, -20, 2.6, 0, Math.PI * 2);
  ctx.arc(5.5, -20, 2.6, 0, Math.PI * 2);
  ctx.fill();
  if (face) {
    ctx.strokeStyle = '#8b2f4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-9, -25); ctx.lineTo(-3, -23);
    ctx.moveTo(9, -25); ctx.lineTo(3, -23);
    ctx.stroke();
  }
  // Stache.
  ctx.fillStyle = '#4a3428';
  roundRect(-9, -15, 18, 5, 3);
  ctx.fill();
  // Arm holding a bomb.
  ctx.strokeStyle = '#b5543e';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(14, 2);
  ctx.lineTo(26, -2);
  ctx.stroke();
  ctx.restore();

  // The bomb in hand.
  drawBombShape(x + 28, y - 2, 0.2, 9, true);
}

function drawBombShape(x, y, rot, r, fuse) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = '#161020';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(-r * 0.35, -r * 0.35, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  if (fuse) {
    ctx.strokeStyle = '#c9a06a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(4, -r - 7, 8, -r - 10);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.shadowColor = '#ffb347';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(9, -r - 11, 3.4 + Math.sin(state.t * 20) * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function drawBuckets() {
  for (let b = 0; b < state.buckets; b++) {
    const x = bucketLeft(b);
    const y = BUCKET_Y;
    // Handle.
    ctx.strokeStyle = '#d8c9a8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x + BUCKET_W / 2, y + 6, BUCKET_W / 2 - 26, Math.PI, 0);
    ctx.stroke();
    // Body.
    const g = ctx.createLinearGradient(x, y, x + BUCKET_W, y);
    g.addColorStop(0, '#cf7f4c');
    g.addColorStop(0.5, '#f0a96a');
    g.addColorStop(1, '#b5673c');
    ctx.fillStyle = g;
    roundRect(x, y, BUCKET_W, BUCKET_H, 10);
    ctx.fill();
    ctx.strokeStyle = '#8f4d2b';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Rim.
    ctx.fillStyle = '#f7c79a';
    roundRect(x - 2, y, BUCKET_W + 4, 9, 5);
    ctx.fill();
    // Band.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x + 8, y + 22, BUCKET_W - 16, 4);
    // Shine.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x + 22, y + 30, 7, 14, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawBackground();
  drawBomber();
  for (let i = 0; i < state.bombs.length; i++) {
    const bomb = state.bombs[i];
    drawBombShape(bomb.x, bomb.y, bomb.rot, BOMB_R, true);
  }
  drawBuckets();

  // Catch zone glow.
  const zone = ctx.createLinearGradient(0, BUCKET_Y - 30, 0, BUCKET_Y + 10);
  zone.addColorStop(0, 'rgba(124, 246, 216, 0)');
  zone.addColorStop(1, 'rgba(124, 246, 216, 0.12)');
  ctx.fillStyle = zone;
  ctx.fillRect(0, BUCKET_Y - 30, W, 40);

  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.6 + a * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < state.flashes.length; i++) {
    const f = state.flashes[i];
    const a = Math.max(0, f.life / f.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '800 26px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 8;
    ctx.fillText(f.text, f.x, f.y);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  if (state.message && state.messageT > 0) {
    ctx.globalAlpha = Math.min(1, state.messageT * 2);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '800 30px "Baloo 2", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 12;
    ctx.fillText(state.message, W / 2, 300);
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
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { state.keys.left = true; e.preventDefault && e.preventDefault(); }
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { state.keys.right = true; e.preventDefault && e.preventDefault(); }
}
function onKeyUp(e) {
  if (!state) return;
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = false;
}

function bindPad(id, side) {
  const el = document.getElementById(id);
  if (!el) return;
  const start = function (e) {
    padHeld[side] = true;
    if (e && e.preventDefault) e.preventDefault();
  };
  const stop = function () { padHeld[side] = false; };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointerleave', stop);
  el.addEventListener('pointercancel', stop);
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
}

canvas = document.getElementById('canvas');
if (canvas) { canvas.width = W; canvas.height = H; ctx = canvas.getContext('2d'); }
makeStars();
bindPad('pad-left', 'left');
bindPad('pad-right', 'right');

initGameFrame({
  title: 'Kaboom!',
  emoji: '💣',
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
